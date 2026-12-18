"""Configuración del taller, sucursales, pendientes del día, recordatorios y comisiones."""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import (
    FINANZAS_ROLES,
    get_current_tenant_id,
    get_current_user,
    require_admin,
    require_finanzas,
    require_staff,
)
from app.database import get_db
from app.models.base import CategoriaEgreso, EstadoCita, EstadoComision, EstadoCuenta, EstadoOrden, MetodoPago
from app.models.citas import Cita
from app.models.financiero import CajaDiaria, CuentaPorCobrar, Egreso
from app.models.inventario import Repuesto
from app.models.orden import Comision, OrdenTrabajo
from app.models.tenant import Organizacion, Sucursal
from app.models.usuario import Usuario
from app.models.vehiculo import Vehiculo
from app.schemas.comunes import UrlArchivo
from app.services import whatsapp
from app.services.enlaces import enlace_whatsapp
from app.services.storage import subir_archivo

router = APIRouter(prefix="/api/taller", tags=["taller"], dependencies=[Depends(require_staff)])


# ----------------------------------------------------------- Organización
class OrganizacionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nombre: str
    slug: str
    ruc_identificacion: str | None = None
    telefono: str | None = None
    email: str | None = None
    direccion: str | None = None
    logo_url: UrlArchivo = None
    plan: str
    iva_pct: float
    comision_pct: float
    mensaje_pie: str | None = None
    banco_nombre: str | None = None
    banco_tipo_cuenta: str | None = None
    banco_numero: str | None = None
    banco_titular: str | None = None
    banco_identificacion: str | None = None


class OrganizacionUpdate(BaseModel):
    nombre: str | None = None
    ruc_identificacion: str | None = None
    telefono: str | None = None
    email: str | None = None
    direccion: str | None = None
    iva_pct: float | None = None
    comision_pct: float | None = None
    mensaje_pie: str | None = None
    banco_nombre: str | None = None
    banco_tipo_cuenta: str | None = None
    banco_numero: str | None = None
    banco_titular: str | None = None
    banco_identificacion: str | None = None


@router.get("/organizacion", response_model=OrganizacionOut)
def mi_organizacion(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Organizacion:
    return db.get(Organizacion, org_id)


@router.patch("/organizacion", response_model=OrganizacionOut, dependencies=[Depends(require_admin)])
def actualizar_organizacion(
    payload: OrganizacionUpdate, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)
) -> Organizacion:
    org = db.get(Organizacion, org_id)
    for campo, valor in payload.model_dump(exclude_unset=True).items():
        setattr(org, campo, valor)
    db.commit()
    db.refresh(org)
    return org


@router.post("/organizacion/logo", response_model=OrganizacionOut, dependencies=[Depends(require_admin)])
async def subir_logo(logo: UploadFile, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Organizacion:
    org = db.get(Organizacion, org_id)
    org.logo_url = subir_archivo(await logo.read(), carpeta=f"organizaciones/{org_id}")
    db.commit()
    db.refresh(org)
    return org


# -------------------------------------------------------------- Sucursales
class SucursalIn(BaseModel):
    nombre: str
    codigo: str | None = None
    telefono: str | None = None
    direccion: str | None = None
    activa: bool = True


class SucursalOut(SucursalIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    es_matriz: bool


@router.get("/sucursales", response_model=list[SucursalOut])
def listar_sucursales(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[Sucursal]:
    return db.query(Sucursal).filter(Sucursal.organizacion_id == org_id).order_by(Sucursal.es_matriz.desc(), Sucursal.nombre).all()


@router.post("/sucursales", response_model=SucursalOut, status_code=201, dependencies=[Depends(require_admin)])
def crear_sucursal(payload: SucursalIn, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Sucursal:
    sucursal = Sucursal(organizacion_id=org_id, **payload.model_dump())
    db.add(sucursal)
    db.commit()
    db.refresh(sucursal)
    return sucursal


@router.patch("/sucursales/{sucursal_id}", response_model=SucursalOut, dependencies=[Depends(require_admin)])
def actualizar_sucursal(
    sucursal_id: int, payload: SucursalIn, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)
) -> Sucursal:
    sucursal = db.query(Sucursal).filter(Sucursal.id == sucursal_id, Sucursal.organizacion_id == org_id).first()
    if not sucursal:
        raise HTTPException(status_code=404, detail="Sucursal no encontrada")
    for campo, valor in payload.model_dump().items():
        setattr(sucursal, campo, valor)
    db.commit()
    db.refresh(sucursal)
    return sucursal


# ------------------------------------------------- Recordatorios de mantenimiento
KM_DIA_POR_DEFECTO = 40  # ~15 000 km al año, promedio de un auto particular


def km_estimado(vehiculo: Vehiculo) -> tuple[int | None, float]:
    """Kilometraje de hoy estimado con el ritmo de uso que muestran sus visitas."""
    puntos = sorted(
        (o.fecha_ingreso, o.kilometraje_ingreso) for o in vehiculo.ordenes if o.kilometraje_ingreso and o.fecha_ingreso
    )
    ritmo = float(KM_DIA_POR_DEFECTO)
    if len(puntos) >= 2:
        (f0, k0), (f1, k1) = puntos[0], puntos[-1]
        dias = (f1 - f0).days
        if dias >= 7 and k1 > k0:
            ritmo = (k1 - k0) / dias
    base_km = vehiculo.kilometraje_actual or (puntos[-1][1] if puntos else None)
    if base_km is None:
        return None, ritmo
    ultima = puntos[-1][0] if puntos else None
    dias_desde = (datetime.now(timezone.utc) - ultima).days if ultima else 0
    return int(base_km + ritmo * max(dias_desde, 0)), ritmo


class RecordatorioOut(BaseModel):
    vehiculo_id: int
    placa: str
    vehiculo: str
    cliente_id: int
    cliente_nombre: str
    telefono: str | None = None
    acepta_comunicaciones: bool
    km_estimado: int | None = None
    proximo_km: int | None = None
    proxima_fecha: date | None = None
    motivo: str
    urgencia: str  # vencido, pronto
    mensaje: str
    whatsapp_url: str


def recordatorios_pendientes(db: Session, org_id: int) -> list[RecordatorioOut]:
    hoy = date.today()
    vehiculos = (
        db.query(Vehiculo)
        .filter(
            Vehiculo.organizacion_id == org_id,
            Vehiculo.recordatorio_enviado_en.is_(None),
            Vehiculo.estado != "en_taller",
            (Vehiculo.proximo_mantenimiento_km.isnot(None)) | (Vehiculo.proximo_mantenimiento_fecha.isnot(None)),
        )
        .all()
    )
    salida = []
    for v in vehiculos:
        cliente = v.cliente
        if not cliente or cliente.anonimizado_en:
            continue
        estimado, _ = km_estimado(v)
        motivo, urgencia = None, "pronto"
        if v.proximo_mantenimiento_km and estimado and estimado >= v.proximo_mantenimiento_km - 500:
            motivo = f"Debe estar cerca de {v.proximo_mantenimiento_km:,} km".replace(",", " ")
            urgencia = "vencido" if estimado >= v.proximo_mantenimiento_km else "pronto"
        if v.proximo_mantenimiento_fecha and v.proximo_mantenimiento_fecha <= hoy + timedelta(days=10):
            motivo = motivo or f"Mantenimiento programado para el {v.proximo_mantenimiento_fecha:%d/%m/%Y}"
            if v.proximo_mantenimiento_fecha <= hoy:
                urgencia = "vencido"
        if not motivo:
            continue
        nombre_v = " ".join(p for p in (v.marca, v.modelo) if p) or "vehículo"
        mensaje = (
            f"Hola {cliente.nombre.split(' ')[0]}, le escribimos del taller. Según nuestro registro, su {nombre_v} {v.placa} "
            f"ya está por cumplir su próximo mantenimiento. ¿Le agendamos una cita esta semana?"
        )
        telefono = cliente.whatsapp or cliente.telefono
        salida.append(
            RecordatorioOut(
                vehiculo_id=v.id, placa=v.placa, vehiculo=nombre_v, cliente_id=cliente.id,
                cliente_nombre=cliente.nombre_completo, telefono=telefono,
                acepta_comunicaciones=bool(cliente.acepta_comunicaciones), km_estimado=estimado,
                proximo_km=v.proximo_mantenimiento_km, proxima_fecha=v.proximo_mantenimiento_fecha,
                motivo=motivo, urgencia=urgencia, mensaje=mensaje, whatsapp_url=enlace_whatsapp(telefono, mensaje),
            )
        )
    return sorted(salida, key=lambda r: (r.urgencia != "vencido", r.placa))


@router.get("/recordatorios", response_model=list[RecordatorioOut])
def listar_recordatorios(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[RecordatorioOut]:
    return recordatorios_pendientes(db, org_id)


@router.post("/recordatorios/{vehiculo_id}/enviado", status_code=204)
def marcar_recordatorio(vehiculo_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> None:
    v = db.query(Vehiculo).filter(Vehiculo.id == vehiculo_id, Vehiculo.organizacion_id == org_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehículo no encontrado")
    v.recordatorio_enviado_en = date.today()
    db.commit()


@router.post("/recordatorios/{vehiculo_id}/enviar")
def enviar_recordatorio(vehiculo_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> dict:
    """Envía solo el recordatorio si WhatsApp está configurado y el cliente autorizó mensajes."""
    r = next((x for x in recordatorios_pendientes(db, org_id) if x.vehiculo_id == vehiculo_id), None)
    if not r:
        raise HTTPException(status_code=404, detail="Este vehículo no tiene recordatorio pendiente")
    # Un recordatorio es publicidad del taller: la LOPDP exige el consentimiento del cliente.
    enviado = r.acepta_comunicaciones and whatsapp.enviar(r.telefono, r.mensaje)
    if enviado:
        v = db.get(Vehiculo, vehiculo_id)
        v.recordatorio_enviado_en = date.today()
        db.commit()
    return {"enviado": enviado, "whatsapp_url": r.whatsapp_url, "automatico_disponible": whatsapp.configurado()}


# ------------------------------------------------------------ Atención
class PendienteOut(BaseModel):
    tipo: str
    nivel: str  # alta, media, info
    titulo: str
    detalle: str | None = None
    enlace: str | None = None


@router.get("/atencion", response_model=list[PendienteOut])
def necesitan_atencion(
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PendienteOut]:
    """Lo que alguien debería resolver hoy, de lo más urgente a lo informativo."""
    ahora = datetime.now(timezone.utc)
    hoy = date.today()
    items: list[PendienteOut] = []
    abiertas = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.organizacion_id == org_id, OrdenTrabajo.estado.notin_([EstadoOrden.ENTREGADO, EstadoOrden.CANCELADO]))
        .all()
    )
    for o in abiertas:
        placa = o.vehiculo.placa if o.vehiculo else o.numero_orden
        if o.estado == EstadoOrden.ESPERANDO_APROBACION:
            desde = o.cotizacion_enviada_en or o.actualizado_en or o.fecha_ingreso
            horas = (ahora - desde).total_seconds() / 3600 if desde else 0
            if horas >= 24:
                items.append(PendienteOut(
                    tipo="aprobacion", nivel="alta", titulo=f"{placa}: {int(horas // 24)} día(s) esperando aprobación",
                    detalle="Llama al cliente o reenvía el presupuesto.", enlace=f"/ordenes/{o.id}",
                ))
        if o.estado in (EstadoOrden.LISTO_PARA_ENTREGAR, EstadoOrden.COMPLETADO) and not o.cliente_avisado_listo_en:
            items.append(PendienteOut(
                tipo="avisar", nivel="alta", titulo=f"{placa} está listo y el cliente no sabe",
                detalle="Avísale por WhatsApp con un toque.", enlace=f"/ordenes/{o.id}",
            ))
        dias = (ahora - o.fecha_ingreso).days if o.fecha_ingreso else 0
        if dias >= 5 and o.estado not in (EstadoOrden.LISTO_PARA_ENTREGAR, EstadoOrden.COMPLETADO):
            items.append(PendienteOut(
                tipo="demora", nivel="media", titulo=f"{placa} lleva {dias} días en el taller",
                detalle=o.motivo_ingreso, enlace=f"/ordenes/{o.id}",
            ))

    if usuario.rol in FINANZAS_ROLES:
        caja = db.query(CajaDiaria).filter(CajaDiaria.organizacion_id == org_id, CajaDiaria.fecha == hoy).first()
        if not caja:
            items.append(PendienteOut(tipo="caja", nivel="media", titulo="La caja de hoy no está abierta", enlace="/financiero"))
        vencidas = (
            db.query(func.count(CuentaPorCobrar.id), func.coalesce(func.sum(CuentaPorCobrar.monto_total - CuentaPorCobrar.monto_pagado), 0))
            .filter(
                CuentaPorCobrar.organizacion_id == org_id,
                CuentaPorCobrar.estado != EstadoCuenta.PAGADO,
                CuentaPorCobrar.fecha_vencimiento < hoy,
            )
            .one()
        )
        if vencidas[0]:
            items.append(PendienteOut(
                tipo="cobros", nivel="alta", titulo=f"{vencidas[0]} cuenta(s) por cobrar vencidas",
                detalle=f"${float(vencidas[1]):,.2f} pendientes", enlace="/financiero?tab=cobrar",
            ))

    bajo = db.query(func.count(Repuesto.id)).filter(Repuesto.organizacion_id == org_id, Repuesto.stock_actual <= Repuesto.stock_minimo).scalar()
    if bajo:
        items.append(PendienteOut(tipo="stock", nivel="media", titulo=f"{bajo} repuesto(s) por reponer", enlace="/inventario?bajo=1"))

    inicio_dia = datetime.combine(hoy, datetime.min.time(), tzinfo=timezone(timedelta(hours=-5)))
    citas_hoy = (
        db.query(func.count(Cita.id))
        .filter(
            Cita.organizacion_id == org_id,
            Cita.fecha_inicio >= inicio_dia,
            Cita.fecha_inicio < inicio_dia + timedelta(days=1),
            Cita.estado.in_([EstadoCita.PROGRAMADA, EstadoCita.CONFIRMADA]),
        )
        .scalar()
    )
    if citas_hoy:
        items.append(PendienteOut(tipo="citas", nivel="info", titulo=f"{citas_hoy} cita(s) para hoy", enlace="/agenda"))

    recordatorios = len(recordatorios_pendientes(db, org_id))
    if recordatorios:
        items.append(PendienteOut(
            tipo="recordatorios", nivel="info", titulo=f"{recordatorios} cliente(s) para recordar su mantenimiento",
            detalle="Trae clientes de vuelta con un mensaje.", enlace="/recordatorios",
        ))

    from app.services.salud import trabajos_pendientes

    pend = trabajos_pendientes(db, org_id)
    if pend:
        total = sum(float(d.subtotal) for d in pend)
        autos = len({d.orden.vehiculo_id for d in pend})
        items.append(PendienteOut(
            tipo="pendientes", nivel="media", titulo=f"${total:,.0f} en trabajos que los clientes dejaron pendientes",
            detalle=f"{autos} vehículo(s). Un mensaje a tiempo los recupera.", enlace="/recordatorios",
        ))

    bajas = (
        db.query(OrdenTrabajo)
        .filter(
            OrdenTrabajo.organizacion_id == org_id,
            OrdenTrabajo.calificacion.isnot(None),
            OrdenTrabajo.calificacion <= 3,
            OrdenTrabajo.fecha_entrega_real >= ahora - timedelta(days=7),
        )
        .all()
    )
    for o in bajas:
        items.append(PendienteOut(
            tipo="calificacion", nivel="alta", titulo=f"Calificación de {o.calificacion}★ en {o.vehiculo.placa if o.vehiculo else o.numero_orden}",
            detalle=o.comentario_cliente, enlace=f"/ordenes/{o.id}",
        ))

    orden_nivel = {"alta": 0, "media": 1, "info": 2}
    return sorted(items, key=lambda i: orden_nivel[i.nivel])


# ------------------------------------------------------------ Comisiones
class ComisionOut(BaseModel):
    id: int
    orden_id: int
    numero_orden: str | None = None
    placa: str | None = None
    mecanico_id: int
    mecanico_nombre: str
    porcentaje: float
    monto: float
    estado: str
    fecha: datetime | None = None


def _comision_out(c: Comision) -> ComisionOut:
    return ComisionOut(
        id=c.id, orden_id=c.orden_id, numero_orden=c.orden.numero_orden if c.orden else None,
        placa=c.orden.vehiculo.placa if c.orden and c.orden.vehiculo else None,
        mecanico_id=c.mecanico_id, mecanico_nombre=c.mecanico.nombre if c.mecanico else "",
        porcentaje=float(c.porcentaje), monto=float(c.monto), estado=c.estado.value,
        fecha=c.orden.fecha_entrega_real if c.orden else c.creado_en,
    )


@router.get("/comisiones", response_model=list[ComisionOut])
def listar_comisiones(
    estado: str | None = None,
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ComisionOut]:
    query = db.query(Comision).join(Comision.orden).filter(OrdenTrabajo.organizacion_id == org_id)
    # El mecánico solo ve las suyas; finanzas ve todas.
    if usuario.rol not in FINANZAS_ROLES:
        query = query.filter(Comision.mecanico_id == usuario.id)
    if estado:
        query = query.filter(Comision.estado == EstadoComision(estado))
    return [_comision_out(c) for c in query.order_by(Comision.creado_en.desc()).limit(300).all()]


class PagoComisionesIn(BaseModel):
    ids: list[int]
    metodo_pago: MetodoPago = MetodoPago.EFECTIVO


@router.post("/comisiones/pagar", response_model=list[ComisionOut], dependencies=[Depends(require_finanzas)])
def pagar_comisiones(
    payload: PagoComisionesIn,
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ComisionOut]:
    """Liquida comisiones: las marca pagadas y registra el egreso de nómina por mecánico."""
    comisiones = (
        db.query(Comision).join(Comision.orden)
        .filter(OrdenTrabajo.organizacion_id == org_id, Comision.id.in_(payload.ids), Comision.estado == EstadoComision.PENDIENTE)
        .all()
    )
    if not comisiones:
        raise HTTPException(status_code=400, detail="No hay comisiones pendientes seleccionadas")
    por_mecanico: dict[int, list[Comision]] = {}
    for c in comisiones:
        por_mecanico.setdefault(c.mecanico_id, []).append(c)
        c.estado = EstadoComision.PAGADO
    for lista in por_mecanico.values():
        total = round(sum(float(c.monto) for c in lista), 2)
        db.add(Egreso(
            organizacion_id=org_id, categoria=CategoriaEgreso.NOMINA,
            descripcion=f"Comisiones de {lista[0].mecanico.nombre} ({len(lista)} órdenes)",
            monto=total, metodo_pago=payload.metodo_pago, usuario_registro_id=usuario.id,
        ))
    db.commit()
    return [_comision_out(c) for c in comisiones]
