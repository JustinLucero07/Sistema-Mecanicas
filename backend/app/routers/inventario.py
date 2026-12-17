from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_tenant_id, get_current_user, require_inventario, require_staff
from app.database import get_db
from app.models.base import MotivoMovimientoInventario, TipoMovimientoInventario
from app.models.inventario import MovimientoInventario, Proveedor, Repuesto
from app.models.usuario import Usuario
from app.schemas.inventario import (
    MovimientoInventarioCreate,
    MovimientoInventarioOut,
    ProveedorCreate,
    ProveedorOut,
    RepuestoCreate,
    RepuestoOut,
    RepuestoUpdate,
)

router = APIRouter(prefix="/api/inventario", tags=["inventario"], dependencies=[Depends(require_staff)])


@router.get("/proveedores", response_model=list[ProveedorOut])
def listar_proveedores(
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[Proveedor]:
    return (
        db.query(Proveedor)
        .filter(Proveedor.organizacion_id == org_id)
        .order_by(Proveedor.nombre)
        .all()
    )


@router.post("/proveedores", response_model=ProveedorOut, status_code=201)
def crear_proveedor(
    payload: ProveedorCreate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Proveedor:
    proveedor = Proveedor(**payload.model_dump(), organizacion_id=org_id)
    db.add(proveedor)
    db.commit()
    db.refresh(proveedor)
    return proveedor


@router.get("/repuestos", response_model=list[RepuestoOut])
def listar_repuestos(
    bajo_stock: bool = False,
    q: str | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[Repuesto]:
    query = db.query(Repuesto).filter(Repuesto.organizacion_id == org_id)
    if bajo_stock:
        query = query.filter(Repuesto.stock_actual <= Repuesto.stock_minimo)
    if q:
        like = f"%{q}%"
        query = query.filter(
            or_(
                Repuesto.nombre.ilike(like),
                Repuesto.codigo.ilike(like),
                Repuesto.sku.ilike(like),
                Repuesto.barcode.ilike(like),
                Repuesto.categoria.ilike(like),
                Repuesto.marca.ilike(like),
            )
        )
    return query.order_by(Repuesto.nombre).all()


@router.post("/repuestos", response_model=RepuestoOut, status_code=201)
def crear_repuesto(
    payload: RepuestoCreate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Repuesto:
    repuesto = Repuesto(**payload.model_dump(), organizacion_id=org_id)
    db.add(repuesto)
    db.commit()
    db.refresh(repuesto)
    return repuesto


@router.patch("/repuestos/{repuesto_id}", response_model=RepuestoOut)
def actualizar_repuesto(
    repuesto_id: int,
    payload: RepuestoUpdate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Repuesto:
    repuesto = (
        db.query(Repuesto)
        .filter(Repuesto.id == repuesto_id, Repuesto.organizacion_id == org_id)
        .first()
    )
    if not repuesto:
        raise HTTPException(status_code=404, detail="Repuesto no encontrado")

    for campo, valor in payload.model_dump(exclude_unset=True).items():
        setattr(repuesto, campo, valor)

    db.commit()
    db.refresh(repuesto)
    return repuesto


@router.get("/movimientos", response_model=list[MovimientoInventarioOut])
def listar_movimientos(
    repuesto_id: int | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[MovimientoInventario]:
    query = db.query(MovimientoInventario).filter(MovimientoInventario.organizacion_id == org_id)
    if repuesto_id:
        query = query.filter(MovimientoInventario.repuesto_id == repuesto_id)
    return query.order_by(MovimientoInventario.fecha.desc()).limit(100).all()


@router.post("/movimientos", status_code=201)
def registrar_movimiento(
    payload: MovimientoInventarioCreate,
    org_id: int = Depends(get_current_tenant_id),
    current_user: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    repuesto = (
        db.query(Repuesto)
        .filter(Repuesto.id == payload.repuesto_id, Repuesto.organizacion_id == org_id)
        .first()
    )
    if not repuesto:
        raise HTTPException(status_code=404, detail="Repuesto no encontrado")

    stock_ant = repuesto.stock_actual
    if payload.tipo == TipoMovimientoInventario.SALIDA:
        repuesto.stock_actual -= payload.cantidad
    else:
        repuesto.stock_actual += payload.cantidad

    movimiento = MovimientoInventario(
        organizacion_id=org_id,
        repuesto_id=payload.repuesto_id,
        tipo=payload.tipo,
        motivo=payload.motivo,
        cantidad=payload.cantidad,
        stock_anterior=stock_ant,
        stock_nuevo=repuesto.stock_actual,
        orden_id=payload.orden_id,
        usuario_id=current_user.id,
        observacion=payload.observacion,
    )
    db.add(movimiento)
    db.commit()
    return {"ok": True, "stock_actual": repuesto.stock_actual}


@router.patch("/proveedores/{proveedor_id}", response_model=ProveedorOut, dependencies=[Depends(require_inventario)])
def actualizar_proveedor(
    proveedor_id: int,
    payload: ProveedorCreate,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Proveedor:
    proveedor = db.query(Proveedor).filter(Proveedor.id == proveedor_id, Proveedor.organizacion_id == org_id).first()
    if not proveedor:
        raise HTTPException(status_code=404, detail="Proveedor no encontrado")
    for campo, valor in payload.model_dump().items():
        setattr(proveedor, campo, valor)
    db.commit()
    db.refresh(proveedor)
    return proveedor


class PrediccionStock(BaseModel):
    repuesto_id: int
    nombre: str
    stock_actual: int
    stock_minimo: int
    consumo_diario: float
    dias_restantes: float | None = None
    sugerido_comprar: int
    proveedor_id: int | None = None
    proveedor_nombre: str | None = None
    costo_estimado: float


@router.get("/prediccion", response_model=list[PrediccionStock])
def prediccion_stock(
    dias_cobertura: int = 30,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[PrediccionStock]:
    """Cuántos días dura cada repuesto al ritmo de uso de los últimos 90 días y cuánto comprar."""
    desde = datetime.now(timezone.utc) - timedelta(days=90)
    consumos = dict(
        db.query(MovimientoInventario.repuesto_id, func.sum(MovimientoInventario.cantidad))
        .filter(
            MovimientoInventario.organizacion_id == org_id,
            MovimientoInventario.motivo == MotivoMovimientoInventario.USO_EN_ORDEN,
            MovimientoInventario.fecha >= desde,
        )
        .group_by(MovimientoInventario.repuesto_id)
        .all()
    )
    salida = []
    for r in db.query(Repuesto).filter(Repuesto.organizacion_id == org_id).all():
        diario = float(consumos.get(r.id, 0) or 0) / 90
        dias = (r.stock_actual / diario) if diario > 0 else None
        objetivo = max(r.stock_minimo, int(diario * dias_cobertura + 0.999))
        sugerido = max(0, objetivo - r.stock_actual)
        if diario == 0 and r.stock_actual > r.stock_minimo:
            continue
        salida.append(PrediccionStock(
            repuesto_id=r.id, nombre=r.nombre, stock_actual=r.stock_actual, stock_minimo=r.stock_minimo,
            consumo_diario=round(diario, 3), dias_restantes=round(dias, 1) if dias is not None else None,
            sugerido_comprar=sugerido, proveedor_id=r.proveedor_id,
            proveedor_nombre=r.proveedor.nombre if r.proveedor else None,
            costo_estimado=round(sugerido * float(r.costo_compra or 0), 2),
        ))
    return sorted(salida, key=lambda p: (p.dias_restantes is None, p.dias_restantes or 0))
