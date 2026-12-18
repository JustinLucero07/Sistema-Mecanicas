"""Descarga y convierte el dataset público de placas al formato de YOLO.

Fuente: "License Plate Object Detection" (Roboflow / Augmented Startups),
publicado en Hugging Face por keremberke. Licencia CC BY 4.0: se puede usar
comercialmente citando la fuente. 8 823 imágenes con la caja de cada placa.

El detector solo localiza el rectángulo de la placa, algo que no depende del
país. Lo propio de Ecuador (formato ABC-1234, franja "ECUADOR", confusiones
O/0) se resuelve en la lectura: ver app/services/plate_recognition.py.

Para sumar fotos propias de placas ecuatorianas, exporta un proyecto de
Roboflow en formato "YOLOv8" dentro de ml/datos/extra/<nombre>/ y vuelve a
correr este script: se mezclan automáticamente en train.

Uso:  .venv-ml/bin/python ml/preparar_datos.py
"""

import json
import shutil
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

BASE = Path(__file__).parent / "datos"
URL = "https://huggingface.co/datasets/keremberke/license-plate-object-detection/resolve/main/data/{}.zip"
SPLITS = {"train": "train", "valid": "val", "test": "test"}


def descargar(split: str) -> Path:
    destino = BASE / "zips" / f"{split}.zip"
    if not destino.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        print(f"Descargando {split}…")
        urllib.request.urlretrieve(URL.format(split), destino)
    return destino


def convertir(split: str, nombre_yolo: str) -> int:
    crudo = BASE / "crudo" / split
    if not crudo.exists():
        with zipfile.ZipFile(descargar(split)) as z:
            z.extractall(crudo)
    anot = next(crudo.rglob("_annotations.coco.json"))
    coco = json.loads(anot.read_text())
    imagenes = {i["id"]: i for i in coco["images"]}
    cajas = defaultdict(list)
    for a in coco["annotations"]:
        cajas[a["image_id"]].append(a["bbox"])

    dir_img = BASE / "yolo" / "images" / nombre_yolo
    dir_lbl = BASE / "yolo" / "labels" / nombre_yolo
    dir_img.mkdir(parents=True, exist_ok=True)
    dir_lbl.mkdir(parents=True, exist_ok=True)
    n = 0
    for iid, img in imagenes.items():
        origen = anot.parent / img["file_name"]
        if not origen.exists():
            continue
        w, h = img["width"], img["height"]
        lineas = []
        for x, y, bw, bh in cajas.get(iid, []):
            if bw <= 1 or bh <= 1:
                continue
            cx, cy = (x + bw / 2) / w, (y + bh / 2) / h
            lineas.append(f"0 {cx:.6f} {cy:.6f} {bw / w:.6f} {bh / h:.6f}")
        shutil.copy(origen, dir_img / origen.name)
        (dir_lbl / (origen.stem + ".txt")).write_text("\n".join(lineas))
        n += 1
    return n


def sumar_extra() -> int:
    """Mezcla en train los datasets propios exportados de Roboflow (formato YOLOv8)."""
    n = 0
    for proyecto in sorted((BASE / "extra").glob("*")):
        for split_dir in proyecto.glob("*/images"):
            for img in split_dir.iterdir():
                lbl = split_dir.parent / "labels" / (img.stem + ".txt")
                if not lbl.exists():
                    continue
                nombre = f"{proyecto.name}_{img.name}"
                shutil.copy(img, BASE / "yolo/images/train" / nombre)
                # Toda clase se considera "placa".
                lineas = [" ".join(["0", *l.split()[1:5]]) for l in lbl.read_text().splitlines() if l.strip()]
                (BASE / "yolo/labels/train" / (Path(nombre).stem + ".txt")).write_text("\n".join(lineas))
                n += 1
    return n


def main() -> None:
    for split, nombre in SPLITS.items():
        print(f"{nombre}: {convertir(split, nombre)} imágenes")
    extra = sumar_extra()
    if extra:
        print(f"extra (propias) sumadas a train: {extra}")
    (BASE / "placas.yaml").write_text(
        f"path: {(BASE / 'yolo').resolve()}\ntrain: images/train\nval: images/val\ntest: images/test\nnames:\n  0: placa\n"
    )
    print(f"Listo: {BASE / 'placas.yaml'}")


if __name__ == "__main__":
    main()
