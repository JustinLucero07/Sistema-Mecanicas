"use client";

import { useEffect, useState } from "react";
import { cn } from "@/components/ui";

const NIVELES = {
  excelente: { label: "Excelente", color: "var(--ok)" },
  bueno: { label: "Bueno", color: "#3db5ac" },
  atencion: { label: "Necesita atención", color: "var(--signal)" },
  critico: { label: "Crítico", color: "var(--bad)" },
} as const;

export type NivelSalud = keyof typeof NIVELES;

/** Anillo animado con el puntaje de salud del vehículo (0-100). */
export default function SaludGauge({ puntaje, nivel, tam = 148, className }: { puntaje: number; nivel: NivelSalud; tam?: number; className?: string }) {
  const [mostrado, setMostrado] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setMostrado(puntaje), 80);
    return () => window.clearTimeout(t);
  }, [puntaje]);
  const r = 54;
  const largo = 2 * Math.PI * r * 0.75; // arco de 270°
  const n = NIVELES[nivel] ?? NIVELES.bueno;
  return (
    <div className={cn("relative inline-grid place-items-center", className)} style={{ width: tam, height: tam }} role="img" aria-label={`Salud del vehículo: ${puntaje} de 100, ${n.label}`}>
      <svg viewBox="0 0 128 128" className="absolute inset-0 -rotate-[225deg]">
        <circle cx="64" cy="64" r={r} fill="none" stroke="var(--line)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${largo} 999`} />
        <circle
          cx="64"
          cy="64"
          r={r}
          fill="none"
          stroke={n.color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(largo * mostrado) / 100} 999`}
          style={{ transition: "stroke-dasharray 1.1s cubic-bezier(0.2,0.8,0.2,1)", filter: `drop-shadow(0 0 6px ${n.color})` }}
        />
      </svg>
      <div className="text-center">
        <p className="font-display text-[2.6em] leading-none font-semibold tabular-nums" style={{ fontSize: tam / 3.6 }}>
          {Math.round(mostrado)}
        </p>
        <p className="mt-0.5 text-[0.75rem] font-semibold" style={{ color: n.color }}>
          {n.label}
        </p>
      </div>
    </div>
  );
}
