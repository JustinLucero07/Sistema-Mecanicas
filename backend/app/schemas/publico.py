from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.comunes import UrlArchivo


class TallerPublico(BaseModel):
    nombre: str
    telefono: str | None = None
    direccion: str | None = None
    logo_url: UrlArchivo = None
    whatsapp_url: str | None = None


class ItemPublico(BaseModel):
    id: int
    tipo: str
    descripcion: str
    cantidad: float
    precio_unitario: float
    subtotal: float
    aprobado: bool | None = None


class FotoPublica(BaseModel):
    tipo: str
    url: UrlArchivo
    descripcion: str | None = None
    creado_en: datetime | None = None


class PuntoInspeccionPublico(BaseModel):
    sistema: str
    estado: str
    observacion: str | None = None
    foto_url: UrlArchivo = None


class EtapaPublica(BaseModel):
    clave: str
    titulo: str
    estado: str  # hecha, actual, pendiente


class SeguimientoOut(BaseModel):
    taller: TallerPublico
    numero_orden: str
    estado: str
    estado_titulo: str
    etapas: list[EtapaPublica]
    cliente_nombre: str
    vehiculo: dict
    fecha_ingreso: datetime
    fecha_entrega_estimada: datetime | None = None
    fecha_entrega_real: datetime | None = None
    actualizado_en: datetime | None = None
    motivo_ingreso: str | None = None
    diagnostico: str | None = None
    trabajos_realizados: str | None = None
    mecanico_nombre: str | None = None
    items: list[ItemPublico]
    subtotal: float
    descuento: float
    impuestos: float
    total: float
    monto_pagado: float
    saldo_pendiente: float
    cotizacion_estado: str | None = None
    puede_aprobar: bool
    puede_calificar: bool
    calificacion: int | None = None
    fotos: list[FotoPublica]
    inspeccion: list[PuntoInspeccionPublico]
    # Datos para pagar por transferencia (solo si hay saldo y el taller los configuró).
    pago: dict | None = None
    comprobante_enviado: bool = False
    salud: dict | None = None


class RespuestaCotizacion(BaseModel):
    aprobados: list[int] = []
    rechazados: list[int] = []
    comentario: str | None = Field(default=None, max_length=1000)


class CalificacionIn(BaseModel):
    estrellas: int = Field(ge=1, le=5)
    comentario: str | None = Field(default=None, max_length=1000)
