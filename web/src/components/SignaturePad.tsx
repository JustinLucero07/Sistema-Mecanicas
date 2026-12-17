"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui";

/**
 * Firma con el dedo o el mouse. Se exporta en PNG con fondo blanco: el servidor
 * convierte las imágenes a JPEG y un fondo transparente quedaría negro.
 */
export default function SignaturePad({
  onGuardar,
  guardando,
  texto = "Firme dentro del recuadro",
}: {
  onGuardar: (png: Blob) => void;
  guardando?: boolean;
  texto?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [vacio, setVacio] = useState(true);

  useEffect(() => {
    const c = canvas.current!;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, []);

  function punto(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function inicio(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const ctx = canvas.current!.getContext("2d")!;
    const p = punto(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function mover(e: React.PointerEvent) {
    if (!dibujando.current) return;
    const ctx = canvas.current!.getContext("2d")!;
    const p = punto(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (vacio) setVacio(false);
  }

  function limpiar() {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
    setVacio(true);
  }

  return (
    <div>
      <div className="relative">
        <canvas
          ref={canvas}
          onPointerDown={inicio}
          onPointerMove={mover}
          onPointerUp={() => (dibujando.current = false)}
          onPointerLeave={() => (dibujando.current = false)}
          className="h-48 w-full touch-none rounded-xl border-2 border-dashed border-line-strong bg-white"
          aria-label="Área para firmar"
        />
        {vacio && <p className="pointer-events-none absolute inset-0 grid place-items-center text-[0.93rem] text-slate-400">{texto}</p>}
        <span className="pointer-events-none absolute right-6 bottom-9 left-6 border-b border-slate-300" />
      </div>
      <div className="mt-3 flex justify-between gap-2">
        <Button variant="ghost" icon={Eraser} onClick={limpiar} disabled={vacio}>
          Borrar
        </Button>
        <Button disabled={vacio || guardando} onClick={() => canvas.current!.toBlob((b) => b && onGuardar(b), "image/png")}>
          {guardando ? "Guardando…" : "Guardar firma"}
        </Button>
      </div>
    </div>
  );
}
