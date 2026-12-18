"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { formatoMoneda } from "@/lib/format";
import SaludGauge, { type NivelSalud } from "@/components/SaludGauge";
import { Card, cn } from "@/components/ui";

interface Salud {
  puntaje: number;
  nivel: NivelSalud;
  factores: { texto: string; impacto: number; tono: "ok" | "warn" | "bad" | "info" }[];
  pendientes: { id: number; descripcion: string; subtotal: number; orden: string | null }[];
}

const ICONO = { ok: CheckCircle2, warn: AlertTriangle, bad: XCircle, info: Info };
const COLOR = { ok: "text-ok", warn: "text-warn", bad: "text-bad", info: "text-info" };

/** Puntaje de salud: inspección, trabajos pendientes y mantenimiento en un solo número. */
export default function SaludVehiculo({ vehiculoId }: { vehiculoId: number }) {
  const [s, setS] = useState<Salud | null>(null);
  useEffect(() => {
    api.get<Salud>(`/api/taller/salud/${vehiculoId}`).then(setS).catch(() => {});
  }, [vehiculoId]);
  if (!s) return null;
  return (
    <Card className="grid items-center gap-5 p-5 sm:grid-cols-[auto_1fr]">
      <SaludGauge puntaje={s.puntaje} nivel={s.nivel} className="mx-auto" />
      <div>
        <h2 className="font-display text-xl font-semibold">Salud del vehículo</h2>
        <ul className="mt-2 space-y-1.5">
          {s.factores.map((f, i) => {
            const Icono = ICONO[f.tono];
            return (
              <li key={i} className="rise flex items-start gap-2 text-[0.93rem]" style={{ animationDelay: `${i * 70}ms` }}>
                <Icono className={cn("mt-0.5 size-4 shrink-0", COLOR[f.tono])} aria-hidden />
                <span className="flex-1 text-ink-2">{f.texto}</span>
                {f.impacto !== 0 && <span className="font-semibold text-ink-3 tabular-nums">{f.impacto}</span>}
              </li>
            );
          })}
        </ul>
        {s.pendientes.length > 0 && (
          <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-[0.87rem] text-warn">
            Pendiente de aprobar: {s.pendientes.map((p) => p.descripcion).join(", ")} ·{" "}
            <b>{formatoMoneda(s.pendientes.reduce((t, p) => t + p.subtotal, 0))}</b>
          </p>
        )}
      </div>
    </Card>
  );
}
