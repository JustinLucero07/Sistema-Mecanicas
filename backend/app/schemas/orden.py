from app.schemas.comunes import UrlArchivo
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.base import EstadoOrden, PrioridadOrden, TipoDetalleOrden, TipoFoto
from app.schemas.cliente import ClienteOut
from app.schemas.inspeccion import ChecklistRecepcionCreate, ChecklistRecepcionOut, InspeccionOut
from app.schemas.usuario import UsuarioOut
from app.schemas.vehiculo import VehiculoOut


class DetalleOrdenBase(BaseModel):
    tipo: TipoDetalleOrden
    descripcion: str
    cantidad: float = 1.0
    precio_unitario: float
    costo_unitario: float = 0.0
    repuesto_id: int | None = None


class DetalleOrdenCreate(DetalleOrdenBase):
    pass


class DetalleOrdenOut(DetalleOrdenBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    subtotal: float
    aprobado: bool | None = None


class RegistroTiempoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    mecanico_id: int
    inicio: datetime
    fin: datetime | None = None
    nota: str | None = None


class FotoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    tipo: TipoFoto
    url: UrlArchivo
    descripcion: str | None = None
    creado_en: datetime | None = None


class OrdenTrabajoBase(BaseModel):
    vehiculo_id: int
    cliente_id: int | None = None
    mecanico_id: int | None = None
    sucursal_id: int | None = None
    numero_orden: str | None = None
    fecha_ingreso: datetime | None = None
    fecha_entrega_estimada: datetime | None = None
    kilometraje_ingreso: int | None = None
    motivo_ingreso: str | None = None
    trabajos_solicitados: str | None = None
    diagnostico: str | None = None
    trabajos_realizados: str | None = None
    observaciones: str | None = None
    prioridad: PrioridadOrden = PrioridadOrden.NORMAL


class OrdenTrabajoCreate(OrdenTrabajoBase):
    detalles: list[DetalleOrdenCreate] = []
    checklist: ChecklistRecepcionCreate | None = None


class OrdenTrabajoUpdate(BaseModel):
    mecanico_id: int | None = None
    sucursal_id: int | None = None
    motivo_ingreso: str | None = None
    trabajos_solicitados: str | None = None
    diagnostico: str | None = None
    trabajos_realizados: str | None = None
    observaciones: str | None = None
    estado: EstadoOrden | None = None
    prioridad: PrioridadOrden | None = None
    fecha_entrega_estimada: datetime | None = None
    fecha_entrega_real: datetime | None = None
    descuento: float | None = None
    impuestos: float | None = None
    firma_cliente_url: str | None = None
    firma_mecanico_url: str | None = None


class OrdenTrabajoOut(OrdenTrabajoBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    estado: EstadoOrden
    subtotal: float
    descuento: float
    impuestos: float
    total: float
    monto_pagado: float
    saldo_pendiente: float
    fecha_ingreso: datetime
    fecha_entrega_real: datetime | None = None
    firma_cliente_url: UrlArchivo = None
    firma_mecanico_url: UrlArchivo = None
    firma_entrega_url: UrlArchivo = None

    token_publico: str | None = None
    cotizacion_estado: str | None = None
    cotizacion_enviada_en: datetime | None = None
    cotizacion_respondida_en: datetime | None = None
    seguimiento_visto_en: datetime | None = None
    cliente_avisado_listo_en: datetime | None = None
    calificacion: int | None = None
    comentario_cliente: str | None = None
    segundos_trabajados: int = 0
    cronometro_activo: bool = False
    actualizado_en: datetime | None = None
    registros_tiempo: list[RegistroTiempoOut] = []

    detalles: list[DetalleOrdenOut] = []
    fotos: list[FotoOut] = []
    checklist_recepcion: ChecklistRecepcionOut | None = None
    inspecciones: list[InspeccionOut] = []
    vehiculo: VehiculoOut | None = None
    cliente: ClienteOut | None = None
    mecanico: UsuarioOut | None = None


class EnlaceClienteOut(BaseModel):
    """Enlace público y mensaje listo para enviar por WhatsApp."""

    url: str
    mensaje: str
    whatsapp_url: str
    telefono: str | None = None
    # True si el sistema ya lo envió solo por la API de WhatsApp Business.
    enviado: bool = False


class CronometroIn(BaseModel):
    nota: str | None = None
