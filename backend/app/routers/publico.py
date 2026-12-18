"""Páginas que abre el cliente desde WhatsApp, sin cuenta ni contraseña.

El acceso se controla solo con el token aleatorio del enlace. Se entrega lo
mínimo: nombre de pila del cliente, el vehículo, el trabajo y el dinero de esa
orden. Nada de cédula, teléfono ni otras órdenes.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.base import EstadoOrden, MotivoMovimientoInventario, RolUsuario, TipoDetalleOrden, TipoFoto, TipoMovimientoInventario
from app.models.inventario import MovimientoInventario, Repuesto
from app.models.orden import Foto, OrdenTrabajo
from app.models.tenant import Organizacion
from app.schemas.publico import (
    CalificacionIn,
    EtapaPublica,
    FotoPublica,
    ItemPublico,
    PuntoInspeccionPublico,
    RespuestaCotizacion,
    SeguimientoOut,
    TallerPublico,
)
from app.services.enlaces import enlace_whatsapp
from app.services.notificaciones import ROLES_RECEPCION, notificar
from app.services.salud import salud_vehiculo
from app.services.storage import subir_archivo

router = APIRouter(prefix="/api/publico", tags=["publico"])

ETAPAS = [
    ("recepcion", "Recibido", {EstadoOrden.RECEPCION, EstadoOrden.PENDIENTE}),
    ("diagnostico", "Diagnóstico", {EstadoOrden.DIAGNOSTICO, EstadoOrden.ESPERANDO_APROBACION}),
    ("reparacion", "En reparación", {EstadoOrden.EN_REPARACION, EstadoOrden.ESPERANDO_REPUESTOS, EstadoOrden.EN_PROCESO}),
    ("calidad", "Control de calidad", {EstadoOrden.CONTROL_CALIDAD}),
    ("listo", "Listo para retirar", {EstadoOrden.LISTO_PARA_ENTREGAR, EstadoOrden.COMPLETADO}),
    ("entregado", "Entregado", {EstadoOrden.ENTREGADO}),
]

TITULOS = {
    EstadoOrden.RECEPCION: "Recibimos su vehículo",
    EstadoOrden.PENDIENTE: "Recibimos su vehículo",
    EstadoOrden.DIAGNOSTICO: "Estamos revisando su vehículo",
    EstadoOrden.ESPERANDO_APROBACION: "Esperamos su aprobación",
    EstadoOrden.ESPERANDO_REPUESTOS: "Esperando repuestos",
    EstadoOrden.EN_REPARACION: "Estamos reparando su vehículo",
    EstadoOrden.EN_PROCESO: "Estamos reparando su vehículo",
    EstadoOrden.CONTROL_CALIDAD: "Revisión final de calidad",
    EstadoOrden.LISTO_PARA_ENTREGAR: "¡Listo para retirar!",
    EstadoOrden.COMPLETADO: "¡Listo para retirar!",
    EstadoOrden.ENTREGADO: "Vehículo entregado",
    EstadoOrden.CANCELADO: "Orden cancelada",
}


def _orden_por_token(db: Session, token: str) -> OrdenTrabajo:
    if len(token) < 20:
        raise HTTPException(status_code=404, detail="Enlace no válido")
    orden = db.query(OrdenTrabajo).filter(OrdenTrabajo.token_publico == token).first()
    if not orden:
        raise HTTPException(status_code=404, detail="Este enlace ya no está disponible")
    org = db.get(Organizacion, orden.organizacion_id)
    if not org or not org.activo:
        raise HTTPException(status_code=404, detail="Este enlace ya no está disponible")
    return orden


def _etapas(estado: EstadoOrden) -> list[EtapaPublica]:
    indice_actual = next((i for i, (_, _, estados) in enumerate(ETAPAS) if estado in estados), -1)
    salida = []
    for i, (clave, titulo, _) in enumerate(ETAPAS):
        if estado == EstadoOrden.CANCELADO:
            e = "pendiente"
        elif i < indice_actual or (estado == EstadoOrden.ENTREGADO and i == indice_actual):
            e = "hecha"
        elif i == indice_actual:
            e = "actual"
        else:
            e = "pendiente"
        salida.append(EtapaPublica(clave=clave, titulo=titulo, estado=e))
    return salida


def _armar(db: Session, orden: OrdenTrabajo) -> SeguimientoOut:
    org = db.get(Organizacion, orden.organizacion_id)
    v = orden.vehiculo
    cliente = orden.cliente or (v.cliente if v else None)
    inspeccion = orden.inspecciones[-1] if orden.inspecciones else None
    return SeguimientoOut(
        taller=TallerPublico(
            nombre=org.nombre,
            telefono=org.telefono,
            direccion=org.direccion,
            logo_url=org.logo_url,
            whatsapp_url=enlace_whatsapp(org.telefono, f"Hola, consulto por la orden {orden.numero_orden}") if org.telefono else None,
        ),
        numero_orden=orden.numero_orden or f"OT-{orden.id}",
        estado=orden.estado.value,
        estado_titulo=TITULOS.get(orden.estado, orden.estado.value),
        etapas=_etapas(orden.estado),
        cliente_nombre=(cliente.nombre.split(" ")[0] if cliente and not cliente.anonimizado_en else ""),
        vehiculo={
            "placa": v.placa if v else "",
            "marca": v.marca if v else None,
            "modelo": v.modelo if v else None,
            "anio": v.anio if v else None,
            "color": v.color if v else None,
        },
        fecha_ingreso=orden.fecha_ingreso,
        fecha_entrega_estimada=orden.fecha_entrega_estimada,
        fecha_entrega_real=orden.fecha_entrega_real,
        actualizado_en=orden.actualizado_en,
        motivo_ingreso=orden.motivo_ingreso,
        diagnostico=orden.diagnostico,
        trabajos_realizados=orden.trabajos_realizados,
        mecanico_nombre=orden.mecanico.nombre.split(" ")[0] if orden.mecanico else None,
        items=[
            ItemPublico(
                id=d.id, tipo=d.tipo.value, descripcion=d.descripcion, cantidad=float(d.cantidad),
                precio_unitario=float(d.precio_unitario), subtotal=float(d.subtotal), aprobado=d.aprobado,
            )
            for d in orden.detalles
        ],
        subtotal=float(orden.subtotal or 0),
        descuento=float(orden.descuento or 0),
        impuestos=float(orden.impuestos or 0),
        total=float(orden.total or 0),
        monto_pagado=float(orden.monto_pagado or 0),
        saldo_pendiente=orden.saldo_pendiente,
        cotizacion_estado=orden.cotizacion_estado,
        puede_aprobar=orden.cotizacion_estado in ("enviada", "vista") and orden.estado not in (EstadoOrden.ENTREGADO, EstadoOrden.CANCELADO),
        puede_calificar=orden.estado == EstadoOrden.ENTREGADO and orden.calificacion is None,
        calificacion=orden.calificacion,
        fotos=[FotoPublica(tipo=f.tipo.value, url=f.url, descripcion=f.descripcion, creado_en=f.creado_en) for f in orden.fotos],
        inspeccion=[
            PuntoInspeccionPublico(sistema=d.sistema, estado=d.estado.value, observacion=d.observacion, foto_url=d.foto_url)
            for d in (inspeccion.detalles if inspeccion else [])
        ],
        pago=(
            {
                "banco": org.banco_nombre, "tipo_cuenta": org.banco_tipo_cuenta, "numero": org.banco_numero,
                "titular": org.banco_titular, "identificacion": org.banco_identificacion,
            }
            if org.banco_numero and orden.saldo_pendiente > 0 and orden.estado != EstadoOrden.CANCELADO
            else None
        ),
        comprobante_enviado=any(f.tipo == TipoFoto.COMPROBANTE for f in orden.fotos),
        salud=(lambda s: {"puntaje": s.puntaje, "nivel": s.nivel, "factores": s.factores})(salud_vehiculo(db, v)) if v else None,
    )


@router.get("/orden/{token}", response_model=SeguimientoOut)
def ver_seguimiento(token: str, db: Session = Depends(get_db)) -> SeguimientoOut:
    orden = _orden_por_token(db, token)
    ahora = datetime.now(timezone.utc)
    if orden.seguimiento_visto_en is None or (ahora - orden.seguimiento_visto_en).total_seconds() > 600:
        orden.seguimiento_visto_en = ahora
    if orden.cotizacion_estado == "enviada":
        # Solo la primera apertura del presupuesto genera aviso.
        orden.cotizacion_estado = "vista"
        notificar(
            db, orden.organizacion_id, "cotizacion_vista",
            f"El cliente abrió el presupuesto de {orden.vehiculo.placa if orden.vehiculo else orden.numero_orden}",
            None, f"/ordenes/{orden.id}", roles=ROLES_RECEPCION,
        )
    db.commit()
    db.refresh(orden)
    return _armar(db, orden)


@router.post("/orden/{token}/respuesta", response_model=SeguimientoOut)
def responder_cotizacion(token: str, payload: RespuestaCotizacion, db: Session = Depends(get_db)) -> SeguimientoOut:
    orden = _orden_por_token(db, token)
    if orden.cotizacion_estado not in ("enviada", "vista"):
        raise HTTPException(status_code=400, detail="Este presupuesto ya fue respondido")
    ids = {d.id for d in orden.detalles}
    if not set(payload.aprobados) | set(payload.rechazados) <= ids:
        raise HTTPException(status_code=400, detail="El presupuesto cambió. Recarga la página.")

    aprobados = set(payload.aprobados)
    for d in orden.detalles:
        nuevo = d.id in aprobados
        if d.aprobado is not False and not nuevo and d.tipo == TipoDetalleOrden.REPUESTO and d.repuesto_id:
            # El repuesto rechazado vuelve a bodega.
            repuesto = db.get(Repuesto, d.repuesto_id)
            if repuesto:
                antes = repuesto.stock_actual
                repuesto.stock_actual += int(d.cantidad)
                db.add(
                    MovimientoInventario(
                        organizacion_id=orden.organizacion_id, repuesto_id=repuesto.id,
                        tipo=TipoMovimientoInventario.ENTRADA, motivo=MotivoMovimientoInventario.DEVOLUCION,
                        cantidad=int(d.cantidad), stock_anterior=antes, stock_nuevo=repuesto.stock_actual,
                        orden_id=orden.id, observacion=f"Rechazado por el cliente en {orden.numero_orden}",
                    )
                )
        d.aprobado = nuevo

    algo_aprobado = bool(aprobados)
    orden.cotizacion_estado = "aprobada" if algo_aprobado else "rechazada"
    orden.cotizacion_respondida_en = datetime.now(timezone.utc)
    if payload.comentario:
        orden.comentario_cliente = payload.comentario.strip()
    if algo_aprobado and orden.estado in (EstadoOrden.ESPERANDO_APROBACION, EstadoOrden.DIAGNOSTICO, EstadoOrden.RECEPCION):
        orden.estado = EstadoOrden.EN_REPARACION
    orden.recalcular_totales()

    placa = orden.vehiculo.placa if orden.vehiculo else orden.numero_orden
    titulo = (
        f"✅ Aprobado: {placa} ({len(aprobados)} de {len(ids)} ítems)" if algo_aprobado else f"❌ {placa}: el cliente rechazó el presupuesto"
    )
    notificar(db, orden.organizacion_id, "aprobacion", titulo, payload.comentario, f"/ordenes/{orden.id}", roles=ROLES_RECEPCION)
    if orden.mecanico_id:
        notificar(db, orden.organizacion_id, "aprobacion", titulo, payload.comentario, f"/ordenes/{orden.id}", usuario_id=orden.mecanico_id)
    db.commit()
    db.refresh(orden)
    return _armar(db, orden)


@router.post("/orden/{token}/calificar", response_model=SeguimientoOut)
def calificar(token: str, payload: CalificacionIn, db: Session = Depends(get_db)) -> SeguimientoOut:
    orden = _orden_por_token(db, token)
    if orden.estado != EstadoOrden.ENTREGADO:
        raise HTTPException(status_code=400, detail="Podrá calificar cuando reciba su vehículo")
    if orden.calificacion is not None:
        raise HTTPException(status_code=400, detail="Ya calificó este servicio. ¡Gracias!")
    orden.calificacion = payload.estrellas
    if payload.comentario:
        orden.comentario_cliente = payload.comentario.strip()
    estrellas = "★" * payload.estrellas + "☆" * (5 - payload.estrellas)
    notificar(
        db, orden.organizacion_id, "calificacion", f"{estrellas} {orden.vehiculo.placa if orden.vehiculo else ''}",
        payload.comentario, f"/ordenes/{orden.id}", roles=ROLES_RECEPCION,
    )
    db.commit()
    db.refresh(orden)
    return _armar(db, orden)


@router.post("/orden/{token}/comprobante", response_model=SeguimientoOut)
async def subir_comprobante(token: str, foto: UploadFile, db: Session = Depends(get_db)) -> SeguimientoOut:
    """El cliente sube la foto de su transferencia; caja la verifica y registra el pago."""
    orden = _orden_por_token(db, token)
    if orden.saldo_pendiente <= 0:
        raise HTTPException(status_code=400, detail="Esta orden no tiene saldo pendiente")
    if sum(1 for f in orden.fotos if f.tipo == TipoFoto.COMPROBANTE) >= 5:
        raise HTTPException(status_code=400, detail="Ya se recibieron varios comprobantes. Comuníquese con el taller.")
    url = subir_archivo(await foto.read(), carpeta=f"ordenes/{orden.id}/comprobantes")
    db.add(Foto(orden_id=orden.id, tipo=TipoFoto.COMPROBANTE, url=url, descripcion="Comprobante enviado por el cliente"))
    notificar(
        db, orden.organizacion_id, "comprobante",
        f"💸 Comprobante de pago: {orden.vehiculo.placa if orden.vehiculo else orden.numero_orden}",
        f"Saldo de la orden: ${orden.saldo_pendiente:,.2f}. Verifícalo y registra el pago.",
        f"/ordenes/{orden.id}", roles=ROLES_RECEPCION + (RolUsuario.CAJERO, RolUsuario.CONTABILIDAD),
    )
    db.commit()
    db.refresh(orden)
    return _armar(db, orden)
