"use client";

import { useState } from "react";
import { cn } from "@/components/ui";

export type TipoDano = "rayon" | "golpe" | "abolladura" | "roto";
export interface MarcaDano {
  x: number; // 0..100 dentro de la silueta
  y: number;
  vista: "superior";
  tipo: TipoDano;
  nota?: string;
}

export const TIPOS_DANO: Record<TipoDano, { label: string; color: string; letra: string }> = {
  rayon: { label: "Rayón", color: "#e8a317", letra: "R" },
  golpe: { label: "Golpe", color: "#b1301e", letra: "G" },
  abolladura: { label: "Abolladura", color: "#2a5aa3", letra: "A" },
  roto: { label: "Roto / faltante", color: "#7c3aed", letra: "X" },
};

export function leerDanos(json: string | null | undefined): MarcaDano[] {
  if (!json) return [];
  try {
    const datos = JSON.parse(json);
    return Array.isArray(datos) ? datos : [];
  } catch {
    return [];
  }
}

/** Silueta del auto vista desde arriba, con el frente hacia arriba. */
function Silueta() {
  return (
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M60 18 C60 8 140 8 140 18 L150 70 L152 230 C152 252 140 262 100 262 C60 262 48 252 48 230 L50 70 Z" />
      <path d="M64 78 C80 68 120 68 136 78 L132 112 C112 106 88 106 68 112 Z" opacity="0.7" />
      <path d="M68 190 C88 196 112 196 132 190 L136 222 C120 230 80 230 64 222 Z" opacity="0.7" />
      <path d="M68 112 L68 190 M132 112 L132 190" opacity="0.5" />
      <path d="M48 86 L36 80 L36 92 Z M152 86 L164 80 L164 92 Z" opacity="0.8" />
      <rect x="38" y="44" width="10" height="34" rx="4" opacity="0.6" />
      <rect x="152" y="44" width="10" height="34" rx="4" opacity="0.6" />
      <rect x="38" y="196" width="10" height="34" rx="4" opacity="0.6" />
      <rect x="152" y="196" width="10" height="34" rx="4" opacity="0.6" />
      <text x="100" y="38" textAnchor="middle" fontSize="9" fill="currentColor" stroke="none" opacity="0.55">FRENTE</text>
      <text x="100" y="252" textAnchor="middle" fontSize="9" fill="currentColor" stroke="none" opacity="0.55">ATRÁS</text>
    </g>
  );
}

/**
 * Croquis de daños: un toque marca un daño en la carrocería; tocar una marca la quita.
 * Protege al taller ante reclamos sobre el estado en que llegó el vehículo.
 */
export default function DamageMap({
  marcas,
  onChange,
  soloLectura,
  className,
}: {
  marcas: MarcaDano[];
  onChange?: (m: MarcaDano[]) => void;
  soloLectura?: boolean;
  className?: string;
}) {
  const [tipo, setTipo] = useState<TipoDano>("rayon");

  function marcar(e: React.MouseEvent<SVGSVGElement>) {
    if (soloLectura || !onChange) return;
    const svg = e.currentTarget;
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    onChange([...marcas, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, vista: "superior", tipo }]);
  }

  return (
    <div className={cn("flex flex-col items-center gap-3 sm:flex-row sm:items-start", className)}>
      <svg
        viewBox="0 0 200 270"
        onClick={marcar}
        className={cn("h-64 w-auto shrink-0 text-ink-3", !soloLectura && "cursor-crosshair")}
        role="img"
        aria-label={`Croquis del vehículo con ${marcas.length} daño(s) marcados`}
      >
        <Silueta />
        {marcas.map((m, i) => {
          const t = TIPOS_DANO[m.tipo] ?? TIPOS_DANO.golpe;
          return (
            <g
              key={i}
              transform={`translate(${(m.x / 100) * 200} ${(m.y / 100) * 270})`}
              onClick={(e) => {
                if (soloLectura || !onChange) return;
                e.stopPropagation();
                onChange(marcas.filter((_, j) => j !== i));
              }}
              className={cn(!soloLectura && "cursor-pointer")}
            >
              <circle r="8" fill={t.color} stroke="#fff" strokeWidth="1.5" />
              <text textAnchor="middle" dy="3.2" fontSize="9" fontWeight="700" fill="#fff">
                {t.letra}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="w-full space-y-2">
        {!soloLectura && (
          <>
            <p className="text-[0.87rem] text-ink-3">Elige el tipo y toca el lugar en el auto. Toca una marca para quitarla.</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(TIPOS_DANO) as TipoDano[]).map((k) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => setTipo(k)}
                  aria-pressed={tipo === k}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.87rem] font-semibold transition-colors",
                    tipo === k ? "border-ink bg-ink text-canvas" : "border-line-strong text-ink-2 hover:bg-raised",
                  )}
                >
                  <span className="size-2.5 rounded-full" style={{ background: TIPOS_DANO[k].color }} />
                  {TIPOS_DANO[k].label}
                </button>
              ))}
            </div>
          </>
        )}
        {marcas.length === 0 ? (
          <p className="text-[0.93rem] text-ink-3">{soloLectura ? "Sin daños marcados al ingresar." : "Sin daños marcados."}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {(Object.keys(TIPOS_DANO) as TipoDano[])
              .map((k) => [k, marcas.filter((m) => m.tipo === k).length] as const)
              .filter(([, n]) => n > 0)
              .map(([k, n]) => (
                <li key={k} className="flex items-center gap-1.5 rounded-md bg-raised px-2 py-0.5 text-[0.87rem] text-ink-2">
                  <span className="size-2.5 rounded-full" style={{ background: TIPOS_DANO[k].color }} />
                  {n} {TIPOS_DANO[k].label.toLowerCase()}
                  {n > 1 && k !== "roto" ? "s" : ""}
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}
