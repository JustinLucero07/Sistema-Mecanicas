from datetime import date, datetime, timedelta, timezone

from dateutil.relativedelta import relativedelta
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import get_current_tenant_id, require_finanzas
from app.database import get_db
from app.models.base import CategoriaEgreso, EstadoComision, EstadoCuenta, EstadoOrden, RolUsuario, TipoDetalleOrden
from app.models.operacion import RegistroTiempo
from app.models.cliente import Cliente
from app.models.financiero import CuentaPorCobrar, CuentaPorPagar, Egreso, Ingreso
from app.models.inventario import Repuesto
from app.models.orden import Comision, OrdenTrabajo
from app.models.usuario import Usuario
from app.schemas.reportes import (
    DashboardFinanciero,
    EgresoPorCategoria,
    IngresoPorMetodoPago,
    PuntoTendencia,
    ReporteCliente,
    ReporteMecanico,
    RepuestoBajoStock,
    ResumenMensual,
)

router = APIRouter(prefix="/api/reportes", tags=["reportes"], dependencies=[Depends(require_finanzas)])


def _rango_mes(anio: int, mes: int) -> tuple[date, date]:
    inicio = date(anio, mes, 1)
    fin = inicio + relativedelta(months=1)
    return inicio, fin


def _totales_mes(db: Session, org_id: int, anio: int, mes: int) -> tuple[float, float]:
    inicio, fin = _rango_mes(anio, mes)
    total_ingresos = (
        db.query(func.coalesce(func.sum(Ingreso.monto), 0))
        .filter(
            Ingreso.organizacion_id == org_id,
            Ingreso.fecha >= inicio,
            Ingreso.fecha < fin,
        )
        .scalar()
    )
    total_egresos = (
        db.query(func.coalesce(func.sum(Egreso.monto), 0))
        .filter(
            Egreso.organizacion_id == org_id,
            Egreso.fecha >= inicio,
            Egreso.fecha < fin,
        )
        .scalar()
    )
    return float(total_ingresos), float(total_egresos)


def _variacion_pct(actual: float, anterior: float) -> float | None:
    if anterior == 0:
        return None
    return round((actual - anterior) / abs(anterior) * 100, 2)


@router.get("/resumen-mensual", response_model=ResumenMensual)
def resumen_mensual(
    anio: int | None = None,
    mes: int | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> ResumenMensual:
    hoy = date.today()
    anio = anio or hoy.year
    mes = mes or hoy.month

    ingresos, egresos = _totales_mes(db, org_id, anio, mes)
    fecha_anterior = date(anio, mes, 1) - relativedelta(months=1)
    ingresos_ant, egresos_ant = _totales_mes(db, org_id, fecha_anterior.year, fecha_anterior.month)

    balance = ingresos - egresos
    balance_ant = ingresos_ant - egresos_ant

    return ResumenMensual(
        anio=anio,
        mes=mes,
        ingresos_total=ingresos,
        egresos_total=egresos,
        balance_neto=balance,
        variacion_ingresos_pct=_variacion_pct(ingresos, ingresos_ant),
        variacion_egresos_pct=_variacion_pct(egresos, egresos_ant),
        variacion_balance_pct=_variacion_pct(balance, balance_ant),
    )


@router.get("/tendencia-mensual", response_model=list[PuntoTendencia])
def tendencia_mensual(
    meses: int = 12,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[PuntoTendencia]:
    hoy = date.today()
    puntos = []
    for i in range(meses - 1, -1, -1):
        fecha = date(hoy.year, hoy.month, 1) - relativedelta(months=i)
        ingresos, egresos = _totales_mes(db, org_id, fecha.year, fecha.month)
        puntos.append(
            PuntoTendencia(
                anio=fecha.year,
                mes=fecha.month,
                ingresos_total=ingresos,
                egresos_total=egresos,
                balance_neto=ingresos - egresos,
            )
        )
    return puntos


@router.get("/egresos-por-categoria", response_model=list[EgresoPorCategoria])
def egresos_por_categoria(
    anio: int | None = None,
    mes: int | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[EgresoPorCategoria]:
    hoy = date.today()
    anio, mes = anio or hoy.year, mes or hoy.month
    inicio, fin = _rango_mes(anio, mes)

    filas = (
        db.query(Egreso.categoria, func.sum(Egreso.monto))
        .filter(
            Egreso.organizacion_id == org_id,
            Egreso.fecha >= inicio,
            Egreso.fecha < fin,
        )
        .group_by(Egreso.categoria)
        .all()
    )
    total = sum(float(monto) for _, monto in filas) or 1
    return [
        EgresoPorCategoria(
            categoria=categoria.value if isinstance(categoria, CategoriaEgreso) else categoria,
            total=float(monto),
            porcentaje=round(float(monto) / total * 100, 2),
        )
        for categoria, monto in filas
    ]


@router.get("/ingresos-por-metodo-pago", response_model=list[IngresoPorMetodoPago])
def ingresos_por_metodo_pago(
    anio: int | None = None,
    mes: int | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[IngresoPorMetodoPago]:
    hoy = date.today()
    anio, mes = anio or hoy.year, mes or hoy.month
    inicio, fin = _rango_mes(anio, mes)

    filas = (
        db.query(Ingreso.metodo_pago, func.sum(Ingreso.monto))
        .filter(
            Ingreso.organizacion_id == org_id,
            Ingreso.fecha >= inicio,
            Ingreso.fecha < fin,
        )
        .group_by(Ingreso.metodo_pago)
        .all()
    )
    total = sum(float(monto) for _, monto in filas) or 1
    return [
        IngresoPorMetodoPago(
            metodo_pago=metodo.value if hasattr(metodo, "value") else metodo,
            total=float(monto),
            porcentaje=round(float(monto) / total * 100, 2),
        )
        for metodo, monto in filas
    ]


@router.get("/por-mecanico", response_model=list[ReporteMecanico])
def reporte_por_mecanico(
    anio: int | None = None,
    mes: int | None = None,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[ReporteMecanico]:
    hoy = date.today()
    anio, mes = anio or hoy.year, mes or hoy.month
    inicio, fin = _rango_mes(anio, mes)

    mecanicos = (
        db.query(Usuario)
        .filter(Usuario.organizacion_id == org_id, Usuario.rol == RolUsuario.MECANICO)
        .all()
    )
    resultado = []
    for mecanico in mecanicos:
        ordenes = (
            db.query(OrdenTrabajo)
            .filter(
                OrdenTrabajo.organizacion_id == org_id,
                OrdenTrabajo.mecanico_id == mecanico.id,
                OrdenTrabajo.estado.in_([EstadoOrden.ENTREGADO, EstadoOrden.CONTROL_CALIDAD]),
                OrdenTrabajo.fecha_ingreso >= inicio,
                OrdenTrabajo.fecha_ingreso < fin,
            )
            .all()
        )
        ingresos_generados = sum(float(o.total) for o in ordenes)

        comisiones_pendientes = (
            db.query(func.coalesce(func.sum(Comision.monto), 0))
            .filter(Comision.mecanico_id == mecanico.id, Comision.estado == EstadoComision.PENDIENTE)
            .scalar()
        )
        comisiones_pagadas = (
            db.query(func.coalesce(func.sum(Comision.monto), 0))
            .filter(Comision.mecanico_id == mecanico.id, Comision.estado == EstadoComision.PAGADO)
            .scalar()
        )

        resultado.append(
            ReporteMecanico(
                mecanico_id=mecanico.id,
                nombre=mecanico.nombre,
                ordenes_completadas=len(ordenes),
                ingresos_generados=ingresos_generados,
                comisiones_pendientes=float(comisiones_pendientes),
                comisiones_pagadas=float(comisiones_pagadas),
            )
        )
    return sorted(resultado, key=lambda r: r.ingresos_generados, reverse=True)


@router.get("/por-cliente", response_model=list[ReporteCliente])
def reporte_por_cliente(
    limite: int = 20,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[ReporteCliente]:
    clientes = db.query(Cliente).filter(Cliente.organizacion_id == org_id).all()
    resultado = []
    for cliente in clientes:
        ordenes = (
            db.query(OrdenTrabajo)
            .filter(OrdenTrabajo.cliente_id == cliente.id, OrdenTrabajo.organizacion_id == org_id)
            .all()
        )
        if not ordenes:
            continue
        total_gastado = sum(float(o.total) for o in ordenes)
        ultima = max(o.fecha_ingreso for o in ordenes)
        resultado.append(
            ReporteCliente(
                cliente_id=cliente.id,
                nombre=cliente.nombre_completo,
                total_gastado=total_gastado,
                numero_visitas=len(ordenes),
                ultima_visita=ultima.isoformat(),
            )
        )
    return sorted(resultado, key=lambda r: r.total_gastado, reverse=True)[:limite]


@router.get("/dashboard", response_model=DashboardFinanciero)
def dashboard(
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> DashboardFinanciero:
    resumen = resumen_mensual(org_id=org_id, db=db)
    tendencia = tendencia_mensual(org_id=org_id, db=db)
    por_categoria = egresos_por_categoria(org_id=org_id, db=db)

    total_por_cobrar = float(
        db.query(func.coalesce(func.sum(CuentaPorCobrar.monto_total - CuentaPorCobrar.monto_pagado), 0))
        .filter(CuentaPorCobrar.organizacion_id == org_id, CuentaPorCobrar.estado != EstadoCuenta.PAGADO)
        .scalar()
    )
    total_por_pagar = float(
        db.query(func.coalesce(func.sum(CuentaPorPagar.monto_total - CuentaPorPagar.monto_pagado), 0))
        .filter(CuentaPorPagar.organizacion_id == org_id, CuentaPorPagar.estado != EstadoCuenta.PAGADO)
        .scalar()
    )

    repuestos_bajos = (
        db.query(Repuesto)
        .filter(Repuesto.organizacion_id == org_id, Repuesto.stock_actual <= Repuesto.stock_minimo)
        .all()
    )

    return DashboardFinanciero(
        resumen_mes_actual=resumen,
        tendencia_12_meses=tendencia,
        egresos_por_categoria=por_categoria,
        cuentas_por_cobrar_total=total_por_cobrar,
        cuentas_por_pagar_total=total_por_pagar,
        repuestos_bajo_stock=[
            RepuestoBajoStock(
                repuesto_id=r.id, nombre=r.nombre, stock_actual=r.stock_actual, stock_minimo=r.stock_minimo
            )
            for r in repuestos_bajos
        ],
    )


# ------------------------------------------------ Rentabilidad y productividad
class RentabilidadOrden(BaseModel):
    orden_id: int
    numero_orden: str | None
    placa: str | None
    fecha: datetime
    mano_obra: float
    repuestos_venta: float
    repuestos_costo: float
    servicios_externos: float
    total: float
    margen: float
    margen_pct: float | None
    horas: float


class RentabilidadResumen(BaseModel):
    ordenes: list[RentabilidadOrden]
    total_vendido: float
    total_margen: float
    margen_pct: float | None
    ticket_promedio: float
    horas_totales: float
    valor_por_hora: float | None


@router.get("/rentabilidad", response_model=RentabilidadResumen)
def rentabilidad(
    dias: int = 30,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> RentabilidadResumen:
    """Margen real de cada orden entregada: lo cobrado menos el costo de los repuestos."""
    desde = datetime.now(timezone.utc) - timedelta(days=dias)
    ordenes = (
        db.query(OrdenTrabajo)
        .filter(
            OrdenTrabajo.organizacion_id == org_id,
            OrdenTrabajo.estado == EstadoOrden.ENTREGADO,
            OrdenTrabajo.fecha_entrega_real >= desde,
        )
        .order_by(OrdenTrabajo.fecha_entrega_real.desc())
        .all()
    )
    filas = []
    for o in ordenes:
        validos = [d for d in o.detalles if d.aprobado is not False]
        mo = sum(float(d.subtotal) for d in validos if d.tipo == TipoDetalleOrden.MANO_OBRA)
        rv = sum(float(d.subtotal) for d in validos if d.tipo == TipoDetalleOrden.REPUESTO)
        rc = sum(float(d.costo_unitario or 0) * float(d.cantidad) for d in validos if d.tipo != TipoDetalleOrden.MANO_OBRA)
        se = sum(float(d.subtotal) for d in validos if d.tipo == TipoDetalleOrden.SERVICIO_EXTERNO)
        total = float(o.total or 0)
        margen = round(total - float(o.impuestos or 0) - rc, 2)
        filas.append(RentabilidadOrden(
            orden_id=o.id, numero_orden=o.numero_orden, placa=o.vehiculo.placa if o.vehiculo else None,
            fecha=o.fecha_entrega_real or o.fecha_ingreso, mano_obra=mo, repuestos_venta=rv, repuestos_costo=round(rc, 2),
            servicios_externos=se, total=total, margen=margen,
            margen_pct=round(margen / (total - float(o.impuestos or 0)) * 100, 1) if total - float(o.impuestos or 0) > 0 else None,
            horas=round(o.segundos_trabajados / 3600, 2),
        ))
    vendido = sum(f.total for f in filas)
    margen = sum(f.margen for f in filas)
    horas = sum(f.horas for f in filas)
    return RentabilidadResumen(
        ordenes=filas, total_vendido=round(vendido, 2), total_margen=round(margen, 2),
        margen_pct=round(margen / vendido * 100, 1) if vendido else None,
        ticket_promedio=round(vendido / len(filas), 2) if filas else 0,
        horas_totales=round(horas, 1), valor_por_hora=round(margen / horas, 2) if horas else None,
    )


class ProductividadMecanico(BaseModel):
    mecanico_id: int
    nombre: str
    horas: float
    ordenes_trabajadas: int
    ordenes_entregadas: int
    calificacion_promedio: float | None
    en_curso: str | None = None


@router.get("/productividad", response_model=list[ProductividadMecanico])
def productividad(
    dias: int = 30,
    org_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> list[ProductividadMecanico]:
    ahora = datetime.now(timezone.utc)
    desde = ahora - timedelta(days=dias)
    mecanicos = (
        db.query(Usuario)
        .filter(Usuario.organizacion_id == org_id, Usuario.rol == RolUsuario.MECANICO, Usuario.activo.is_(True))
        .all()
    )
    salida = []
    for m in mecanicos:
        registros = (
            db.query(RegistroTiempo)
            .filter(RegistroTiempo.mecanico_id == m.id, RegistroTiempo.inicio >= desde)
            .all()
        )
        segundos = sum(((r.fin or ahora) - r.inicio).total_seconds() for r in registros)
        activo = next((r for r in registros if r.fin is None), None)
        entregadas = (
            db.query(OrdenTrabajo)
            .filter(
                OrdenTrabajo.organizacion_id == org_id, OrdenTrabajo.mecanico_id == m.id,
                OrdenTrabajo.estado == EstadoOrden.ENTREGADO, OrdenTrabajo.fecha_entrega_real >= desde,
            )
            .all()
        )
        notas = [o.calificacion for o in entregadas if o.calificacion]
        salida.append(ProductividadMecanico(
            mecanico_id=m.id, nombre=m.nombre, horas=round(segundos / 3600, 1),
            ordenes_trabajadas=len({r.orden_id for r in registros}), ordenes_entregadas=len(entregadas),
            calificacion_promedio=round(sum(notas) / len(notas), 1) if notas else None,
            en_curso=(activo.orden.vehiculo.placa if activo and activo.orden and activo.orden.vehiculo else None),
        ))
    return sorted(salida, key=lambda p: p.horas, reverse=True)


class Satisfaccion(BaseModel):
    promedio: float | None
    total: int
    distribucion: dict[int, int]
    recientes: list[dict]


@router.get("/satisfaccion", response_model=Satisfaccion)
def satisfaccion(org_id: int = Depends(get_current_tenant_id), db: Session = Depends(get_db)) -> Satisfaccion:
    ordenes = (
        db.query(OrdenTrabajo)
        .filter(OrdenTrabajo.organizacion_id == org_id, OrdenTrabajo.calificacion.isnot(None))
        .order_by(OrdenTrabajo.fecha_entrega_real.desc())
        .all()
    )
    dist = {i: 0 for i in range(1, 6)}
    for o in ordenes:
        dist[o.calificacion] += 1
    return Satisfaccion(
        promedio=round(sum(o.calificacion for o in ordenes) / len(ordenes), 2) if ordenes else None,
        total=len(ordenes),
        distribucion=dist,
        recientes=[
            {
                "orden_id": o.id, "placa": o.vehiculo.placa if o.vehiculo else None, "estrellas": o.calificacion,
                "comentario": o.comentario_cliente, "fecha": o.fecha_entrega_real.isoformat() if o.fecha_entrega_real else None,
            }
            for o in ordenes[:10]
        ],
    )
