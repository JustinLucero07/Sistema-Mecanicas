"""Agenda de citas y puestos (bahías) del taller."""

from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.deps import get_current_tenant_id, require_admin, require_staff
from app.database import get_db
from app.models.base import EstadoBahia
from app.models.citas import Bahia, Cita
from app.schemas.agenda import BahiaCreate, BahiaOut, BahiaUpdate, CitaCreate, CitaOut, CitaUpdate
from app.services import whatsapp
from app.services.enlaces import enlace_whatsapp
from app.services.notificaciones import notificar

router = APIRouter(prefix="/api/agenda", tags=["agenda"], dependencies=[Depends(require_staff)])


# ------------------------------------------------------------------ Citas
@router.get("/citas", response_model=list[CitaOut])
def listar_citas(
    desde: date | None = None,
    hasta: date | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[Cita]:
    desde = desde or date.today()
    hasta = hasta or desde + timedelta(days=7)
    inicio = datetime.combine(desde, time.min, tzinfo=timezone.utc) - timedelta(hours=12)
    fin = datetime.combine(hasta, time.max, tzinfo=timezone.utc) + timedelta(hours=12)
    return (
        db.query(Cita)
        .filter(Cita.organizacion_id == org_id, Cita.fecha_inicio >= inicio, Cita.fecha_inicio <= fin)
        .order_by(Cita.fecha_inicio)
        .all()
    )


def _cita_o_404(db: Session, cita_id: int, org_id: int) -> Cita:
    cita = db.query(Cita).filter(Cita.id == cita_id, Cita.organizacion_id == org_id).first()
    if not cita:
        raise HTTPException(status_code=404, detail="Cita no encontrada")
    return cita


@router.post("/citas", response_model=CitaOut, status_code=201)
def crear_cita(payload: CitaCreate, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Cita:
    cita = Cita(organizacion_id=org_id, **payload.model_dump())
    if not cita.fecha_fin:
        cita.fecha_fin = cita.fecha_inicio + timedelta(hours=1)
    db.add(cita)
    db.flush()
    if cita.mecanico_asignado_id:
        notificar(
            db, org_id, "cita", f"Cita: {cita.tipo_servicio}",
            cita.fecha_inicio.strftime("%d/%m %H:%M"), "/agenda", usuario_id=cita.mecanico_asignado_id,
        )
    db.commit()
    db.refresh(cita)
    return cita


@router.patch("/citas/{cita_id}", response_model=CitaOut)
def actualizar_cita(
    cita_id: int, payload: CitaUpdate, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)
) -> Cita:
    cita = _cita_o_404(db, cita_id, org_id)
    for campo, valor in payload.model_dump(exclude_unset=True).items():
        setattr(cita, campo, valor)
    db.commit()
    db.refresh(cita)
    return cita


@router.delete("/citas/{cita_id}", status_code=204)
def eliminar_cita(cita_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> None:
    db.delete(_cita_o_404(db, cita_id, org_id))
    db.commit()


@router.get("/citas/{cita_id}/recordatorio")
def recordatorio_cita(
    cita_id: int, enviar: bool = False, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)
) -> dict:
    """Mensaje de confirmación de la cita listo para WhatsApp."""
    cita = _cita_o_404(db, cita_id, org_id)
    cliente = cita.cliente
    fecha = cita.fecha_inicio.astimezone(timezone(timedelta(hours=-5)))
    dias = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]
    vehiculo = f" para su {cita.vehiculo.marca or ''} {cita.vehiculo.placa}".replace("  ", " ") if cita.vehiculo else ""
    mensaje = (
        f"Hola {cliente.nombre.split(' ')[0] if cliente else ''}, le recordamos su cita de {cita.tipo_servicio.lower()}{vehiculo} "
        f"el {dias[fecha.weekday()]} {fecha.day:02d}/{fecha.month:02d} a las {fecha:%H:%M}. ¿Nos confirma su asistencia?"
    )
    telefono = (cliente.whatsapp or cliente.telefono) if cliente else None
    enviado = enviar and whatsapp.enviar(telefono, mensaje)
    return {"mensaje": mensaje, "whatsapp_url": enlace_whatsapp(telefono, mensaje), "enviado": enviado}


# ----------------------------------------------------------------- Bahías
@router.get("/bahias", response_model=list[BahiaOut])
def listar_bahias(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[Bahia]:
    return db.query(Bahia).filter(Bahia.organizacion_id == org_id).order_by(Bahia.id).all()


@router.post("/bahias", response_model=BahiaOut, status_code=201, dependencies=[Depends(require_admin)])
def crear_bahia(payload: BahiaCreate, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Bahia:
    bahia = Bahia(organizacion_id=org_id, **payload.model_dump())
    db.add(bahia)
    db.commit()
    db.refresh(bahia)
    return bahia


@router.patch("/bahias/{bahia_id}", response_model=BahiaOut)
def actualizar_bahia(
    bahia_id: int, payload: BahiaUpdate, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)
) -> Bahia:
    bahia = db.query(Bahia).filter(Bahia.id == bahia_id, Bahia.organizacion_id == org_id).first()
    if not bahia:
        raise HTTPException(status_code=404, detail="Puesto no encontrado")
    datos = payload.model_dump(exclude_unset=True)
    for campo, valor in datos.items():
        setattr(bahia, campo, valor)
    if "vehiculo_actual_id" in datos and "estado" not in datos:
        bahia.estado = EstadoBahia.OCUPADA if bahia.vehiculo_actual_id else EstadoBahia.DISPONIBLE
    db.commit()
    db.refresh(bahia)
    return bahia


@router.delete("/bahias/{bahia_id}", status_code=204, dependencies=[Depends(require_admin)])
def eliminar_bahia(bahia_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> None:
    bahia = db.query(Bahia).filter(Bahia.id == bahia_id, Bahia.organizacion_id == org_id).first()
    if not bahia:
        raise HTTPException(status_code=404, detail="Puesto no encontrado")
    db.query(Cita).filter(Cita.bahia_id == bahia_id).update({Cita.bahia_id: None})
    db.delete(bahia)
    db.commit()

