"use client";

import { useRef, useState } from "react";
import { ChevronsLeftRight } from "lucide-react";

/** Comparador deslizable: arrastra la línea para ver cómo llegó y cómo salió. */
export default function AntesDespues({ antes, despues }: { antes: string; despues: string }) {
  const [pos, setPos] = useState(50);
  const caja = useRef<HTMLDivElement>(null);

  function mover(clientX: number) {
    const r = caja.current!.getBoundingClientRect();
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  }

  return (
    <div
      ref={caja}
      className="relative aspect-[4/3] w-full touch-none overflow-hidden rounded-2xl bg-raised select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        mover(e.clientX);
      }}
      onPointerMove={(e) => e.buttons && mover(e.clientX)}
      role="slider"
      aria-label="Comparar antes y después"
      aria-valuenow={Math.round(pos)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 5));
        if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 5));
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={despues} alt="Después" className="absolute inset-0 size-full object-cover" draggable={false} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={antes} alt="Antes" className="absolute inset-0 size-full object-cover" draggable={false} />
      </div>
      <span className="absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[0.75rem] font-bold text-white">ANTES</span>
      <span className="absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[0.75rem] font-bold text-white">DESPUÉS</span>
      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]" style={{ left: `${pos}%` }}>
        <span className="absolute top-1/2 left-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-slate-800 shadow-lg">
          <ChevronsLeftRight className="size-5" />
        </span>
      </div>
    </div>
  );
}
