"""Servicio de reconocimiento de placas: detección (YOLO) + lectura (OCR).

Las dependencias pesadas (ultralytics, easyocr, torch) se importan de forma
diferida (dentro de las funciones) para que el resto de la API pueda correr
sin instalarlas. Instálalas con `pip install -r requirements-ml.txt` en el
servicio/contenedor que va a hacer la inferencia.

Formato de placa Ecuador: 3 letras + guion + 3 o 4 dígitos (ABC-1234 / ABC-123
para motos). Normalizamos el texto leído por el OCR contra ese patrón.
"""

import io
import re
from functools import lru_cache

from app.config import get_settings

PATRON_PLACA_EC = re.compile(r"^[A-Z]{3}-?\d{3,4}$")


class PlacaNoDetectadaError(Exception):
    pass


class ModeloNoDisponibleError(Exception):
    """El modelo YOLO de placas no está instalado/entrenado todavía."""


def normalizar_placa(texto: str) -> str:
    limpio = re.sub(r"[^A-Z0-9]", "", texto.upper())
    if len(limpio) >= 6:
        return f"{limpio[:3]}-{limpio[3:]}"
    return limpio


def _validar_formato(texto: str) -> bool:
    return bool(PATRON_PLACA_EC.match(texto))


# Primera letra = provincia de matriculación (ANT). D y F no se usan.
PROVINCIAS = set("ABCEGHIJKLMNOPQRSTUVWXYZ")

# Confusiones típicas del OCR según la posición: letras donde van letras,
# números donde van números.
A_LETRA = {"0": "O", "1": "I", "2": "Z", "4": "A", "5": "S", "6": "G", "7": "T", "8": "B"}
A_NUMERO = {"O": "0", "Q": "0", "D": "0", "U": "0", "I": "1", "L": "1", "J": "1", "Z": "2", "S": "5", "B": "8", "G": "6", "A": "4", "T": "7"}

# Textos impresos en la placa que no forman parte del número.
RUIDO = ("ECUADOR", "ECUAD", "CUADOR", "ANT", "REPUBLICA")


def _corregir(candidato: str) -> tuple[str, int] | None:
    """Ajusta un candidato de 6-7 caracteres al patrón LLL-NNN(N). Devuelve la placa y cuántos caracteres cambió."""
    if len(candidato) not in (6, 7):
        return None
    letras = "".join(A_LETRA.get(ch, ch) for ch in candidato[:3])
    numeros = "".join(A_NUMERO.get(ch, ch) for ch in candidato[3:])
    if not (letras.isalpha() and numeros.isdigit()):
        return None
    cambios = sum(a != b for a, b in zip(candidato, letras + numeros))
    return f"{letras}-{numeros}", cambios


def elegir_placa(lecturas: list[tuple[str, float]]) -> tuple[str, float] | None:
    """De los fragmentos que leyó el OCR, arma la placa ecuatoriana más probable.

    Recibe (texto, confianza) en orden de lectura (izquierda a derecha, arriba
    abajo). Descarta la franja "ECUADOR", prueba cada fragmento y las uniones de
    fragmentos vecinos (el OCR suele partir "PBX" y "1234"), corrige O/0, I/1…
    según la posición y puntúa: formato válido, provincia real, 4 dígitos (autos).
    """
    utiles = []
    for texto, conf in lecturas:
        limpio = re.sub(r"[^A-Z0-9]", "", texto.upper())
        if not limpio or any(r in limpio for r in RUIDO if len(limpio) <= len(r) + 2):
            continue
        utiles.append((limpio, conf))

    candidatos: list[tuple[str, float, int]] = []
    for i in range(len(utiles)):
        texto, confs = "", []
        for j in range(i, min(i + 3, len(utiles))):
            texto += utiles[j][0]
            confs.append(utiles[j][1])
            conf = sum(confs) / len(confs)
            # Ventanas de 6 y 7 caracteres dentro del texto unido.
            for largo in (7, 6):
                for k in range(0, max(0, len(texto) - largo) + 1):
                    corregido = _corregir(texto[k : k + largo])
                    if corregido:
                        candidatos.append((corregido[0], conf, corregido[1]))

    if not candidatos:
        return None

    def puntaje(c: tuple[str, float, int]) -> float:
        placa, conf, cambios = c
        p = conf - 0.25 * cambios
        if placa[0] in PROVINCIAS:
            p += 0.5
        if len(placa) == 8:  # ABC-1234: autos (las motos usan AB-123A, no se cubren aquí)
            p += 0.3
        return p

    placa, conf, cambios = max(candidatos, key=puntaje)
    # Cada corrección resta un poco de confianza: la app pide confirmar igual.
    return placa, max(0.0, conf - 0.05 * cambios)


@lru_cache
def _cargar_modelo_yolo():
    try:
        from ultralytics import YOLO
    except ImportError as exc:  # pragma: no cover
        raise ModeloNoDisponibleError(
            "ultralytics no está instalado. Corre: pip install -r requirements-ml.txt"
        ) from exc

    settings = get_settings()
    try:
        return YOLO(settings.plate_model_path)
    except FileNotFoundError as exc:
        raise ModeloNoDisponibleError(
            f"No se encontró el modelo de placas en '{settings.plate_model_path}'. "
            "Entrena/descarga un modelo de detección de placas y ajusta PLATE_MODEL_PATH."
        ) from exc


@lru_cache
def _cargar_ocr():
    try:
        import easyocr
    except ImportError as exc:  # pragma: no cover
        raise ModeloNoDisponibleError(
            "easyocr no está instalado. Corre: pip install -r requirements-ml.txt"
        ) from exc
    return easyocr.Reader(["en"], gpu=False, verbose=False)


PERMITIDOS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-"


def leer_recorte(recorte) -> tuple[str, float] | None:
    """Lee el texto de un recorte de placa (imagen PIL) y lo ajusta al formato ecuatoriano."""
    import numpy as np
    from PIL import ImageOps

    lector = _cargar_ocr()
    # El OCR acierta más con texto de ~100 px de alto y en escala de grises con buen contraste.
    escala = max(1.0, 120 / max(recorte.height, 1))
    grande = recorte.resize((int(recorte.width * escala), int(recorte.height * escala)))
    gris = ImageOps.autocontrast(ImageOps.grayscale(grande), cutoff=2)

    mejor = None
    for variante in (gris, grande):
        lecturas = lector.readtext(np.array(variante), detail=1, paragraph=False, allowlist=PERMITIDOS)
        # Orden de lectura: por fila (con tolerancia) y luego de izquierda a derecha.
        lecturas.sort(key=lambda r: (round(r[0][0][1] / max(gris.height / 3, 1)), r[0][0][0]))
        elegido = elegir_placa([(t, float(c)) for _, t, c in lecturas])
        if elegido and (mejor is None or elegido[1] > mejor[1]):
            mejor = elegido
        if mejor and mejor[1] > 0.8:
            break
    return mejor


def reconocer_placa(imagen_bytes: bytes) -> tuple[str, float]:
    """Detecta la placa en la foto y devuelve (texto_normalizado, confianza)."""
    from PIL import Image

    modelo = _cargar_modelo_yolo()
    _cargar_ocr()

    imagen = Image.open(io.BytesIO(imagen_bytes)).convert("RGB")
    resultados = modelo.predict(imagen, verbose=False)

    if not resultados or len(resultados[0].boxes) == 0:
        raise PlacaNoDetectadaError("No se detectó ninguna placa en la foto.")

    # Se prueban las 3 cajas más seguras: a veces la más segura es otra placa al fondo.
    cajas = sorted(resultados[0].boxes, key=lambda b: float(b.conf[0]), reverse=True)[:3]
    mejor: tuple[str, float] | None = None
    for caja in cajas:
        confianza_deteccion = float(caja.conf[0])
        x1, y1, x2, y2 = caja.xyxy[0].tolist()
        # Un margen del 6 % evita cortar la primera letra o el último número.
        mx, my = (x2 - x1) * 0.06, (y2 - y1) * 0.1
        recorte = imagen.crop((max(0, x1 - mx), max(0, y1 - my), min(imagen.width, x2 + mx), min(imagen.height, y2 + my)))
        leido = leer_recorte(recorte)
        if leido:
            placa, conf_ocr = leido
            final = (confianza_deteccion + conf_ocr) / 2
            if mejor is None or final > mejor[1]:
                mejor = (placa, final)

    if mejor is None:
        raise PlacaNoDetectadaError("Se detectó la placa pero no se pudo leer el texto.")
    # La app siempre muestra la placa leída para confirmarla o corregirla.
    return mejor
