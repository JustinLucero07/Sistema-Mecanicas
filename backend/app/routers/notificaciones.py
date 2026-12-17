from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_staff
from app.database import get_db
from app.models.operacion import Notificacion
from app.models.usuario import Usuario

router = APIRouter(prefix="/api/notificaciones", tags=["notificaciones"], dependencies=[Depends(require_staff)])


class NotificacionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    tipo: str
    titulo: str
    mensaje: str | None = None
    enlace: str | None = None
    leida_en: datetime | None = None
    creado_en: datetime


class BandejaOut(BaseModel):
    sin_leer: int
    items: list[NotificacionOut]


def _mias(db: Session, usuario: Usuario):
    return db.query(Notificacion).filter(
        Notificacion.usuario_id == usuario.id, Notificacion.organizacion_id == usuario.organizacion_id
    )


@router.get("", response_model=BandejaOut)
def bandeja(usuario: Usuario = Depends(get_current_user), db: Session = Depends(get_db)) -> BandejaOut:
    items = _mias(db, usuario).order_by(Notificacion.creado_en.desc()).limit(40).all()
    sin_leer = _mias(db, usuario).filter(Notificacion.leida_en.is_(None)).count()
    return BandejaOut(sin_leer=sin_leer, items=items)


@router.post("/leer-todas", status_code=204)
def leer_todas(usuario: Usuario = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    _mias(db, usuario).filter(Notificacion.leida_en.is_(None)).update(
        {Notificacion.leida_en: datetime.now(timezone.utc)}, synchronize_session=False
    )
    db.commit()


@router.post("/{notificacion_id}/leer", status_code=204)
def leer(notificacion_id: int, usuario: Usuario = Depends(get_current_user), db: Session = Depends(get_db)) -> None:
    n = _mias(db, usuario).filter(Notificacion.id == notificacion_id).first()
    if n and not n.leida_en:
        n.leida_en = datetime.now(timezone.utc)
        db.commit()
