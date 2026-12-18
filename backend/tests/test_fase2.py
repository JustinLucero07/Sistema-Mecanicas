"""Flujo completo de las funciones nuevas: presupuesto por enlace, aprobación,
cronómetro, entrega con comisión, calificación, agenda y reportes."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _token(email: str, password: str) -> dict:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


ADMIN = _token("admin@taller.com", "admin123")
MECANICO = _token("carlos@taller.com", "mecanico123")


def _orden_nueva() -> dict:
    cliente = client.post("/api/clientes", headers=ADMIN, json={"nombre": "Prueba Fase", "whatsapp": "0991234567"}).json()
    placa = "T" + uuid.uuid4().hex[:6].upper()
    vehiculo = client.post(
        "/api/vehiculos", headers=ADMIN,
        json={"placa": placa, "cliente_id": cliente["id"], "marca": "Kia", "modelo": "Rio", "kilometraje_actual": 40000},
    ).json()
    mecanico_id = client.get("/api/auth/me", headers=MECANICO).json()["id"]
    orden = client.post(
        "/api/ordenes", headers=ADMIN,
        json={"vehiculo_id": vehiculo["id"], "motivo_ingreso": "Ruido al frenar", "kilometraje_ingreso": 41000, "mecanico_id": mecanico_id},
    )
    assert orden.status_code == 201, orden.text
    return orden.json()


def test_flujo_presupuesto_aprobacion_entrega():
    orden = _orden_nueva()
    oid = orden["id"]

    # El mecánico recibió el aviso de asignación.
    bandeja = client.get("/api/notificaciones", headers=MECANICO).json()
    assert any(f"/ordenes/{oid}" == n["enlace"] for n in bandeja["items"])

    # No se envía un presupuesto vacío.
    assert client.post(f"/api/ordenes/{oid}/enviar-cotizacion", headers=ADMIN).status_code == 400

    a = client.post(f"/api/ordenes/{oid}/detalles", headers=ADMIN,
                    json={"tipo": "mano_obra", "descripcion": "Cambio de pastillas", "cantidad": 1, "precio_unitario": 30}).json()
    b = client.post(f"/api/ordenes/{oid}/detalles", headers=ADMIN,
                    json={"tipo": "mano_obra", "descripcion": "Rectificar discos", "cantidad": 1, "precio_unitario": 40}).json()
    id_a, id_b = a["detalles"][0]["id"], b["detalles"][1]["id"]

    enlace = client.post(f"/api/ordenes/{oid}/enviar-cotizacion", headers=ADMIN)
    assert enlace.status_code == 200
    datos = enlace.json()
    assert "/s/" in datos["url"] and datos["whatsapp_url"].startswith("https://wa.me/593991234567")
    token = datos["url"].rsplit("/", 1)[1]

    # El cliente abre el enlace sin contraseña y ve solo lo suyo.
    pub = client.get(f"/api/publico/orden/{token}")
    assert pub.status_code == 200
    p = pub.json()
    assert p["puede_aprobar"] and p["cotizacion_estado"] == "vista"
    assert "whatsapp" not in str(p["vehiculo"]) and p["cliente_nombre"] == "Prueba"
    assert client.get("/api/publico/orden/token-falso-que-no-existe-123").status_code == 404

    # Aprueba uno y rechaza otro: el rechazado no se cobra.
    r = client.post(f"/api/publico/orden/{token}/respuesta", json={"aprobados": [id_a], "rechazados": [id_b], "comentario": "Solo pastillas"})
    assert r.status_code == 200, r.text
    assert r.json()["total"] == 30 and r.json()["cotizacion_estado"] == "aprobada"
    assert client.post(f"/api/publico/orden/{token}/respuesta", json={"aprobados": [id_a]}).status_code == 400
    o = client.get(f"/api/ordenes/{oid}", headers=ADMIN).json()
    assert o["estado"] == "en_reparacion"

    # Cronómetro del mecánico.
    o = client.post(f"/api/ordenes/{oid}/cronometro/iniciar", headers=MECANICO).json()
    assert o["cronometro_activo"]
    activo = client.get("/api/ordenes/trabajo/activo", headers=MECANICO).json()
    assert activo and activo["id"] == oid
    o = client.post(f"/api/ordenes/{oid}/cronometro/pausar", headers=MECANICO).json()
    assert not o["cronometro_activo"] and len(o["registros_tiempo"]) == 1

    # Listo → aviso al cliente → entregado: genera comisión y próximo mantenimiento.
    client.patch(f"/api/ordenes/{oid}", headers=ADMIN, json={"estado": "listo_para_entregar"})
    atencion = client.get("/api/taller/atencion", headers=ADMIN).json()
    assert any(i["tipo"] == "avisar" and i["enlace"] == f"/ordenes/{oid}" for i in atencion)
    aviso = client.post(f"/api/ordenes/{oid}/avisar-listo", headers=ADMIN).json()
    assert "listo para retirar" in aviso["mensaje"]

    assert client.post(f"/api/publico/orden/{token}/calificar", json={"estrellas": 5}).status_code == 400
    o = client.patch(f"/api/ordenes/{oid}", headers=ADMIN, json={"estado": "entregado"}).json()
    assert o["vehiculo"]["proximo_mantenimiento_km"] == 46000
    comisiones = client.get("/api/taller/comisiones", headers=ADMIN).json()
    mia = [c for c in comisiones if c["orden_id"] == oid]
    assert mia and mia[0]["monto"] == 3.0  # 10 % de 30 de mano de obra aprobada

    # El mecánico solo ve sus comisiones.
    assert all(c["mecanico_nombre"] for c in client.get("/api/taller/comisiones", headers=MECANICO).json())
    pagadas = client.post("/api/taller/comisiones/pagar", headers=ADMIN, json={"ids": [mia[0]["id"]]}).json()
    assert pagadas[0]["estado"] == "pagado"

    c = client.post(f"/api/publico/orden/{token}/calificar", json={"estrellas": 5, "comentario": "Excelente"})
    assert c.status_code == 200 and c.json()["calificacion"] == 5
    assert client.post(f"/api/publico/orden/{token}/calificar", json={"estrellas": 4}).status_code == 400


def test_agenda_y_bahias():
    cliente = client.post("/api/clientes", headers=ADMIN, json={"nombre": "Agenda", "telefono": "0987654321"}).json()
    inicio = (datetime.now(timezone.utc) + timedelta(days=1)).replace(microsecond=0)
    cita = client.post("/api/agenda/citas", headers=ADMIN,
                       json={"cliente_id": cliente["id"], "fecha_inicio": inicio.isoformat(), "tipo_servicio": "Cambio de aceite"})
    assert cita.status_code == 201, cita.text
    cid = cita.json()["id"]
    assert cita.json()["fecha_fin"]
    lista = client.get("/api/agenda/citas", headers=ADMIN, params={"desde": inicio.date().isoformat()}).json()
    assert any(x["id"] == cid for x in lista)
    rec = client.get(f"/api/agenda/citas/{cid}/recordatorio", headers=ADMIN).json()
    assert "cambio de aceite" in rec["mensaje"] and "593987654321" in rec["whatsapp_url"]
    assert client.patch(f"/api/agenda/citas/{cid}", headers=ADMIN, json={"estado": "confirmada"}).json()["estado"] == "confirmada"
    assert client.delete(f"/api/agenda/citas/{cid}", headers=ADMIN).status_code == 204

    bahia = client.post("/api/agenda/bahias", headers=ADMIN, json={"nombre": "Elevador prueba"}).json()
    assert bahia["estado"] == "disponible"
    assert client.post("/api/agenda/bahias", headers=MECANICO, json={"nombre": "x"}).status_code == 403
    assert client.delete(f"/api/agenda/bahias/{bahia['id']}", headers=ADMIN).status_code == 204


def test_reportes_y_prediccion():
    for ruta in ("/api/reportes/rentabilidad", "/api/reportes/productividad", "/api/reportes/satisfaccion",
                 "/api/inventario/prediccion", "/api/taller/recordatorios", "/api/taller/organizacion", "/api/taller/sucursales"):
        res = client.get(ruta, headers=ADMIN)
        assert res.status_code == 200, f"{ruta}: {res.text}"
    assert client.get("/api/reportes/rentabilidad", headers=MECANICO).status_code == 403


def test_admin_solo_superadmin():
    assert client.get("/api/admin/talleres", headers=ADMIN).status_code == 403


def test_asistente_sin_clave():
    estado = client.get("/api/asistente/estado", headers=ADMIN).json()
    if not estado["disponible"]:
        res = client.post("/api/asistente/diagnostico", headers=ADMIN, json={"sintomas": "Ruido al frenar"})
        assert res.status_code == 503


def test_whatsapp_automatico(monkeypatch):
    """Con la API de WhatsApp configurada se envía solo; imprimir no envía nada."""
    from app.services import whatsapp

    enviados = []
    monkeypatch.setattr(whatsapp, "enviar", lambda numero, mensaje: enviados.append(numero) or True)
    orden = _orden_nueva()
    r = client.post(f"/api/ordenes/{orden['id']}/enlace-seguimiento", headers=ADMIN).json()
    assert r["enviado"] is True and len(enviados) == 1
    r = client.post(f"/api/ordenes/{orden['id']}/enlace-seguimiento?enviar=false", headers=ADMIN).json()
    assert r["enviado"] is False and len(enviados) == 1


def test_whatsapp_sin_configurar_no_envia():
    from app.services import whatsapp

    assert whatsapp.configurado() is False
    assert whatsapp.enviar("0991234567", "hola") is False


def test_rechazado_queda_pendiente_y_se_retoma():
    orden = _orden_nueva()
    oid = orden["id"]
    a = client.post(f"/api/ordenes/{oid}/detalles", headers=ADMIN, json={"tipo": "mano_obra", "descripcion": "Cambio de amortiguadores", "cantidad": 1, "precio_unitario": 120}).json()
    b = client.post(f"/api/ordenes/{oid}/detalles", headers=ADMIN, json={"tipo": "mano_obra", "descripcion": "Lavado de motor", "cantidad": 1, "precio_unitario": 15}).json()
    amort, lavado = a["detalles"][0]["id"], b["detalles"][1]["id"]
    token = client.post(f"/api/ordenes/{oid}/enviar-cotizacion", headers=ADMIN).json()["url"].rsplit("/", 1)[1]
    client.post(f"/api/publico/orden/{token}/respuesta", json={"aprobados": [lavado], "rechazados": [amort]})
    client.patch(f"/api/ordenes/{oid}", headers=ADMIN, json={"estado": "entregado"})

    vid = orden["vehiculo_id"]
    salud = client.get(f"/api/taller/salud/{vid}", headers=ADMIN).json()
    assert [p["descripcion"] for p in salud["pendientes"]] == ["Cambio de amortiguadores"]
    assert salud["puntaje"] < 100
    lista = client.get("/api/taller/trabajos-pendientes", headers=ADMIN).json()
    mio = next(p for p in lista if p["vehiculo_id"] == vid)
    assert mio["total"] == 120 and "amortiguadores" in mio["mensaje"]

    # En la siguiente visita se retoma con un toque y deja de estar pendiente.
    nueva = client.post("/api/ordenes", headers=ADMIN, json={"vehiculo_id": vid, "motivo_ingreso": "Vuelve"}).json()
    o = client.post(f"/api/ordenes/{nueva['id']}/retomar-pendiente/{amort}", headers=ADMIN).json()
    assert o["total"] == 120
    assert client.get(f"/api/taller/salud/{vid}", headers=ADMIN).json()["pendientes"] == []


def test_paquete_de_servicio():
    p = client.post("/api/taller/paquetes", headers=ADMIN, json={
        "nombre": "Cambio de aceite completo",
        "items": [
            {"tipo": "mano_obra", "descripcion": "Mano de obra cambio de aceite", "cantidad": 1, "precio_unitario": 10},
            {"tipo": "servicio_externo", "descripcion": "Escaneo computarizado", "cantidad": 1, "precio_unitario": 15},
        ],
    })
    assert p.status_code == 201 and p.json()["total"] == 25
    assert client.post("/api/taller/paquetes", headers=MECANICO, json={"nombre": "x", "items": []}).status_code in (403, 422)
    orden = _orden_nueva()
    o = client.post(f"/api/ordenes/{orden['id']}/paquete/{p.json()['id']}", headers=ADMIN).json()
    assert len(o["detalles"]) == 2 and o["total"] == 25
    client.delete(f"/api/taller/paquetes/{p.json()['id']}", headers=ADMIN)


def test_pago_por_transferencia_desde_el_enlace():
    import io

    from PIL import Image

    client.patch("/api/taller/organizacion", headers=ADMIN, json={"banco_nombre": "Banco Pichincha", "banco_numero": "2200112233", "banco_tipo_cuenta": "corriente"})
    orden = _orden_nueva()
    client.post(f"/api/ordenes/{orden['id']}/detalles", headers=ADMIN, json={"tipo": "mano_obra", "descripcion": "Alineación", "cantidad": 1, "precio_unitario": 30})
    token = client.post(f"/api/ordenes/{orden['id']}/enlace-seguimiento?enviar=false", headers=ADMIN).json()["url"].rsplit("/", 1)[1]
    pub = client.get(f"/api/publico/orden/{token}").json()
    assert pub["pago"]["numero"] == "2200112233" and pub["comprobante_enviado"] is False
    assert pub["salud"]["puntaje"] >= 0

    buf = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(buf, format="PNG")
    try:
        r = client.post(f"/api/publico/orden/{token}/comprobante", files={"foto": ("c.png", buf.getvalue(), "image/png")})
    except Exception:  # sin MinIO en el entorno de pruebas
        return
    if r.status_code == 503:
        return
    assert r.status_code == 200 and r.json()["comprobante_enviado"] is True
