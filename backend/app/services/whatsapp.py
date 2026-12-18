"""Envío automático por la API oficial de WhatsApp Business (Cloud API de Meta).

Es opcional. Sin WHATSAPP_TOKEN y WHATSAPP_PHONE_ID, el sistema solo arma el
enlace wa.me y el taller envía el mensaje con un toque desde su teléfono.

Meta solo deja que una empresa inicie la conversación con una plantilla
aprobada. Crea en el Administrador de WhatsApp una plantilla de categoría
"Utilidad", idioma español, con este cuerpo (una sola variable):

    Hola, le escribimos de su taller: {{1}}

y pon su nombre en WHATSAPP_PLANTILLA. El {{1}} recibe el mensaje completo.
"""

import json
import logging
import urllib.error
import urllib.request

from app.config import get_settings
from app.services.enlaces import telefono_whatsapp

log = logging.getLogger(__name__)


def configurado() -> bool:
    s = get_settings()
    return bool(s.whatsapp_token and s.whatsapp_phone_id)


def enviar(numero: str | None, mensaje: str) -> bool:
    """Envía el mensaje con la plantilla. Devuelve True si Meta lo aceptó."""
    s = get_settings()
    destino = telefono_whatsapp(numero)
    if not configurado() or not destino:
        return False
    # Las variables de plantilla no admiten saltos de línea ni más de 4 espacios seguidos.
    texto = " ".join(mensaje.split())[:1000]
    cuerpo = {
        "messaging_product": "whatsapp",
        "to": destino,
        "type": "template",
        "template": {
            "name": s.whatsapp_plantilla,
            "language": {"code": s.whatsapp_idioma},
            "components": [{"type": "body", "parameters": [{"type": "text", "text": texto}]}],
        },
    }
    peticion = urllib.request.Request(
        f"https://graph.facebook.com/{s.whatsapp_api_version}/{s.whatsapp_phone_id}/messages",
        data=json.dumps(cuerpo).encode(),
        headers={"Authorization": f"Bearer {s.whatsapp_token}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(peticion, timeout=10) as r:
            return 200 <= r.status < 300
    except urllib.error.HTTPError as exc:
        log.warning("WhatsApp rechazó el envío (%s): %s", exc.code, exc.read()[:300])
    except (urllib.error.URLError, TimeoutError):
        log.warning("No se pudo conectar con WhatsApp")
    return False
