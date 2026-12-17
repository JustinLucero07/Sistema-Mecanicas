"""Avisos dentro de la app (campana en web y móvil).

Cada aviso se guarda una vez por destinatario para que "leído" sea personal.
"""

from sqlalchemy.orm import Session

from app.models.base import RolUsuario
from app.models.operacion import Notificacion
from app.models.usuario import Usuario

ROLES_RECEPCION = (
    RolUsuario.ADMIN_TALLER,
    RolUsuario.ADMIN,
    RolUsuario.GERENTE,
    RolUsuario.RECEPCIONISTA,
)


def notificar(
    db: Session,
    org_id: int,
    tipo: str,
    titulo: str,
    mensaje: str | None = None,
    enlace: str | None = None,
    usuario_id: int | None = None,
    roles: tuple[RolUsuario, ...] | None = None,
) -> None:
    """Notifica a un usuario concreto o a todos los usuarios activos con esos roles."""
    destinatarios: set[int] = set()
    if usuario_id is not None:
        destinatarios.add(usuario_id)
    if roles:
        filas = (
            db.query(Usuario.id)
            .filter(Usuario.organizacion_id == org_id, Usuario.activo.is_(True), Usuario.rol.in_(roles))
            .all()
        )
        destinatarios.update(f[0] for f in filas)
    for uid in destinatarios:
        db.add(
            Notificacion(
                organizacion_id=org_id, usuario_id=uid, tipo=tipo, titulo=titulo, mensaje=mensaje, enlace=enlace
            )
        )
