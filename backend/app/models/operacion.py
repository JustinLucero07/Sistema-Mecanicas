from datetime import datetime

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.base import TenantMixin, TimestampMixin


class RegistroTiempo(Base, TenantMixin, TimestampMixin):
    """Tramo de trabajo cronometrado de un mecánico sobre una orden.

    `fin` vacío = el cronómetro está corriendo. Un mecánico solo puede tener
    un tramo abierto a la vez (se cierra el anterior al iniciar otro).
    """

    __tablename__ = "registros_tiempo"

    id: Mapped[int] = mapped_column(primary_key=True)
    orden_id: Mapped[int] = mapped_column(ForeignKey("ordenes_trabajo.id"), nullable=False, index=True)
    mecanico_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), nullable=False, index=True)
    inicio: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    fin: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    nota: Mapped[str | None] = mapped_column(String(255))

    orden = relationship("OrdenTrabajo", back_populates="registros_tiempo")
    mecanico = relationship("Usuario")


class Notificacion(Base, TenantMixin, TimestampMixin):
    """Aviso dentro de la app. `usuario_id` vacío = para todo el personal del taller."""

    __tablename__ = "notificaciones"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuarios.id"), nullable=True, index=True)
    tipo: Mapped[str] = mapped_column(String(40), nullable=False)  # asignacion, aprobacion, calificacion, stock...
    titulo: Mapped[str] = mapped_column(String(150), nullable=False)
    mensaje: Mapped[str | None] = mapped_column(Text)
    enlace: Mapped[str | None] = mapped_column(String(255))  # ruta interna, p. ej. /ordenes/12
    leida_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class PaqueteServicio(Base, TenantMixin, TimestampMixin):
    """Trabajo predefinido ("cambio de aceite completo") que se agrega a una orden de un toque.

    `items` es una lista de líneas: {tipo, descripcion, cantidad, precio_unitario, repuesto_id}.
    """

    __tablename__ = "paquetes_servicio"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(120), nullable=False)
    descripcion: Mapped[str | None] = mapped_column(String(255))
    items: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    activo: Mapped[bool] = mapped_column(Boolean, default=True, server_default="true", nullable=False)
