"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Eye, Timer } from "lucide-react";
import { estadoOrden, nombreCliente, nombreVehiculo } from "@/lib/format";
import type { EstadoOrden, OrdenTrabajo } from "@/lib/types";
import { Badge, Plate, cn } from "@/components/ui";

export const COLUMNAS: { titulo: string; estados: string[]; destino: EstadoOrden }[] = [
  { titulo: "Recepción y diagnóstico", estados: ["recepcion", "diagnostico", "esperando_aprobacion", "pendiente"], destino: "diagnostico" },
  { titulo: "En reparación", estados: ["en_reparacion", "esperando_repuestos", "en_proceso"], destino: "en_reparacion" },
  { titulo: "Control de calidad", estados: ["control_calidad"], destino: "control_calidad" },
  { titulo: "Listo para entregar", estados: ["listo_para_entregar", "completado"], destino: "listo_para_entregar" },
];

// Solo estos estados se muestran en la tarjeta: son los que bloquean el trabajo.
const EN_ESPERA = ["esperando_aprobacion", "esperando_repuestos"];

export function diasEnTaller(fechaIngreso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(fechaIngreso).getTime()) / 86_400_000));
}

function textoDias(dias: number): string {
  if (dias <= 0) return "Ingresó hoy";
  return dias === 1 ? "1 día" : `${dias} días`;
}

/** Barra lateral de urgencia: verde < 2 días, ámbar 2–4, rojo 5 o más. */
export function colorDias(dias: number): string {
  return dias >= 5 ? "bg-bad" : dias >= 2 ? "bg-signal" : "bg-ok";
}

export default function WorkshopBoard({
  ordenes,
  onMover,
  tv = false,
}: {
  ordenes: OrdenTrabajo[];
  onMover?: (orden: OrdenTrabajo, estado: EstadoOrden) => void;
  tv?: boolean;
}) {
  const [arrastrando, setArrastrando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);

  return (
    <div className={cn("grid gap-4 md:grid-cols-2 xl:grid-cols-4", tv && "!grid-cols-4 gap-5")}>
      {COLUMNAS.map((columna, ci) => {
        const items = ordenes.filter((o) => columna.estados.includes(o.estado));
        const destinoValido = arrastrando !== null && !items.some((o) => o.id === arrastrando);
        return (
          <section
            key={columna.titulo}
            onDragOver={(e) => {
              if (!onMover || !destinoValido) return;
              e.preventDefault();
              setSobre(ci);
            }}
            onDragLeave={() => setSobre((s) => (s === ci ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              const orden = ordenes.find((o) => o.id === arrastrando);
              setSobre(null);
              setArrastrando(null);
              if (orden && onMover && destinoValido) onMover(orden, columna.destino);
            }}
            className={cn(
              "flex flex-col rounded-xl bg-raised p-2.5 transition-[background,box-shadow]",
              sobre === ci && "bg-brand-soft ring-2 ring-brand ring-inset",
              tv && "bg-white/5 p-3",
            )}
          >
            <header className="flex items-baseline justify-between px-2 pt-1.5 pb-3">
              <h3 className={cn("font-semibold text-ink", tv && "font-display text-2xl text-white")}>{columna.titulo}</h3>
              <span className={cn("font-display text-xl font-semibold text-ink-3", tv && "text-4xl text-white/60")}>{items.length}</span>
            </header>

            <div className="flex flex-col gap-2">
              {items.map((orden, i) => {
                const dias = diasEnTaller(orden.fecha_ingreso);
                return (
                  <Link
                    key={orden.id}
                    href={`/ordenes/${orden.id}`}
                    draggable={!!onMover}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      setArrastrando(orden.id);
                    }}
                    onDragEnd={() => {
                      setArrastrando(null);
                      setSobre(null);
                    }}
                    style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
                    className={cn(
                      "rise group relative overflow-hidden rounded-lg border border-line bg-surface p-3 pl-4 transition-[border-color,box-shadow,transform] hover:border-brand hover:shadow-card",
                      onMover && "cursor-grab active:cursor-grabbing",
                      arrastrando === orden.id && "dragging",
                      tv && "border-white/10 bg-white/[0.07] p-4 pl-5 text-white",
                    )}
                  >
                    <span className={cn("absolute inset-y-0 left-0 w-1", colorDias(dias))} aria-hidden />
                    <div className="flex items-start justify-between gap-2">
                      <Plate placa={orden.vehiculo?.placa ?? "—"} size={tv ? "md" : "sm"} />
                      <span className={cn("flex items-center gap-1 text-[0.8rem] text-ink-3", tv && "text-base text-white/60")}>
                        {orden.cronometro_activo && <Timer className="size-3.5 animate-pulse text-brand-text" aria-label="Cronómetro corriendo" />}
                        {orden.numero_orden ?? `OT-${orden.id}`}
                      </span>
                    </div>
                    <p className={cn("mt-2.5 truncate font-semibold text-ink", tv && "text-xl text-white")}>{nombreVehiculo(orden.vehiculo)}</p>
                    {!tv && <p className="truncate text-[0.87rem] text-ink-3">{nombreCliente(orden.cliente ?? orden.vehiculo?.cliente)}</p>}
                    <div className={cn("mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[0.8rem] text-ink-3", tv && "text-base text-white/70")}>
                      {EN_ESPERA.includes(orden.estado) && <Badge tone={estadoOrden(orden.estado).tono}>{estadoOrden(orden.estado).label}</Badge>}
                      {orden.cotizacion_estado === "vista" && (
                        <span className="flex items-center gap-1 text-warn">
                          <Eye className="size-3.5" /> Lo vio
                        </span>
                      )}
                      {orden.cotizacion_estado === "aprobada" && orden.estado !== "listo_para_entregar" && (
                        <span className="flex items-center gap-1 text-ok">
                          <CheckCircle2 className="size-3.5" /> Aprobado
                        </span>
                      )}
                      <span>{orden.mecanico?.nombre?.split(" ")[0] ?? "Sin mecánico"}</span>
                      <span aria-hidden>·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="size-3" aria-hidden /> {textoDias(dias)}
                      </span>
                    </div>
                  </Link>
                );
              })}
              {items.length === 0 && (
                <p className={cn("rounded-lg border border-dashed border-line px-3 py-6 text-center text-[0.87rem] text-ink-3", tv && "border-white/15 text-white/40")}>
                  {arrastrando !== null ? "Suelta aquí" : "Ningún vehículo aquí."}
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
