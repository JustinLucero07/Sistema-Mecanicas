"""Lo que trae al cliente de vuelta: trabajos pendientes, clientes inactivos,
salud del vehículo y paquetes de servicio."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import get_current_tenant_id, require_admin, require_staff
from app.database import get_db
from app.models.cliente import Cliente
from app.models.operacion import PaqueteServicio
from app.models.orden import DetalleOrden, OrdenTrabajo
from app.models.vehiculo import Vehiculo
from app.routers.taller import km_estimado
from app.services import whatsapp
from app.services.enlaces import enlace_whatsapp
from app.services.salud import salud_vehiculo, trabajos_pendientes

router = APIRouter(prefix="/api/taller", tags=["crecimiento"], dependencies=[Depends(require_staff)])


# ------------------------------------------------------- Trabajos pendientes
class PendienteVehiculoOut(BaseModel):
    vehiculo_id: int
    placa: str
    vehiculo: str
    cliente_nombre: str
    telefono: str | None
    acepta_comunicaciones: bool
    items: list[dict]
    total: float
    desde: datetime | None
    mensaje: str
    whatsapp_url: str


@router.get("/trabajos-pendientes", response_model=list[PendienteVehiculoOut])
def listar_pendientes(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[PendienteVehiculoOut]:
    """Lo que el cliente no aprobó, agrupado por vehículo, con el mensaje para recordárselo."""
    grupos: dict[int, list[DetalleOrden]] = {}
    for d in trabajos_pendientes(db, org_id):
        grupos.setdefault(d.orden.vehiculo_id, []).append(d)
    salida = []
    for vid, items in grupos.items():
        v = items[0].orden.vehiculo
        cliente = v.cliente
        if not cliente or cliente.anonimizado_en:
            continue
        nombre_v = " ".join(x for x in (v.marca, v.modelo) if x) or "vehículo"
        lista = ", ".join(d.descripcion.lower() for d in items[:3])
        mensaje = (
            f"Hola {cliente.nombre.split(' ')[0]}, le escribimos del taller. En su última visita con su {nombre_v} {v.placa} "
            f"quedó pendiente: {lista}. ¿Le gustaría que lo agendemos? Así evita que el daño crezca."
        )
        telefono = cliente.whatsapp or cliente.telefono
        salida.append(
            PendienteVehiculoOut(
                vehiculo_id=vid, placa=v.placa, vehiculo=nombre_v, cliente_nombre=cliente.nombre_completo,
                telefono=telefono, acepta_comunicaciones=bool(cliente.acepta_comunicaciones),
                items=[{"id": d.id, "descripcion": d.descripcion, "subtotal": float(d.subtotal), "tipo": d.tipo.value} for d in items],
                total=round(sum(float(d.subtotal) for d in items), 2),
                desde=max((d.orden.fecha_entrega_real or d.orden.fecha_ingreso) for d in items),
                mensaje=mensaje, whatsapp_url=enlace_whatsapp(telefono, mensaje),
            )
        )
    return sorted(salida, key=lambda p: p.total, reverse=True)


@router.post("/trabajos-pendientes/{detalle_id}/resolver", status_code=204)
def resolver_pendiente(detalle_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> None:
    d = db.query(DetalleOrden).join(OrdenTrabajo).filter(DetalleOrden.id == detalle_id, OrdenTrabajo.organizacion_id == org_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Trabajo no encontrado")
    d.rechazo_resuelto_en = datetime.now(timezone.utc)
    db.commit()


@router.post("/trabajos-pendientes/vehiculo/{vehiculo_id}/enviar")
def enviar_pendientes(vehiculo_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> dict:
    p = next((x for x in listar_pendientes(org_id, db) if x.vehiculo_id == vehiculo_id), None)
    if not p:
        raise HTTPException(status_code=404, detail="Sin trabajos pendientes")
    enviado = p.acepta_comunicaciones and whatsapp.enviar(p.telefono, p.mensaje)
    return {"enviado": enviado, "whatsapp_url": p.whatsapp_url}


# ------------------------------------------------------- Clientes inactivos
class InactivoOut(BaseModel):
    cliente_id: int
    nombre: str
    telefono: str | None
    acepta_comunicaciones: bool
    ultima_visita: datetime
    meses: int
    visitas: int
    gastado: float
    placa: str | None
    mensaje: str
    whatsapp_url: str


@router.get("/clientes-inactivos", response_model=list[InactivoOut])
def clientes_inactivos(meses: int = 6, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[InactivoOut]:
    """Clientes que no vuelven hace [meses]: los más valiosos primero."""
    limite = datetime.now(timezone.utc) - timedelta(days=30 * meses)
    filas = (
        db.query(
            OrdenTrabajo.cliente_id,
            func.max(OrdenTrabajo.fecha_ingreso),
            func.count(OrdenTrabajo.id),
            func.coalesce(func.sum(OrdenTrabajo.total), 0),
        )
        .filter(OrdenTrabajo.organizacion_id == org_id, OrdenTrabajo.cliente_id.isnot(None))
        .group_by(OrdenTrabajo.cliente_id)
        .having(func.max(OrdenTrabajo.fecha_ingreso) < limite)
        .all()
    )
    ahora = datetime.now(timezone.utc)
    salida = []
    for cliente_id, ultima, visitas, gastado in filas:
        c = db.get(Cliente, cliente_id)
        if not c or c.anonimizado_en:
            continue
        v = c.vehiculos[0] if c.vehiculos else None
        nombre_v = (" ".join(x for x in (v.marca, v.modelo) if x) if v else "") or "vehículo"
        mensaje = (
            f"Hola {c.nombre.split(' ')[0]}, ¡lo extrañamos en el taller! Hace tiempo no vemos su {nombre_v}"
            f"{' ' + v.placa if v else ''}. Si quiere, le hacemos una revisión general: escríbanos y le damos turno."
        )
        tel = c.whatsapp or c.telefono
        salida.append(
            InactivoOut(
                cliente_id=c.id, nombre=c.nombre_completo, telefono=tel, acepta_comunicaciones=bool(c.acepta_comunicaciones),
                ultima_visita=ultima, meses=max(1, (ahora - ultima).days // 30), visitas=visitas, gastado=float(gastado),
                placa=v.placa if v else None, mensaje=mensaje, whatsapp_url=enlace_whatsapp(tel, mensaje),
            )
        )
    return sorted(salida, key=lambda x: x.gastado, reverse=True)


# ------------------------------------------------------- Salud del vehículo
@router.get("/salud/{vehiculo_id}")
def salud(vehiculo_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> dict:
    v = db.query(Vehiculo).filter(Vehiculo.id == vehiculo_id, Vehiculo.organizacion_id == org_id).first()
    if not v:
        raise HTTPException(status_code=404, detail="Vehículo no encontrado")
    s = salud_vehiculo(db, v, km_estimado(v)[0])
    pend = trabajos_pendientes(db, org_id, vehiculo_id)
    return {
        "puntaje": s.puntaje,
        "nivel": s.nivel,
        "factores": s.factores,
        "pendientes": [
            {"id": d.id, "descripcion": d.descripcion, "tipo": d.tipo.value, "cantidad": float(d.cantidad),
             "precio_unitario": float(d.precio_unitario), "subtotal": float(d.subtotal), "repuesto_id": d.repuesto_id,
             "orden": d.orden.numero_orden}
            for d in pend
        ],
    }


# ------------------------------------------------------- Paquetes de servicio
class ItemPaquete(BaseModel):
    tipo: str = Field(pattern="^(mano_obra|repuesto|servicio_externo)$")
    descripcion: str = Field(min_length=1, max_length=255)
    cantidad: float = Field(gt=0, default=1)
    precio_unitario: float = Field(ge=0)
    repuesto_id: int | None = None


class PaqueteIn(BaseModel):
    nombre: str = Field(min_length=2, max_length=120)
    descripcion: str | None = None
    items: list[ItemPaquete] = Field(min_length=1)
    activo: bool = True


class PaqueteOut(PaqueteIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
    total: float = 0


def _out(p: PaqueteServicio) -> PaqueteOut:
    o = PaqueteOut.model_validate(p)
    o.total = round(sum(i.cantidad * i.precio_unitario for i in o.items), 2)
    return o


@router.get("/paquetes", response_model=list[PaqueteOut])
def listar_paquetes(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> list[PaqueteOut]:
    return [_out(p) for p in db.query(PaqueteServicio).filter(PaqueteServicio.organizacion_id == org_id).order_by(PaqueteServicio.nombre).all()]


@router.post("/paquetes", response_model=PaqueteOut, status_code=201, dependencies=[Depends(require_admin)])
def crear_paquete(payload: PaqueteIn, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> PaqueteOut:
    p = PaqueteServicio(organizacion_id=org_id, **payload.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    return _out(p)


def _paquete(db: Session, paquete_id: int, org_id: int) -> PaqueteServicio:
    p = db.query(PaqueteServicio).filter(PaqueteServicio.id == paquete_id, PaqueteServicio.organizacion_id == org_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Paquete no encontrado")
    return p


@router.patch("/paquetes/{paquete_id}", response_model=PaqueteOut, dependencies=[Depends(require_admin)])
def editar_paquete(paquete_id: int, payload: PaqueteIn, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> PaqueteOut:
    p = _paquete(db, paquete_id, org_id)
    for k, v in payload.model_dump().items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return _out(p)


@router.delete("/paquetes/{paquete_id}", status_code=204, dependencies=[Depends(require_admin)])
def borrar_paquete(paquete_id: int, org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> None:
    db.delete(_paquete(db, paquete_id, org_id))
    db.commit()
