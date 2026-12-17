"""Asistente con IA para el mecánico: causas probables, preguntas y presupuesto sugerido.

Usa la API de Claude solo si el servidor tiene ANTHROPIC_API_KEY. Al modelo se
le envían los síntomas y datos técnicos del vehículo e historial de trabajos,
nunca nombres, cédulas ni teléfonos del cliente.
"""

import logging

import anthropic
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import get_current_tenant_id, require_staff
from app.database import get_db
from app.models.inventario import Repuesto
from app.models.orden import OrdenTrabajo
from app.models.vehiculo import Vehiculo

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/asistente", tags=["asistente"], dependencies=[Depends(require_staff)])


class ConsultaDiagnostico(BaseModel):
    sintomas: str = Field(min_length=5, max_length=2000)
    orden_id: int | None = None
    vehiculo_id: int | None = None


class CausaProbable(BaseModel):
    causa: str
    probabilidad: str = Field(description="alta, media o baja")
    como_verificar: str


class ItemSugerido(BaseModel):
    tipo: str = Field(description="mano_obra o repuesto")
    descripcion: str
    cantidad: float
    precio_estimado: float = Field(description="En dólares; 0 si no se puede estimar")
    repuesto_id: int | None = Field(default=None, description="ID del inventario si coincide con uno listado")


class Diagnostico(BaseModel):
    resumen: str
    causas: list[CausaProbable]
    preguntas_al_cliente: list[str]
    presupuesto_sugerido: list[ItemSugerido]
    explicacion_para_cliente: str = Field(description="Explicación breve y sin tecnicismos para enviar al cliente")
    advertencias: list[str] = Field(description="Riesgos de seguridad si los hay; lista vacía si no")


INSTRUCCIONES = """Eres un jefe de taller mecánico con 25 años de experiencia en Ecuador. \
Ayudas a un mecánico a diagnosticar un vehículo a partir de los síntomas.

- Ordena las causas de la más a la menos probable, considerando marca, modelo, año, kilometraje e historial.
- Para cada causa, di cómo verificarla en el taller con herramientas comunes.
- Las preguntas al cliente deben ayudar a descartar causas.
- El presupuesto sugerido cubre la causa más probable. Usa repuestos del inventario cuando coincidan (con su id y precio); \
si no, estima precios del mercado ecuatoriano en dólares. Mano de obra a tarifas de taller medio.
- La explicación para el cliente: 2 a 4 frases, cordial, sin jerga.
- Si hay riesgo de seguridad (frenos, dirección, fugas de combustible), adviértelo.
- Escribe todo en español de Ecuador."""


def _contexto(db: Session, org_id: int, payload: ConsultaDiagnostico) -> str:
    vehiculo = None
    orden = None
    if payload.orden_id:
        orden = db.query(OrdenTrabajo).filter(OrdenTrabajo.id == payload.orden_id, OrdenTrabajo.organizacion_id == org_id).first()
        vehiculo = orden.vehiculo if orden else None
    if not vehiculo and payload.vehiculo_id:
        vehiculo = db.query(Vehiculo).filter(Vehiculo.id == payload.vehiculo_id, Vehiculo.organizacion_id == org_id).first()

    partes = []
    if vehiculo:
        partes.append(
            "Vehículo: " + ", ".join(
                f"{k}: {v}" for k, v in {
                    "marca": vehiculo.marca, "modelo": vehiculo.modelo, "año": vehiculo.anio,
                    "combustible": vehiculo.combustible, "cilindraje": vehiculo.cilindraje,
                    "transmisión": vehiculo.transmision, "kilometraje": vehiculo.kilometraje_actual,
                }.items() if v
            )
        )
        historial = [o for o in vehiculo.ordenes if not orden or o.id != orden.id][:6]
        if historial:
            partes.append("Historial de trabajos en este taller:")
            for o in historial:
                trabajos = "; ".join(d.descripcion for d in o.detalles)[:300]
                partes.append(f"- {o.fecha_ingreso:%Y-%m} a {o.kilometraje_ingreso or '?'} km: {o.motivo_ingreso or ''} → {trabajos}")
    if orden and orden.diagnostico:
        partes.append(f"Notas del mecánico hasta ahora: {orden.diagnostico}")

    repuestos = (
        db.query(Repuesto)
        .filter(Repuesto.organizacion_id == org_id, Repuesto.stock_actual > 0)
        .order_by(Repuesto.nombre)
        .limit(150)
        .all()
    )
    if repuestos:
        partes.append("Inventario disponible (id | nombre | precio de venta):")
        partes.extend(f"{r.id} | {r.nombre} | {float(r.precio_venta):.2f}" for r in repuestos)
    return "\n".join(partes)


@router.get("/estado")
def estado() -> dict:
    return {"disponible": bool(get_settings().anthropic_api_key)}


@router.post("/diagnostico", response_model=Diagnostico)
def diagnosticar(
    payload: ConsultaDiagnostico,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Diagnostico:
    settings = get_settings()
    if not settings.anthropic_api_key:
        raise HTTPException(status_code=503, detail="El asistente con IA no está activado en este servidor.")

    contexto = _contexto(db, org_id, payload)
    client = anthropic.Anthropic(api_key=settings.anthropic_api_key, timeout=120.0)
    try:
        respuesta = client.beta.messages.parse(
            model=settings.asistente_modelo,
            max_tokens=16000,
            system=INSTRUCCIONES,
            output_config={"effort": "medium"},
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            messages=[{"role": "user", "content": f"{contexto}\n\nSíntomas reportados:\n{payload.sintomas}"}],
            output_format=Diagnostico,
        )
    except anthropic.RateLimitError:
        raise HTTPException(status_code=429, detail="El asistente está muy ocupado. Intenta en un minuto.")
    except anthropic.APIConnectionError:
        raise HTTPException(status_code=503, detail="No se pudo conectar con el asistente. Revisa la conexión del servidor.")
    except anthropic.APIStatusError as exc:
        log.error("Asistente: error de la API (%s) %s", exc.status_code, getattr(exc, "request_id", ""))
        raise HTTPException(status_code=502, detail="El asistente no pudo responder. Intenta de nuevo.")

    if respuesta.stop_reason == "refusal" or respuesta.parsed_output is None:
        raise HTTPException(status_code=422, detail="El asistente no pudo generar un diagnóstico para esta consulta.")
    return respuesta.parsed_output
