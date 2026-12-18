"""Trabajos que el cliente rechazó y puntaje de salud del vehículo."""

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.models.base import EstadoInspeccionItem, EstadoOrden
from app.models.orden import DetalleOrden, OrdenTrabajo
from app.models.vehiculo import Vehiculo


def _normal(texto: str) -> str:
    return " ".join(texto.lower().split())


def trabajos_pendientes(db: Session, org_id: int, vehiculo_id: int | None = None) -> list[DetalleOrden]:
    """Ítems que el cliente rechazó en una orden ya cerrada y que aún no se hicieron.

    Un rechazo se da por resuelto si una orden posterior del mismo vehículo
    incluyó un trabajo con la misma descripción y se cobró.
    """
    q = (
        db.query(DetalleOrden)
        .join(OrdenTrabajo, DetalleOrden.orden_id == OrdenTrabajo.id)
        .filter(
            OrdenTrabajo.organizacion_id == org_id,
            OrdenTrabajo.estado == EstadoOrden.ENTREGADO,
            DetalleOrden.aprobado.is_(False),
            DetalleOrden.rechazo_resuelto_en.is_(None),
        )
    )
    if vehiculo_id:
        q = q.filter(OrdenTrabajo.vehiculo_id == vehiculo_id)
    pendientes = q.order_by(OrdenTrabajo.fecha_entrega_real.desc()).all()

    hechos: dict[int, set[str]] = {}
    salida = []
    for d in pendientes:
        vid = d.orden.vehiculo_id
        if vid not in hechos:
            posteriores = (
                db.query(DetalleOrden.descripcion)
                .join(OrdenTrabajo, DetalleOrden.orden_id == OrdenTrabajo.id)
                .filter(OrdenTrabajo.vehiculo_id == vid, DetalleOrden.aprobado.isnot(False))
                .all()
            )
            hechos[vid] = {_normal(x[0]) for x in posteriores}
        if _normal(d.descripcion) not in hechos[vid]:
            salida.append(d)
    return salida


@dataclass
class Salud:
    puntaje: int
    nivel: str  # excelente, bueno, atencion, critico
    factores: list[dict] = field(default_factory=list)


NOMBRES_SISTEMA = {
    "neumaticos": "neumáticos", "suspension": "suspensión", "direccion": "dirección",
    "transmision": "transmisión", "electrico": "eléctrico", "climatizacion": "climatización",
}


def _sistema(nombre: str) -> str:
    return NOMBRES_SISTEMA.get(nombre.lower(), nombre).replace("_", " ")


def salud_vehiculo(db: Session, vehiculo: Vehiculo, km_estimado: int | None = None) -> Salud:
    """Puntaje de 0 a 100: inspección más reciente, trabajos pendientes y mantenimiento."""
    puntaje = 100.0
    factores: list[dict] = []

    ultima = next((o for o in vehiculo.ordenes if o.inspecciones), None)
    if ultima:
        detalles = ultima.inspecciones[-1].detalles
        graves = [_sistema(d.sistema) for d in detalles if d.estado in (EstadoInspeccionItem.REQUIERE_REPARACION, EstadoInspeccionItem.DEFICIENTE)]
        revisar = [_sistema(d.sistema) for d in detalles if d.estado == EstadoInspeccionItem.REVISAR]
        if graves:
            puntaje -= 12 * len(graves)
            factores.append({"texto": f"Requiere reparación: {', '.join(graves)}", "impacto": -12 * len(graves), "tono": "bad"})
        if revisar:
            puntaje -= 5 * len(revisar)
            factores.append({"texto": f"Revisar pronto: {', '.join(revisar)}", "impacto": -5 * len(revisar), "tono": "warn"})
        if not graves and not revisar:
            factores.append({"texto": "La última inspección salió toda en verde", "impacto": 0, "tono": "ok"})
    else:
        factores.append({"texto": "Aún sin inspección multipunto", "impacto": 0, "tono": "info"})

    pendientes = trabajos_pendientes(db, vehiculo.organizacion_id, vehiculo.id)
    if pendientes:
        resta = min(30, 7 * len(pendientes))
        puntaje -= resta
        factores.append({"texto": f"{len(pendientes)} trabajo(s) recomendado(s) sin hacer", "impacto": -resta, "tono": "warn"})

    hoy = date.today()
    vencido = (v := vehiculo.proximo_mantenimiento_fecha) and v < hoy
    if km_estimado and vehiculo.proximo_mantenimiento_km and km_estimado >= vehiculo.proximo_mantenimiento_km:
        vencido = True
    if vencido:
        puntaje -= 15
        factores.append({"texto": "Mantenimiento vencido", "impacto": -15, "tono": "bad"})
    elif vehiculo.proximo_mantenimiento_fecha and vehiculo.proximo_mantenimiento_fecha <= hoy + timedelta(days=30):
        puntaje -= 5
        factores.append({"texto": "Mantenimiento en menos de un mes", "impacto": -5, "tono": "warn"})

    ultima_visita = max((o.fecha_ingreso for o in vehiculo.ordenes), default=None)
    if ultima_visita and datetime.now(timezone.utc) - ultima_visita > timedelta(days=365):
        puntaje -= 5
        factores.append({"texto": "Más de un año sin pasar por el taller", "impacto": -5, "tono": "warn"})

    puntaje = int(max(0, min(100, round(puntaje))))
    nivel = "excelente" if puntaje >= 85 else "bueno" if puntaje >= 70 else "atencion" if puntaje >= 50 else "critico"
    return Salud(puntaje, nivel, factores)
