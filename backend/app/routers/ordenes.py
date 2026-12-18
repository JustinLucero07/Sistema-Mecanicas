from datetime import date, datetime, timezone

from dateutil.relativedelta import relativedelta

from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_tenant_id, get_current_user, require_staff
from app.database import get_db
from app.models.base import (
    EstadoComision,
    EstadoCuenta,
    EstadoOrden,
    MetodoPago,
    MotivoMovimientoInventario,
    TipoDetalleOrden,
    TipoFoto,
    TipoMovimientoInventario,
)
from app.models.financiero import CuentaPorCobrar, Ingreso
from app.models.inspeccion import ChecklistRecepcion, DetalleInspeccion, Inspeccion
from app.models.inventario import MovimientoInventario, Repuesto
from app.models.operacion import RegistroTiempo
from app.models.tenant import Organizacion
from app.models.orden import Comision, DetalleOrden, Foto, OrdenTrabajo
from app.models.usuario import Usuario
from app.models.vehiculo import Vehiculo
from app.schemas.financiero import PagoOrdenRequest
from app.schemas.inspeccion import ChecklistRecepcionCreate, InspeccionCreate, InspeccionOut
from app.schemas.orden import (
    CronometroIn,
    DetalleOrdenCreate,
    EnlaceClienteOut,
    OrdenTrabajoCreate,
    OrdenTrabajoOut,
    OrdenTrabajoUpdate,
)
from app.services.enlaces import (
    descripcion_vehiculo,
    enlace_whatsapp,
    nombre_corto,
    telefono_whatsapp,
    url_seguimiento,
)
from app.services import whatsapp
from app.services.notificaciones import ROLES_RECEPCION, notificar
from app.services.storage import subir_archivo, url_firmada

router = APIRouter(prefix="/api/ordenes", tags=["ordenes"], dependencies=[Depends(require_staff)])


def _calcular_subtotal(detalle: DetalleOrdenCreate) -> float:
    return round(float(detalle.cantidad) * float(detalle.precio_unitario), 2)


def _descontar_inventario(db: Session, orden: OrdenTrabajo, detalle: DetalleOrden, org_id: int) -> None:
    if detalle.tipo != TipoDetalleOrden.REPUESTO or not detalle.repuesto_id:
        return
    repuesto = (
        db.query(Repuesto)
        .filter(Repuesto.id == detalle.repuesto_id, Repuesto.organizacion_id == org_id)
        .first()
    )
    if not repuesto:
        return

    stock_ant = repuesto.stock_actual
    repuesto.stock_actual -= int(detalle.cantidad)
    mov = MovimientoInventario(
        organizacion_id=org_id,
        repuesto_id=repuesto.id,
        tipo=TipoMovimientoInventario.SALIDA,
        motivo=MotivoMovimientoInventario.USO_EN_ORDEN,
        cantidad=int(detalle.cantidad),
        stock_anterior=stock_ant,
        stock_nuevo=repuesto.stock_actual,
        orden_id=orden.id,
        observacion=f"Uso en Orden #{orden.numero_orden or orden.id}",
    )
    db.add(mov)


def _reintegrar_inventario(db: Session, orden: OrdenTrabajo, detalle: DetalleOrden, org_id: int) -> None:
    if detalle.tipo != TipoDetalleOrden.REPUESTO or not detalle.repuesto_id:
        return
    repuesto = (
        db.query(Repuesto)
        .filter(Repuesto.id == detalle.repuesto_id, Repuesto.organizacion_id == org_id)
        .first()
    )
    if not repuesto:
        return

    stock_ant = repuesto.stock_actual
    repuesto.stock_actual += int(detalle.cantidad)
    mov = MovimientoInventario(
        organizacion_id=org_id,
        repuesto_id=repuesto.id,
        tipo=TipoMovimientoInventario.ENTRADA,
        motivo=MotivoMovimientoInventario.DEVOLUCION,
        cantidad=int(detalle.cantidad),
        stock_anterior=stock_ant,
        stock_nuevo=repuesto.stock_actual,
        orden_id=orden.id,
        observacion=f"Removido de Orden #{orden.numero_orden or orden.id}",
    )
    db.add(mov)


@router.get("", response_model=list[OrdenTrabajoOut])
def listar_ordenes(
    vehiculo_id: int | None = None,
    cliente_id: int | None = None,
    mecanico_id: int | None = None,
    estado: str | None = None,
    sucursal_id: int | None = None,
    abiertas: bool = False,
    q: str | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[OrdenTrabajo]:
    query = db.query(OrdenTrabajo).filter(OrdenTrabajo.organizacion_id == org_id)
    if sucursal_id:
        query = query.filter(OrdenTrabajo.sucursal_id == sucursal_id)
    if abiertas:
        query = query.filter(OrdenTrabajo.estado.notin_([EstadoOrden.ENTREGADO, EstadoOrden.CANCELADO]))

    if vehiculo_id:
        query = query.filter(OrdenTrabajo.vehiculo_id == vehiculo_id)
    if cliente_id:
        query = query.filter(OrdenTrabajo.cliente_id == cliente_id)
    if mecanico_id:
        query = query.filter(OrdenTrabajo.mecanico_id == mecanico_id)
    if estado:
        query = query.filter(OrdenTrabajo.estado == estado)
    if q:
        query = query.join(OrdenTrabajo.vehiculo).filter(
            or_(
                OrdenTrabajo.numero_orden.ilike(f"%{q}%"),
                Vehiculo.placa.ilike(f"%{q}%"),
                OrdenTrabajo.motivo_ingreso.ilike(f"%{q}%"),
            )
        )

    return query.order_by(OrdenTrabajo.fecha_ingreso.desc()).all()


@router.get("/{orden_id}", response_model=OrdenTrabajoOut)
def obtener_orden(
    orden_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")
    return orden


@router.post("", response_model=OrdenTrabajoOut, status_code=201)
def crear_orden(
    payload: OrdenTrabajoCreate,
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    vehiculo = (
        db.query(Vehiculo)
        .filter(Vehiculo.id == payload.vehiculo_id, Vehiculo.organizacion_id == org_id)
        .first()
    )
    if not vehiculo:
        raise HTTPException(status_code=404, detail="Vehículo no encontrado")

    cliente_id = payload.cliente_id or vehiculo.cliente_id

    # Generar correlativo de orden si no viene
    count = db.query(OrdenTrabajo).filter(OrdenTrabajo.organizacion_id == org_id).count()
    numero_orden = payload.numero_orden or f"OT-{datetime.now().year}-{count + 1:04d}"

    orden_data = payload.model_dump(exclude={"detalles", "checklist"})
    orden_data["organizacion_id"] = org_id
    orden_data["cliente_id"] = cliente_id
    orden_data["numero_orden"] = numero_orden
    if not orden_data.get("sucursal_id"):
        orden_data["sucursal_id"] = usuario.sucursal_id
    if not orden_data.get("fecha_ingreso"):
        orden_data["fecha_ingreso"] = datetime.now(timezone.utc)

    orden = OrdenTrabajo(**orden_data)
    db.add(orden)
    db.flush()

    # Checklist visual de recepción
    if payload.checklist:
        checklist = ChecklistRecepcion(
            orden_id=orden.id,
            **payload.checklist.model_dump(),
        )
        db.add(checklist)

    # Detalles de repuestos y mano de obra
    for detalle_in in payload.detalles:
        detalle = DetalleOrden(
            orden_id=orden.id,
            subtotal=_calcular_subtotal(detalle_in),
            **detalle_in.model_dump(),
        )
        db.add(detalle)
        db.flush()
        _descontar_inventario(db, orden, detalle, org_id)

    # Actualizar kilometraje del vehículo si se ingresó
    if payload.kilometraje_ingreso:
        if vehiculo.kilometraje_actual and payload.kilometraje_ingreso > vehiculo.kilometraje_actual:
            vehiculo.kilometraje_anterior = vehiculo.kilometraje_actual
        vehiculo.kilometraje_actual = payload.kilometraje_ingreso

    vehiculo.estado = "en_taller"
    orden.recalcular_totales()
    if orden.mecanico_id:
        _avisar_asignacion(db, orden, vehiculo)

    db.commit()
    db.refresh(orden)
    return orden


@router.patch("/{orden_id}", response_model=OrdenTrabajoOut)
def actualizar_orden(
    orden_id: int,
    payload: OrdenTrabajoUpdate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    mecanico_antes = orden.mecanico_id
    estado_antes = orden.estado
    for campo, valor in payload.model_dump(exclude_unset=True).items():
        setattr(orden, campo, valor)

    if orden.mecanico_id and orden.mecanico_id != mecanico_antes:
        _avisar_asignacion(db, orden, orden.vehiculo)

    if payload.estado and payload.estado != estado_antes:
        _al_cambiar_estado(db, orden, org_id)

    orden.recalcular_totales()
    db.commit()
    db.refresh(orden)
    return orden


def _avisar_asignacion(db: Session, orden: OrdenTrabajo, vehiculo: Vehiculo | None) -> None:
    placa = vehiculo.placa if vehiculo else ""
    notificar(
        db,
        orden.organizacion_id,
        "asignacion",
        f"Te asignaron {placa}".strip(),
        orden.motivo_ingreso or "Nuevo trabajo en el taller",
        f"/ordenes/{orden.id}",
        usuario_id=orden.mecanico_id,
    )


def _cerrar_cronometros(orden: OrdenTrabajo) -> None:
    ahora = datetime.now(timezone.utc)
    for r in orden.registros_tiempo:
        if r.fin is None:
            r.fin = ahora


def _al_cambiar_estado(db: Session, orden: OrdenTrabajo, org_id: int) -> None:
    placa = orden.vehiculo.placa if orden.vehiculo else ""
    if orden.estado == EstadoOrden.LISTO_PARA_ENTREGAR:
        _cerrar_cronometros(orden)
        notificar(
            db, org_id, "listo", f"{placa} está listo para entregar",
            "Avisa al cliente por WhatsApp desde la orden.", f"/ordenes/{orden.id}", roles=ROLES_RECEPCION,
        )
    if orden.estado == EstadoOrden.CONTROL_CALIDAD:
        _cerrar_cronometros(orden)
    if orden.estado in (EstadoOrden.ENTREGADO, EstadoOrden.CANCELADO):
        _cerrar_cronometros(orden)
        if orden.vehiculo:
            orden.vehiculo.estado = "activo"
    if orden.estado == EstadoOrden.ENTREGADO:
        if not orden.fecha_entrega_real:
            orden.fecha_entrega_real = datetime.now(timezone.utc)
        _registrar_comision(db, orden)
        _programar_mantenimiento(orden)


def _registrar_comision(db: Session, orden: OrdenTrabajo) -> None:
    """Comisión del mecánico: porcentaje del taller sobre la mano de obra cobrada."""
    if not orden.mecanico_id or orden.comision is not None:
        return
    mano_obra = sum(
        float(d.subtotal) for d in orden.detalles
        if d.tipo == TipoDetalleOrden.MANO_OBRA and d.aprobado is not False
    )
    org = db.get(Organizacion, orden.organizacion_id)
    porcentaje = float(org.comision_pct or 0) if org else 0.0
    if mano_obra <= 0 or porcentaje <= 0:
        return
    db.add(
        Comision(
            mecanico_id=orden.mecanico_id,
            orden_id=orden.id,
            porcentaje=porcentaje,
            monto=round(mano_obra * porcentaje / 100, 2),
            estado=EstadoComision.PENDIENTE,
        )
    )


def _programar_mantenimiento(orden: OrdenTrabajo) -> None:
    """Próximo servicio sugerido: +5 000 km o +6 meses, si el taller no fijó otro."""
    v = orden.vehiculo
    if not v:
        return
    km = orden.kilometraje_ingreso or v.kilometraje_actual
    if km and (not v.proximo_mantenimiento_km or v.proximo_mantenimiento_km <= km):
        v.proximo_mantenimiento_km = km + 5000
    hoy = date.today()
    if not v.proximo_mantenimiento_fecha or v.proximo_mantenimiento_fecha <= hoy:
        v.proximo_mantenimiento_fecha = hoy + relativedelta(months=6)
    v.recordatorio_enviado_en = None


@router.post("/{orden_id}/detalles", response_model=OrdenTrabajoOut)
def agregar_detalle(
    orden_id: int,
    payload: DetalleOrdenCreate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    detalle = DetalleOrden(
        orden_id=orden.id,
        subtotal=_calcular_subtotal(payload),
        **payload.model_dump(),
    )
    db.add(detalle)
    db.flush()

    _descontar_inventario(db, orden, detalle, org_id)
    orden.recalcular_totales()

    db.commit()
    db.refresh(orden)
    return orden


@router.delete("/{orden_id}/detalles/{detalle_id}", response_model=OrdenTrabajoOut)
def eliminar_detalle(
    orden_id: int,
    detalle_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    detalle = (
        db.query(DetalleOrden)
        .filter(DetalleOrden.id == detalle_id, DetalleOrden.orden_id == orden_id)
        .first()
    )
    if not detalle:
        raise HTTPException(status_code=404, detail="Detalle no encontrado")

    _reintegrar_inventario(db, orden, detalle, org_id)
    db.delete(detalle)
    db.flush()

    orden.recalcular_totales()
    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/fotos", response_model=OrdenTrabajoOut)
async def subir_foto_orden(
    orden_id: int,
    foto: UploadFile,
    tipo: TipoFoto = Form(TipoFoto.ANTES),
    descripcion: str | None = Form(None),
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    contenido = await foto.read()
    url = subir_archivo(contenido, carpeta=f"ordenes/{orden_id}")
    db.add(Foto(orden_id=orden_id, tipo=tipo, url=url, descripcion=descripcion))
    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/pagar", response_model=OrdenTrabajoOut)
def registrar_pago_orden(
    orden_id: int,
    payload: PagoOrdenRequest,
    org_id: int = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    """Registra un cobro parcial o total de la orden y actualiza el saldo."""
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    ingreso = Ingreso(
        organizacion_id=org_id,
        orden_id=orden.id,
        cliente_id=orden.cliente_id,
        concepto=payload.concepto or f"Abono a Orden #{orden.numero_orden or orden.id}",
        monto=payload.monto,
        metodo_pago=payload.metodo_pago,
        numero_referencia=payload.numero_referencia,
        usuario_registro_id=current_user.id,
    )
    db.add(ingreso)

    orden.monto_pagado = float(orden.monto_pagado or 0) + float(payload.monto)

    # Si aún queda saldo, se genera/actualiza cuenta por cobrar
    saldo = orden.saldo_pendiente
    cxc = db.query(CuentaPorCobrar).filter(CuentaPorCobrar.orden_id == orden.id).first()
    if saldo > 0:
        if not cxc and orden.cliente_id:
            cxc = CuentaPorCobrar(
                organizacion_id=org_id,
                cliente_id=orden.cliente_id,
                orden_id=orden.id,
                monto_total=orden.total,
                monto_pagado=orden.monto_pagado,
                estado=EstadoCuenta.PARCIAL,
            )
            db.add(cxc)
        elif cxc:
            cxc.monto_pagado = orden.monto_pagado
            cxc.estado = EstadoCuenta.PARCIAL
    elif cxc:
        cxc.monto_pagado = orden.total
        cxc.estado = EstadoCuenta.PAGADO

    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/inspeccion", response_model=InspeccionOut)
def guardar_inspeccion(
    orden_id: int,
    payload: InspeccionCreate,
    org_id: int = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Inspeccion:
    """Guarda la inspección técnica multipunto del vehículo."""
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    inspeccion = Inspeccion(
        orden_id=orden.id,
        inspector_id=current_user.id,
        observaciones=payload.observaciones,
    )
    db.add(inspeccion)
    db.flush()

    for item_in in payload.detalles:
        detalle = DetalleInspeccion(
            inspeccion_id=inspeccion.id,
            **item_in.model_dump(),
        )
        db.add(detalle)

    db.commit()
    db.refresh(inspeccion)
    return inspeccion


@router.post("/{orden_id}/checklist", response_model=OrdenTrabajoOut)
def guardar_checklist(
    orden_id: int,
    payload: ChecklistRecepcionCreate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    """Registra o actualiza el checklist visual 360° de recepción."""
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")

    checklist = db.query(ChecklistRecepcion).filter(ChecklistRecepcion.orden_id == orden_id).first()
    if checklist:
        for campo, valor in payload.model_dump().items():
            setattr(checklist, campo, valor)
    else:
        checklist = ChecklistRecepcion(orden_id=orden.id, **payload.model_dump())
        db.add(checklist)

    db.commit()
    db.refresh(orden)
    return orden


def _orden_o_404(db: Session, orden_id: int, org_id: int) -> OrdenTrabajo:
    orden = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.id == orden_id, OrdenTrabajo.organizacion_id == org_id)
        .first()
    )
    if not orden:
        raise HTTPException(status_code=404, detail="Orden no encontrada")
    return orden


def _telefono_cliente(orden: OrdenTrabajo) -> str | None:
    cliente = orden.cliente or (orden.vehiculo.cliente if orden.vehiculo else None)
    if not cliente:
        return None
    return cliente.whatsapp or cliente.telefono


def _enlace(orden: OrdenTrabajo, mensaje: str, url: str, enviar: bool = True) -> EnlaceClienteOut:
    """Envía solo por WhatsApp si está configurado; si no, devuelve el enlace wa.me para un toque."""
    telefono = _telefono_cliente(orden)
    return EnlaceClienteOut(
        url=url,
        mensaje=mensaje,
        whatsapp_url=enlace_whatsapp(telefono, mensaje),
        telefono=telefono_whatsapp(telefono),
        enviado=enviar and whatsapp.enviar(telefono, mensaje),
    )


# ------------------------------------------------------------- Firmas
@router.post("/{orden_id}/firma", response_model=OrdenTrabajoOut)
async def guardar_firma(
    orden_id: int,
    firma: UploadFile,
    tipo: str = Form("cliente"),
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    """Firma dibujada en pantalla. tipo: cliente (recepción), entrega o mecanico."""
    campos = {"cliente": "firma_cliente_url", "entrega": "firma_entrega_url", "mecanico": "firma_mecanico_url"}
    if tipo not in campos:
        raise HTTPException(status_code=400, detail="Tipo de firma no válido")
    orden = _orden_o_404(db, orden_id, org_id)
    url = subir_archivo(await firma.read(), carpeta=f"ordenes/{orden_id}/firmas")
    setattr(orden, campos[tipo], url)
    if tipo == "cliente" and orden.checklist_recepcion:
        orden.checklist_recepcion.firma_cliente_url = url
    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/archivo")
async def subir_archivo_orden(
    orden_id: int,
    foto: UploadFile,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> dict:
    """Sube una foto suelta (p. ej. de un punto de inspección) y devuelve su referencia."""
    _orden_o_404(db, orden_id, org_id)
    ref = subir_archivo(await foto.read(), carpeta=f"ordenes/{orden_id}/inspeccion")
    return {"referencia": ref, "url": url_firmada(ref)}


# ------------------------------------------- Cliente: presupuesto y seguimiento
@router.post("/{orden_id}/enviar-cotizacion", response_model=EnlaceClienteOut)
def enviar_cotizacion(
    orden_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> EnlaceClienteOut:
    """Deja el presupuesto listo para que el cliente lo apruebe desde su celular."""
    orden = _orden_o_404(db, orden_id, org_id)
    if not orden.detalles:
        raise HTTPException(status_code=400, detail="Agrega al menos un trabajo o repuesto antes de enviar el presupuesto")
    url = url_seguimiento(orden)
    orden.cotizacion_estado = "enviada"
    orden.cotizacion_enviada_en = datetime.now(timezone.utc)
    orden.cotizacion_respondida_en = None
    if orden.estado in (EstadoOrden.RECEPCION, EstadoOrden.DIAGNOSTICO):
        orden.estado = EstadoOrden.ESPERANDO_APROBACION
    nombre = nombre_corto(orden)
    mensaje = (
        f"Hola {nombre}, le saluda el taller. Ya revisamos su {descripcion_vehiculo(orden)}. "
        f"Puede ver el presupuesto con fotos y aprobarlo aquí: {url}"
    ).replace("Hola , ", "Hola, ")
    db.commit()
    return _enlace(orden, mensaje, url)


@router.post("/{orden_id}/enlace-seguimiento", response_model=EnlaceClienteOut)
def enlace_seguimiento(
    orden_id: int,
    enviar: bool = True,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> EnlaceClienteOut:
    orden = _orden_o_404(db, orden_id, org_id)
    url = url_seguimiento(orden)
    nombre = nombre_corto(orden)
    mensaje = (
        f"Hola {nombre}, recibimos su {descripcion_vehiculo(orden)}. "
        f"Puede seguir el avance de la reparación en vivo aquí: {url}"
    ).replace("Hola , ", "Hola, ")
    db.commit()
    return _enlace(orden, mensaje, url, enviar=enviar)


@router.post("/{orden_id}/avisar-listo", response_model=EnlaceClienteOut)
def avisar_listo(
    orden_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> EnlaceClienteOut:
    orden = _orden_o_404(db, orden_id, org_id)
    url = url_seguimiento(orden)
    nombre = nombre_corto(orden)
    saldo = orden.saldo_pendiente
    cobro = f" El saldo a cancelar es ${saldo:,.2f}." if saldo > 0 else ""
    mensaje = (
        f"Hola {nombre}, su {descripcion_vehiculo(orden)} ya está listo para retirar.{cobro} "
        f"Detalle del trabajo: {url}"
    ).replace("Hola , ", "Hola, ")
    orden.cliente_avisado_listo_en = datetime.now(timezone.utc)
    db.commit()
    return _enlace(orden, mensaje, url)


# ------------------------------------------------------------- Cronómetro
@router.post("/{orden_id}/cronometro/iniciar", response_model=OrdenTrabajoOut)
def iniciar_cronometro(
    orden_id: int,
    payload: CronometroIn | None = None,
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = _orden_o_404(db, orden_id, org_id)
    ahora = datetime.now(timezone.utc)
    # Un mecánico trabaja en un auto a la vez: se pausa cualquier otro tramo suyo.
    abiertos = (
        db.query(RegistroTiempo)
        .filter(RegistroTiempo.mecanico_id == usuario.id, RegistroTiempo.fin.is_(None))
        .all()
    )
    for r in abiertos:
        r.fin = ahora
    db.add(
        RegistroTiempo(
            organizacion_id=org_id, orden_id=orden.id, mecanico_id=usuario.id, inicio=ahora,
            nota=payload.nota if payload else None,
        )
    )
    if orden.estado in (EstadoOrden.RECEPCION, EstadoOrden.ESPERANDO_REPUESTOS) and orden.cotizacion_estado != "enviada":
        orden.estado = EstadoOrden.EN_REPARACION if orden.estado == EstadoOrden.ESPERANDO_REPUESTOS else EstadoOrden.DIAGNOSTICO
    if not orden.mecanico_id:
        orden.mecanico_id = usuario.id
    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/cronometro/pausar", response_model=OrdenTrabajoOut)
def pausar_cronometro(
    orden_id: int,
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    orden = _orden_o_404(db, orden_id, org_id)
    ahora = datetime.now(timezone.utc)
    for r in orden.registros_tiempo:
        if r.fin is None and r.mecanico_id == usuario.id:
            r.fin = ahora
    db.commit()
    db.refresh(orden)
    return orden


@router.get("/trabajo/activo", response_model=OrdenTrabajoOut | None)
def trabajo_activo(
    org_id: int = Depends(get_current_tenant_id),
    usuario: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrdenTrabajo | None:
    """La orden en la que el usuario tiene el cronómetro corriendo, si hay una."""
    registro = (
        db.query(RegistroTiempo)
        .filter(
            RegistroTiempo.mecanico_id == usuario.id,
            RegistroTiempo.fin.is_(None),
            RegistroTiempo.organizacion_id == org_id,
        )
        .first()
    )
    return registro.orden if registro else None


# ------------------------------------------------------------- Paquetes y pendientes
@router.post("/{orden_id}/paquete/{paquete_id}", response_model=OrdenTrabajoOut)
def agregar_paquete(
    orden_id: int,
    paquete_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    """Agrega todas las líneas de un paquete de servicio; los repuestos se descuentan del inventario."""
    from app.models.operacion import PaqueteServicio

    orden = _orden_o_404(db, orden_id, org_id)
    paquete = db.query(PaqueteServicio).filter(PaqueteServicio.id == paquete_id, PaqueteServicio.organizacion_id == org_id).first()
    if not paquete:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")
    for item in paquete.items:
        linea = DetalleOrdenCreate(**item)
        detalle = DetalleOrden(orden_id=orden.id, subtotal=_calcular_subtotal(linea), **linea.model_dump())
        if detalle.repuesto_id:
            r = db.query(Repuesto).filter(Repuesto.id == detalle.repuesto_id, Repuesto.organizacion_id == org_id).first()
            if r:
                detalle.costo_unitario = float(r.costo_compra or 0)
        db.add(detalle)
        db.flush()
        _descontar_inventario(db, orden, detalle, org_id)
    orden.recalcular_totales()
    db.commit()
    db.refresh(orden)
    return orden


@router.post("/{orden_id}/retomar-pendiente/{detalle_id}", response_model=OrdenTrabajoOut)
def retomar_pendiente(
    orden_id: int,
    detalle_id: int,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> OrdenTrabajo:
    """Copia a esta orden un trabajo que el cliente rechazó en una visita anterior."""
    orden = _orden_o_404(db, orden_id, org_id)
    viejo = db.query(DetalleOrden).join(OrdenTrabajo).filter(DetalleOrden.id == detalle_id, OrdenTrabajo.organizacion_id == org_id).first()
    if not viejo or viejo.aprobado is not False:
        raise HTTPException(status_code=404, detail="Trabajo pendiente no encontrado")
    nuevo = DetalleOrden(
        orden_id=orden.id, tipo=viejo.tipo, descripcion=viejo.descripcion, cantidad=viejo.cantidad,
        precio_unitario=viejo.precio_unitario, costo_unitario=viejo.costo_unitario, subtotal=viejo.subtotal,
        repuesto_id=viejo.repuesto_id,
    )
    db.add(nuevo)
    db.flush()
    _descontar_inventario(db, orden, nuevo, org_id)
    viejo.rechazo_resuelto_en = datetime.now(timezone.utc)
    orden.recalcular_totales()
    db.commit()
    db.refresh(orden)
    return orden
