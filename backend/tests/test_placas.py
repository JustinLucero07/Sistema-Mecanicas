"""Lectura de placas ecuatorianas a partir de lo que devuelve el OCR (sin modelos)."""

from app.services.plate_recognition import elegir_placa


def placa(*fragmentos):
    r = elegir_placa([(f, 0.9) for f in fragmentos])
    return r[0] if r else None


def test_lectura_limpia():
    assert placa("PBX-1234") == "PBX-1234"


def test_ignora_la_franja_ecuador():
    assert placa("ECUADOR", "GSA-0457") == "GSA-0457"


def test_une_fragmentos_partidos():
    assert placa("ECUADOR", "PCQ", "7781") == "PCQ-7781"


def test_corrige_confusiones_por_posicion():
    # 0 en zona de letras es O; O y I en zona de números son 0 y 1.
    assert placa("P0B-1O2I") == "POB-1021"
    assert placa("ABC 8S5Z") == "ABC-8552"


def test_prefiere_la_lectura_con_menos_correcciones():
    # "XPB-A123" exigiría cambiar A→4; "PBA-1234" se lee tal cual.
    assert placa("XPBA1234") == "PBA-1234"


def test_prefiere_provincia_real():
    # D no es provincia: entre "DPB-1234" y "PBT-234…" gana la que empieza con provincia.
    assert placa("DPBT1234")[0] in "ABCEGHIJKLMNOPQRSTUVWXYZ"


def test_nada_legible():
    assert placa("ECUADOR") is None
    assert placa("") is None
