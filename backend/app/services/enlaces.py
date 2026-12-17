"""Enlaces públicos para el cliente y mensajes listos para WhatsApp."""

import re
import secrets
from urllib.parse import quote

from app.config import get_settings
from app.models.orden import OrdenTrabajo


def asegurar_token(orden: OrdenTrabajo) -> str:
    # 32 bytes aleatorios: adivinar un enlace es impracticable.
    if not orden.token_publico:
        orden.token_publico = secrets.token_urlsafe(32)
    return orden.token_publico


def url_seguimiento(orden: OrdenTrabajo) -> str:
    return f"{get_settings().web_url.rstrip('/')}/s/{asegurar_token(orden)}"


def telefono_whatsapp(numero: str | None) -> str | None:
    """Normaliza un celular ecuatoriano (09xxxxxxxx) al formato internacional 5939xxxxxxxx."""
    if not numero:
        return None
    digitos = re.sub(r"\D", "", numero)
    if digitos.startswith("0") and len(digitos) == 10:
        digitos = "593" + digitos[1:]
    elif len(digitos) == 9 and digitos.startswith("9"):
        digitos = "593" + digitos
    return digitos if len(digitos) >= 10 else None


def enlace_whatsapp(numero: str | None, texto: str) -> str:
    destino = telefono_whatsapp(numero)
    base = f"https://wa.me/{destino}" if destino else "https://wa.me/"
    return f"{base}?text={quote(texto)}"


def nombre_corto(orden: OrdenTrabajo) -> str:
    cliente = orden.cliente or (orden.vehiculo.cliente if orden.vehiculo else None)
    return (cliente.nombre.split(" ")[0] if cliente and cliente.nombre else "").strip()


def descripcion_vehiculo(orden: OrdenTrabajo) -> str:
    v = orden.vehiculo
    if not v:
        return "su vehículo"
    partes = " ".join(p for p in (v.marca, v.modelo) if p)
    return f"{partes} {v.placa}".strip()
