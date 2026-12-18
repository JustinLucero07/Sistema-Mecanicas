"""Deja lista la demo de 3 minutos (ver docs/DEMO.md).

Crea a la clienta María Fernanda Andrade con su Toyota Prado PDM-2468 y una
visita de hace tres meses ya entregada, en la que aprobó el cambio de aceite y
rechazó los frenos y la alineación. Así, cuando en la demo se abre la orden
nueva, aparece el aviso amarillo "Quedó pendiente de visitas anteriores".

También genera la foto del auto para escanear la placa en vivo.

Todo pasa por la API, igual que desde la web. Se puede correr las veces que
haga falta: la demo anterior se archiva y se arma una nueva.

Uso (con la API corriendo):  .venv/bin/python demo.py [--api http://localhost:8010]
"""

import argparse
import io
import os
import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import httpx

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ))

from app.config import get_settings  # noqa: E402

PLACA = "PDM-2468"
FOTO = RAIZ.parent / "docs" / "demo" / f"auto-{PLACA}.jpg"


def paso(texto: str) -> None:
    print(f"  ✓ {texto}")


class Api:
    def __init__(self, base: str, email: str, clave: str):
        self.c = httpx.Client(base_url=base, timeout=120)
        r = self.c.post("/api/auth/login", json={"email": email, "password": clave})
        if r.status_code != 200:
            sys.exit(f"No se pudo iniciar sesión como {email}: {r.text}")
        self.c.headers["Authorization"] = f"Bearer {r.json()['access_token']}"

    def __call__(self, metodo: str, ruta: str, **kw):
        r = self.c.request(metodo, ruta, **kw)
        if r.status_code >= 400:
            sys.exit(f"{metodo} {ruta} → {r.status_code}: {r.text}")
        return r.json() if r.content else None


def archivar_demo_anterior() -> None:
    """Cambia la placa del auto de la demo anterior y cancela sus órdenes abiertas."""
    from app.database import SessionLocal
    from app.models.base import EstadoOrden
    from app.models.vehiculo import Vehiculo

    db = SessionLocal()
    try:
        for v in db.query(Vehiculo).filter(Vehiculo.placa == PLACA).all():
            v.placa = f"{PLACA}-ARCH{v.id}"
            v.estado = "inactivo"
            # Las órdenes que quedaron abiertas en la demo no deben seguir en el tablero.
            for o in v.ordenes:
                if o.estado not in (EstadoOrden.ENTREGADO, EstadoOrden.CANCELADO):
                    o.estado = EstadoOrden.CANCELADO
            paso(f"Demo anterior archivada (vehículo {v.id})")
        db.commit()
    finally:
        db.close()


def foto_del_auto(api: Api) -> None:
    """Pega la placa PDM-2468 en una foto real de un auto y comprueba que se lee bien."""
    sys.path.insert(0, str(RAIZ / "ml"))
    try:
        from PIL import Image

        from evaluar_lectura import dibujar
    except ImportError:
        print("  · Sin dependencias de ML: la foto del auto no se generó (la placa se puede escribir a mano).")
        return

    carpeta = RAIZ / "ml" / "datos" / "yolo"
    imagenes = sorted((carpeta / "images" / "test").glob("*.jpg"))
    if not imagenes:
        print("  · No está el dataset de entrenamiento: la foto del auto no se generó.")
        return
    random.Random(7).shuffle(imagenes)
    # Primero la Prado blanca (se ve limpia y sin marcas de agua); si no está, cualquier auto que sirva.
    imagenes.sort(key=lambda r: not r.name.startswith("cropngoaigiao5"))
    FOTO.parent.mkdir(parents=True, exist_ok=True)
    for ruta in imagenes[:150]:
        etiqueta = (carpeta / "labels" / "test" / (ruta.stem + ".txt")).read_text().split()
        if len(etiqueta) != 5:  # una sola placa en la foto
            continue
        foto = Image.open(ruta).convert("RGB")
        _, cx, cy, bw, bh = (float(v) for v in etiqueta)
        ancho, alto = bw * foto.width, bh * foto.height
        # Autos (placa ancha) en fotos amplias, para que en la demo se vea bien el vehículo.
        if foto.width < 600 or ancho < 120 or not 2.3 <= ancho / alto <= 4.5:
            continue
        # La placa nueva tapa por completo a la original.
        w = int(ancho * 1.12)
        h = max(int(w * 150 / 440), int(alto * 1.15))
        w = max(w, int(h * 440 / 150))
        placa = dibujar(PLACA, random.Random(1)).resize((w, h))
        foto.paste(placa, (int(cx * foto.width - w / 2), int(cy * foto.height - h / 2)))
        buf = io.BytesIO()
        foto.save(buf, format="JPEG", quality=90)
        r = api.c.post("/api/vehiculos/escanear-placa", files={"foto": ("auto.jpg", buf.getvalue(), "image/jpeg")})
        if r.status_code == 200 and r.json()["placa_texto"] == PLACA:
            FOTO.write_bytes(buf.getvalue())
            paso(f"Foto para escanear: {FOTO.relative_to(RAIZ.parent)} (la API la lee como {PLACA}, "
                 f"confianza {r.json()['confianza']:.0%})")
            return
    print("  · No se encontró una foto que el lector lea perfecta; en la demo escribe la placa a mano.")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--api", default=os.getenv("DEMO_API", "http://localhost:8010"))
    p.add_argument("--email", default=os.getenv("SEED_ADMIN_EMAIL", "admin@taller.com"))
    p.add_argument("--clave", default=os.getenv("SEED_ADMIN_PASSWORD", "admin123"))
    args = p.parse_args()

    if get_settings().es_produccion:
        sys.exit("demo.py crea datos de demostración: no se ejecuta en producción.")

    print("Preparando la demo…")
    api = Api(args.api, args.email, args.clave)
    archivar_demo_anterior()

    existentes = [c for c in api("GET", "/api/clientes", params={"q": "1714567890"}) if c.get("cedula_ruc") == "1714567890"]
    cliente = existentes[0] if existentes else api("POST", "/api/clientes", json={
        "nombre": "María Fernanda", "apellidos": "Andrade", "cedula_ruc": "1714567890",
        "telefono": "0987654321", "whatsapp": "0987654321", "email": "mfandrade@ejemplo.com",
        "ciudad": "Quito", "acepta_comunicaciones": True,
    })
    vehiculo = api("POST", "/api/vehiculos", json={
        "cliente_id": cliente["id"], "placa": PLACA, "marca": "Toyota", "modelo": "Land Cruiser Prado",
        "anio": 2016, "color": "Blanco perla", "combustible": "Gasolina", "transmision": "Automática",
        "cilindraje": "2.7", "kilometraje_actual": 79100,
    })
    paso(f"Clienta María Fernanda Andrade con su Toyota Prado {PLACA}")

    mecanicos = [u for u in api("GET", "/api/usuarios") if u.get("rol") == "mecanico" and u.get("activo", True)]
    hace = datetime.now(timezone.utc) - timedelta(days=95)
    orden = api("POST", "/api/ordenes", json={
        "vehiculo_id": vehiculo["id"], "cliente_id": cliente["id"],
        "mecanico_id": mecanicos[0]["id"] if mecanicos else None,
        "fecha_ingreso": hace.isoformat(), "kilometraje_ingreso": 79100,
        "motivo_ingreso": "Mantenimiento de los 80.000 km",
        "trabajos_solicitados": "Cambio de aceite y revisión general",
        "detalles": [
            {"tipo": "mano_obra", "descripcion": "Cambio de aceite y filtro", "precio_unitario": 15},
            {"tipo": "repuesto", "descripcion": "Aceite 10W-30 sintético (4 L)", "precio_unitario": 32, "costo_unitario": 22},
            {"tipo": "repuesto", "descripcion": "Filtro de aceite", "precio_unitario": 8, "costo_unitario": 4.5},
            {"tipo": "repuesto", "descripcion": "Pastillas de freno delanteras", "precio_unitario": 48, "costo_unitario": 30},
            {"tipo": "mano_obra", "descripcion": "Cambio de pastillas delanteras", "precio_unitario": 25},
            {"tipo": "mano_obra", "descripcion": "Alineación y balanceo", "precio_unitario": 30},
        ],
    })
    api("POST", f"/api/ordenes/{orden['id']}/inspeccion", json={
        "observaciones": "Inspección de 80.000 km",
        "detalles": [
            {"sistema": "frenos", "estado": "requiere_reparacion", "observacion": "Pastillas delanteras al 20 %"},
            {"sistema": "neumaticos", "estado": "revisar", "observacion": "Desgaste disparejo: necesita alineación"},
            {"sistema": "motor", "estado": "bueno"},
            {"sistema": "suspension", "estado": "bueno"},
            {"sistema": "luces", "estado": "bueno"},
        ],
    })
    api("POST", f"/api/ordenes/{orden['id']}/enviar-cotizacion")
    orden = api("GET", f"/api/ordenes/{orden['id']}")

    # La clienta responde desde su celular: aprueba el aceite, deja frenos y alineación para después.
    rechazar = ("Pastillas", "pastillas", "Alineación")
    aprobados = [d["id"] for d in orden["detalles"] if not any(t in d["descripcion"] for t in rechazar)]
    rechazados = [d["id"] for d in orden["detalles"] if d["id"] not in aprobados]
    api("POST", f"/api/publico/orden/{orden['token_publico']}/respuesta", json={
        "aprobados": aprobados, "rechazados": rechazados,
        "comentario": "Por ahora solo el aceite, los frenos los hago el próximo mes.",
    })
    for estado in ("en_reparacion", "control_calidad", "listo_para_entregar"):
        api("PATCH", f"/api/ordenes/{orden['id']}", json={"estado": estado})
    orden = api("GET", f"/api/ordenes/{orden['id']}")
    api("POST", f"/api/ordenes/{orden['id']}/pagar", json={
        "monto": orden["saldo_pendiente"], "metodo_pago": "transferencia", "numero_referencia": "DEMO-001",
    })
    entrega = hace + timedelta(hours=5)
    api("PATCH", f"/api/ordenes/{orden['id']}", json={"estado": "entregado", "fecha_entrega_real": entrega.isoformat()})
    api("POST", f"/api/publico/orden/{orden['token_publico']}/calificar", json={
        "estrellas": 5, "comentario": "Muy rápidos y me explicaron todo con fotos.",
    })
    pendiente = sum(d["subtotal"] for d in orden["detalles"] if d["id"] in rechazados)
    paso(f"Visita de hace 3 meses ({orden['numero_orden']}): pagó ${orden['total']:.2f}, "
         f"dejó pendiente ${pendiente:.2f} en frenos y alineación")

    salud = api("GET", f"/api/taller/salud/{vehiculo['id']}")
    paso(f"Salud del vehículo: {salud.get('puntaje', '?')}/100 · {len(salud.get('pendientes', []))} trabajos pendientes")

    foto_del_auto(api)

    print("\nListo. Sigue el guion de docs/DEMO.md.")
    print(f"  Web:    {get_settings().web_url}  (admin: {args.email})")
    print(f"  Placa:  {PLACA}")


if __name__ == "__main__":
    main()
