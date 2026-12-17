from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.base import EstadoBahia, EstadoCita


class PersonaMin(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nombre: str


class ClienteMin(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nombre: str
    apellidos: str | None = None
    telefono: str | None = None
    whatsapp: str | None = None


class VehiculoMin(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    placa: str
    marca: str | None = None
    modelo: str | None = None
    anio: int | None = None
    color: str | None = None


class BahiaBase(BaseModel):
    nombre: str
    tipo: str | None = None
    sucursal_id: int | None = None


class BahiaCreate(BahiaBase):
    pass


class BahiaUpdate(BaseModel):
    nombre: str | None = None
    tipo: str | None = None
    estado: EstadoBahia | None = None
    vehiculo_actual_id: int | None = None


class BahiaOut(BahiaBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    estado: EstadoBahia
    vehiculo_actual_id: int | None = None
    vehiculo_actual: VehiculoMin | None = None


class CitaBase(BaseModel):
    cliente_id: int
    vehiculo_id: int | None = None
    bahia_id: int | None = None
    mecanico_asignado_id: int | None = None
    fecha_inicio: datetime
    fecha_fin: datetime | None = None
    tipo_servicio: str
    notas: str | None = None


class CitaCreate(CitaBase):
    pass


class CitaUpdate(BaseModel):
    vehiculo_id: int | None = None
    bahia_id: int | None = None
    mecanico_asignado_id: int | None = None
    fecha_inicio: datetime | None = None
    fecha_fin: datetime | None = None
    tipo_servicio: str | None = None
    estado: EstadoCita | None = None
    notas: str | None = None


class CitaOut(CitaBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    estado: EstadoCita
    cliente: ClienteMin | None = None
    vehiculo: VehiculoMin | None = None
    bahia: BahiaBase | None = None
    mecanico: PersonaMin | None = None
