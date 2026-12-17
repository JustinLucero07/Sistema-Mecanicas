"use client";

import { useEffect, useState } from "react";
import { Pause, Play, Timer } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import type { OrdenTrabajo } from "@/lib/types";
import { Button, Card, cn } from "@/components/ui";

export function formatoDuracion(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = Math.floor(segundos % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Tiempo real trabajado en la orden. Corre en vivo mientras alguien lo tenga iniciado. */
export default function Cronometro({ orden, onCambio, cerrada }: { orden: OrdenTrabajo; onCambio: (o: OrdenTrabajo) => void; cerrada: boolean }) {
  const toast = useToast();
  const [ahora, setAhora] = useState(() => Date.now());
  const [ocupado, setOcupado] = useState(false);
  const activo = !!orden.cronometro_activo;

  useEffect(() => {
    if (!activo) return;
    const t = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [activo]);

  const tramos = orden.registros_tiempo ?? [];
  const segundos = tramos.length
    ? tramos.reduce((t, r) => t + Math.max(0, ((r.fin ? new Date(r.fin).getTime() : ahora) - new Date(r.inicio).getTime()) / 1000), 0)
    : orden.segundos_trabajados ?? 0;

  async function alternar() {
    setOcupado(true);
    try {
      onCambio(await api.post<OrdenTrabajo>(`/api/ordenes/${orden.id}/cronometro/${activo ? "pausar" : "iniciar"}`));
      toast.ok(activo ? "Cronómetro en pausa." : "Cronómetro iniciado. Se pausa solo al pasar a control de calidad.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo cambiar el cronómetro.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Card className={cn("flex items-center gap-4 p-4 transition-colors", activo && "border-brand bg-brand-soft")}>
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", activo ? "bg-brand text-brand-ink" : "bg-raised text-ink-3")}>
        <Timer className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.8rem] font-semibold text-ink-3">{activo ? "Trabajando ahora" : "Tiempo trabajado"}</p>
        <p className="font-display text-3xl leading-none font-semibold tabular-nums" aria-live="off">
          {formatoDuracion(segundos)}
        </p>
      </div>
      {!cerrada && (
        <Button variant={activo ? "secondary" : "primary"} icon={activo ? Pause : Play} disabled={ocupado} onClick={alternar}>
          {activo ? "Pausar" : "Iniciar"}
        </Button>
      )}
    </Card>
  );
}
