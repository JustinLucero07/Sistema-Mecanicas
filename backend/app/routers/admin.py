"""Panel del dueño del SaaS: alta, plan y suspensión de talleres. Solo superadmin."""

import re
import unicodedata
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.security import hash_password, validar_contrasena
from app.database import get_db
from app.models.base import RolUsuario
from app.models.orden import OrdenTrabajo
from app.models.tenant import Organizacion, Sucursal
from app.models.usuario import Usuario

PLANES = ("FREE", "BASIC", "PRO", "ENTERPRISE")


def require_superadmin(usuario: Usuario = Depends(get_current_user)) -> Usuario:
    if usuario.rol != RolUsuario.SUPERADMIN:
        raise HTTPException(status_code=403, detail="Solo el administrador de la plataforma")
    return usuario


router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_superadmin)])


def _slug(texto: str) -> str:
    sin_tildes = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", sin_tildes.lower()).strip("-") or "taller"


class TallerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nombre: str
    slug: str
    ruc_identificacion: str | None = None
    telefono: str | None = None
    plan: str
    activo: bool
    creado_en: datetime | None = None
    usuarios: int = 0
    ordenes_30_dias: int = 0
    ultima_actividad: datetime | None = None


class TallerCreate(BaseModel):
    nombre: str
    ruc: str | None = None
    telefono: str | None = None
    direccion: str | None = None
    plan: str = "BASIC"
    admin_nombre: str
    admin_email: EmailStr
    admin_password: str

    @field_validator("admin_password")
    @classmethod
    def _politica(cls, v: str) -> str:
        return validar_contrasena(v)

    @field_validator("plan")
    @classmethod
    def _plan(cls, v: str) -> str:
        if v not in PLANES:
            raise ValueError(f"Plan no válido: {', '.join(PLANES)}")
        return v


class TallerUpdate(BaseModel):
    plan: str | None = None
    activo: bool | None = None
    nombre: str | None = None


def _out(db: Session, org: Organizacion) -> TallerOut:
    hace30 = datetime.now(timezone.utc) - timedelta(days=30)
    salida = TallerOut.model_validate(org)
    salida.usuarios = db.query(func.count(Usuario.id)).filter(Usuario.organizacion_id == org.id).scalar()
    salida.ordenes_30_dias = (
        db.query(func.count(OrdenTrabajo.id))
        .filter(OrdenTrabajo.organizacion_id == org.id, OrdenTrabajo.fecha_ingreso >= hace30)
        .scalar()
    )
    salida.ultima_actividad = (
        db.query(func.max(OrdenTrabajo.actualizado_en)).filter(OrdenTrabajo.organizacion_id == org.id).scalar()
    )
    return salida


@router.get("/talleres", response_model=list[TallerOut])
def listar_talleres(db: Session = Depends(get_db)) -> list[TallerOut]:
    return [_out(db, o) for o in db.query(Organizacion).order_by(Organizacion.nombre).all()]


@router.post("/talleres", response_model=TallerOut, status_code=201)
def crear_taller(payload: TallerCreate, db: Session = Depends(get_db)) -> TallerOut:
    email = payload.admin_email.strip().lower()
    if db.query(Usuario).filter(func.lower(Usuario.email) == email).first():
        raise HTTPException(status_code=400, detail="Ya existe un usuario con ese correo")
    base = _slug(payload.nombre)
    identificador, n = base, 2
    while db.query(Organizacion).filter(Organizacion.slug == identificador).first():
        identificador, n = f"{base}-{n}", n + 1
    org = Organizacion(
        nombre=payload.nombre, slug=identificador, ruc_identificacion=payload.ruc,
        telefono=payload.telefono, direccion=payload.direccion, plan=payload.plan,
    )
    db.add(org)
    db.flush()
    sucursal = Sucursal(organizacion_id=org.id, nombre="Matriz", direccion=payload.direccion, es_matriz=True)
    db.add(sucursal)
    db.flush()
    db.add(Usuario(
        organizacion_id=org.id, sucursal_id=sucursal.id, nombre=payload.admin_nombre, email=email,
        rol=RolUsuario.ADMIN_TALLER, password_hash=hash_password(payload.admin_password),
    ))
    db.commit()
    db.refresh(org)
    return _out(db, org)


@router.patch("/talleres/{org_id}", response_model=TallerOut)
def actualizar_taller(org_id: int, payload: TallerUpdate, db: Session = Depends(get_db)) -> TallerOut:
    org = db.get(Organizacion, org_id)
    if not org:
        raise HTTPException(status_code=404, detail="Taller no encontrado")
    datos = payload.model_dump(exclude_unset=True)
    if "plan" in datos and datos["plan"] not in PLANES:
        raise HTTPException(status_code=400, detail="Plan no válido")
    for campo, valor in datos.items():
        setattr(org, campo, valor)
    db.commit()
    db.refresh(org)
    return _out(db, org)
