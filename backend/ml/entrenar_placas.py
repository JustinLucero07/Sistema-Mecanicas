"""Entrena el detector de placas (YOLO11s) y lo deja en models/placas-ecuador.pt.

Uso:  .venv-ml/bin/python ml/entrenar_placas.py [--epocas 60] [--modelo yolo11s.pt]

Con una GPU NVIDIA de 8 GB tarda alrededor de una hora. Sin GPU funciona,
pero lento: conviene bajar --epocas.
"""

import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO

BASE = Path(__file__).parent
DESTINO = BASE.parent / "models" / "placas-ecuador.pt"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--epocas", type=int, default=60)
    p.add_argument("--modelo", default="yolo11s.pt")
    p.add_argument("--lote", type=int, default=16)
    a = p.parse_args()

    modelo = YOLO(a.modelo)
    modelo.train(
        data=str(BASE / "datos" / "placas.yaml"),
        epochs=a.epocas,
        imgsz=640,
        batch=a.lote,
        patience=15,
        project=str(BASE / "runs"),
        name="placas",
        exist_ok=True,
        # Fotos de patio: ángulos, sombras y placas inclinadas.
        degrees=8,
        perspective=0.0005,
        hsv_v=0.5,
        fliplr=0.0,  # una placa espejada no existe: confunde al lector
        workers=8,
        plots=True,
    )
    mejor = BASE / "runs" / "placas" / "weights" / "best.pt"
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(mejor, DESTINO)

    metricas = YOLO(str(DESTINO)).val(data=str(BASE / "datos" / "placas.yaml"), split="test", project=str(BASE / "runs"), name="prueba", exist_ok=True)
    print(f"\nModelo final: {DESTINO}")
    print(f"Prueba (imágenes nunca vistas): mAP50={metricas.box.map50:.3f}  mAP50-95={metricas.box.map:.3f}  "
          f"precisión={metricas.box.mp:.3f}  recall={metricas.box.mr:.3f}")


if __name__ == "__main__":
    main()
