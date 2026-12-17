"use client";

import { useState } from "react";
import { Camera, ClipboardCheck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import type { EstadoInspeccion, Inspeccion as TInspeccion, OrdenTrabajo } from "@/lib/types";
import { Button, Card, CardHeader, Input, Modal, cn } from "@/components/ui";

export const SISTEMAS = [
  "Frenos", "Suspensión", "Dirección", "Llantas", "Luces", "Batería",
  "Aceite y filtros", "Refrigerante", "Correas y mangueras", "Escape", "Plumas limpiaparabrisas", "Aire acondicionado",
];

export const SEMAFORO: Record<EstadoInspeccion, { label: string; clase: string; punto: string }> = {
  bueno: { label: "Bien", clase: "bg-ok-soft text-ok border-ok/30", punto: "bg-ok" },
  revisar: { label: "Revisar pronto", clase: "bg-warn-soft text-warn border-warn/30", punto: "bg-signal" },
  deficiente: { label: "Deficiente", clase: "bg-bad-soft text-bad border-bad/30", punto: "bg-bad" },
  requiere_reparacion: { label: "Reparar ya", clase: "bg-bad-soft text-bad border-bad/30", punto: "bg-bad" },
};

const CICLO: EstadoInspeccion[] = ["bueno", "revisar", "requiere_reparacion"];

type Punto = { sistema: string; estado: EstadoInspeccion; observacion: string; foto_url: string | null; foto_vista?: string };

/** Inspección multipunto en semáforo: un toque cambia verde → ámbar → rojo. El cliente la ve en su enlace. */
export default function InspeccionPanel({ orden, onCambio }: { orden: OrdenTrabajo; onCambio: (o: OrdenTrabajo) => void }) {
  const toast = useToast();
  const ultima: TInspeccion | undefined = orden.inspecciones?.[orden.inspecciones.length - 1];
  const [abierto, setAbierto] = useState(false);
  const [puntos, setPuntos] = useState<Punto[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [subiendo, setSubiendo] = useState<number | null>(null);

  function abrir() {
    const previos = new Map(ultima?.detalles.map((d) => [d.sistema, d]) ?? []);
    setPuntos(
      SISTEMAS.map((s) => {
        const p = previos.get(s);
        return { sistema: s, estado: p?.estado ?? "bueno", observacion: p?.observacion ?? "", foto_url: null, foto_vista: p?.foto_url ?? undefined };
      }),
    );
    setAbierto(true);
  }

  async function foto(i: number, archivo: File) {
    setSubiendo(i);
    try {
      const fd = new FormData();
      fd.append("foto", archivo);
      const r = await api.postForm<{ referencia: string; url: string }>(`/api/ordenes/${orden.id}/archivo`, fd);
      setPuntos((ps) => ps.map((p, j) => (j === i ? { ...p, foto_url: r.referencia, foto_vista: r.url } : p)));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo subir la foto.");
    } finally {
      setSubiendo(null);
    }
  }

  async function guardar() {
    setGuardando(true);
    try {
      await api.post(`/api/ordenes/${orden.id}/inspeccion`, {
        detalles: puntos.map((p) => ({ sistema: p.sistema, estado: p.estado, observacion: p.observacion || null, foto_url: p.foto_url })),
      });
      onCambio(await api.get<OrdenTrabajo>(`/api/ordenes/${orden.id}`));
      setAbierto(false);
      toast.ok("Inspección guardada. El cliente la verá en su enlace de seguimiento.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar la inspección.");
    } finally {
      setGuardando(false);
    }
  }

  const conteo = (e: EstadoInspeccion[]) => ultima?.detalles.filter((d) => e.includes(d.estado)).length ?? 0;

  return (
    <Card>
      <CardHeader
        title="Inspección multipunto"
        description="Semáforo del estado general del vehículo"
        action={
          <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={abrir}>
            {ultima ? "Actualizar" : "Inspeccionar"}
          </Button>
        }
      />
      <div className="p-5">
        {!ultima ? (
          <p className="text-[0.93rem] text-ink-3">Aún no se inspecciona. Toma 2 minutos y genera confianza: el cliente ve cada punto con fotos.</p>
        ) : (
          <>
            <div className="mb-4 flex gap-2">
              {[
                ["bg-ok", conteo(["bueno"]), "bien"],
                ["bg-signal", conteo(["revisar"]), "revisar"],
                ["bg-bad", conteo(["deficiente", "requiere_reparacion"]), "reparar"],
              ].map(([c, n, l]) => (
                <div key={l as string} className="flex-1 rounded-lg bg-raised px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className={cn("size-2.5 rounded-full", c as string)} />
                    <span className="font-display text-2xl font-semibold">{n as number}</span>
                  </div>
                  <p className="text-[0.8rem] text-ink-3">{l as string}</p>
                </div>
              ))}
            </div>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {ultima.detalles.map((d) => (
                <li key={d.id} className="flex items-center gap-2 text-[0.93rem]">
                  <span className={cn("size-2.5 shrink-0 rounded-full", SEMAFORO[d.estado].punto)} />
                  <span className="truncate">{d.sistema}</span>
                  {d.observacion && <span className="truncate text-ink-3">· {d.observacion}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Modal open={abierto} onClose={() => setAbierto(false)} title="Inspección multipunto" description="Toca el estado para cambiarlo" width="max-w-2xl">
        <ul className="divide-y divide-line">
          {puntos.map((p, i) => (
            <li key={p.sistema} className="grid gap-2 py-2.5 sm:grid-cols-[10rem_9.5rem_1fr_auto] sm:items-center">
              <span className="font-semibold">{p.sistema}</span>
              <button
                type="button"
                onClick={() => setPuntos((ps) => ps.map((x, j) => (j === i ? { ...x, estado: CICLO[(CICLO.indexOf(x.estado) + 1) % CICLO.length] } : x)))}
                className={cn("flex items-center gap-2 rounded-full border px-3 py-1.5 text-[0.87rem] font-semibold transition-colors", SEMAFORO[p.estado].clase)}
              >
                <span className={cn("size-2.5 rounded-full", SEMAFORO[p.estado].punto)} />
                {SEMAFORO[p.estado].label}
              </button>
              <Input
                value={p.observacion}
                onChange={(e) => setPuntos((ps) => ps.map((x, j) => (j === i ? { ...x, observacion: e.target.value } : x)))}
                placeholder="Observación (opcional)"
                className="h-9"
              />
              <label className={cn("grid size-9 cursor-pointer place-items-center overflow-hidden rounded-lg border border-line-strong text-ink-3 hover:bg-raised", subiendo === i && "animate-pulse")} title="Foto">
                {p.foto_vista ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.foto_vista} alt="" className="size-full object-cover" />
                ) : (
                  <Camera className="size-4" />
                )}
                <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => e.target.files?.[0] && foto(i, e.target.files[0])} />
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setAbierto(false)}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={guardando || subiendo !== null}>
            {guardando ? "Guardando…" : "Guardar inspección"}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}
