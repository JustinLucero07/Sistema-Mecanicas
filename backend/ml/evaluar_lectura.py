"""Mide qué tan bien se leen placas ecuatorianas: lectura antigua vs. la nueva.

Genera placas sintéticas con el diseño ecuatoriano (franja "ECUADOR",
letra condensada, fondo blanco de particulares o naranja de comerciales) y las
deforma como en una foto de patio: inclinación, desenfoque, ruido y poca luz.

Uso:  .venv-ml/bin/python ml/evaluar_lectura.py [--n 300]
"""

import argparse
import random
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
from app.services.plate_recognition import PROVINCIAS, _cargar_ocr, leer_recorte, normalizar_placa  # noqa: E402

FUENTE = RAIZ.parent / "mobile" / "assets" / "fonts" / "BarlowCondensed-Bold.ttf"
FONDOS = {"particular": (245, 245, 240), "comercial": (240, 150, 40), "gobierno": (235, 200, 60)}


def placa_aleatoria(rng: random.Random) -> str:
    letras = rng.choice(sorted(PROVINCIAS)) + "".join(rng.choice("ABCDEFGHIJKLMNOPRSTUVWXYZ") for _ in range(2))
    return f"{letras}-{rng.randint(0, 9999):04d}"


def dibujar(texto: str, rng: random.Random) -> Image.Image:
    w, h = 440, 150
    fondo = rng.choice(list(FONDOS.values()))
    img = Image.new("RGB", (w, h), fondo)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((2, 2, w - 3, h - 3), radius=12, outline=(25, 25, 25), width=5)
    d.rectangle((6, 6, w - 7, 34), fill=(25, 30, 35))
    d.text((w / 2, 20), "ECUADOR", font=ImageFont.truetype(str(FUENTE), 24), fill="white", anchor="mm")
    d.text((w / 2, 92), texto, font=ImageFont.truetype(str(FUENTE), 96), fill=(15, 15, 15), anchor="mm")
    return img


def ensuciar(img: Image.Image, rng: random.Random) -> Image.Image:
    img = img.rotate(rng.uniform(-9, 9), expand=True, fillcolor=(rng.randint(30, 200),) * 3)
    # Perspectiva leve: la foto rara vez es de frente.
    w, h = img.size
    dx, dy = w * rng.uniform(0, 0.08), h * rng.uniform(0, 0.08)
    coef = _perspectiva([(0, 0), (w, 0), (w, h), (0, h)], [(dx, 0), (w - dx * rng.random(), dy), (w, h), (0, h - dy)])
    img = img.transform((w, h), Image.PERSPECTIVE, coef, Image.BICUBIC, fillcolor=(90, 90, 90))
    escala = rng.uniform(0.25, 0.6)  # placas chicas en la foto
    img = img.resize((int(w * escala), int(h * escala)))
    img = img.filter(ImageFilter.GaussianBlur(rng.uniform(0, 1.3)))
    img = ImageEnhance.Brightness(img).enhance(rng.uniform(0.45, 1.25))
    arr = np.array(img).astype(np.int16) + np.random.default_rng(rng.randint(0, 10**6)).normal(0, rng.uniform(2, 14), np.array(img).shape).astype(np.int16)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def _perspectiva(origen, destino):
    m = []
    for (x, y), (u, v) in zip(destino, origen):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    b = np.array(origen).reshape(8)
    return np.linalg.solve(np.array(m, dtype=float), b).tolist()


def lectura_antigua(img: Image.Image) -> str:
    """La lógica anterior: el fragmento con más confianza, tal cual."""
    lecturas = _cargar_ocr().readtext(np.array(img), detail=1, paragraph=False)
    if not lecturas:
        return ""
    return normalizar_placa(max(lecturas, key=lambda r: r[2])[1])


def evaluar_completo(n: int) -> None:
    """Fotos reales de autos con una placa ecuatoriana pegada donde estaba la original.

    Pasa la foto completa por el detector y el lector, como en la app.
    """
    from app.services.plate_recognition import PlacaNoDetectadaError, reconocer_placa

    rng = random.Random(11)
    datos = Path(__file__).parent / "datos" / "yolo"
    imagenes = sorted((datos / "images" / "test").glob("*.jpg"))
    rng.shuffle(imagenes)
    usadas = aciertos = detectadas = 0
    for ruta in imagenes:
        if usadas >= n:
            break
        etiquetas = (datos / "labels" / "test" / (ruta.stem + ".txt")).read_text().split()
        if len(etiquetas) < 5:
            continue
        foto = Image.open(ruta).convert("RGB")
        _, cx, cy, bw, bh = (float(v) for v in etiquetas[:5])
        w, h = int(bw * foto.width), int(bh * foto.height)
        if w < 50 or h < 15:  # placas diminutas: no se leen ni a ojo
            continue
        real = placa_aleatoria(rng)
        placa_img = ensuciar(dibujar(real, rng), rng).resize((int(w * 1.05), int(w * 1.05 * 150 / 440)))
        foto.paste(placa_img, (int(cx * foto.width - placa_img.width / 2), int(cy * foto.height - placa_img.height / 2)))
        usadas += 1
        buf = __import__("io").BytesIO()
        foto.save(buf, format="JPEG", quality=88)
        try:
            leida, _ = reconocer_placa(buf.getvalue())
            detectadas += 1
            aciertos += leida == real
        except PlacaNoDetectadaError:
            pass
        if usadas <= 4:
            foto.save(Path(__file__).parent / "runs" / f"completo_{usadas}.jpg")
    print(f"Fotos de autos con placa ecuatoriana: {usadas}")
    print(f"Placa encontrada y leída: {detectadas / usadas:.1%}")
    print(f"Placa exacta (los 7 caracteres): {aciertos / usadas:.1%}")


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--n", type=int, default=300)
    p.add_argument("--completo", action="store_true", help="foto completa: detector + lector")
    args = p.parse_args()
    n = args.n
    if args.completo:
        evaluar_completo(n)
        return
    rng = random.Random(7)
    aciertos_ant = aciertos_nuevo = 0
    errores = []
    for i in range(n):
        real = placa_aleatoria(rng)
        img = ensuciar(dibujar(real, rng), rng)
        ant = lectura_antigua(img)
        nuevo = (leer_recorte(img) or ("", 0))[0]
        aciertos_ant += ant == real
        aciertos_nuevo += nuevo == real
        if nuevo != real and len(errores) < 12:
            errores.append((real, nuevo))
        if i < 6:
            img.save(Path(__file__).parent / "runs" / f"muestra_{i}.png")
    print(f"Placas sintéticas: {n}")
    print(f"Lectura anterior: {aciertos_ant / n:.1%} exactas")
    print(f"Lectura nueva:    {aciertos_nuevo / n:.1%} exactas")
    print("Ejemplos de error (real → leída):", ", ".join(f"{a}→{b or '∅'}" for a, b in errores))


if __name__ == "__main__":
    main()
