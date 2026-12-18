"use client";

import { useEffect, useState } from "react";
import { ArrowDown, History, PackagePlus, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoMoneda } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { OrdenTrabajo } from "@/lib/types";
import { Button, Card } from "@/components/ui";

interface Pendiente {
  id: number;
  descripcion: string;
  subtotal: number;
  orden: string | null;
}
interface Paquete {
  id: number;
  nombre: string;
  descripcion: string | null;
  total: number;
  items: unknown[];
  activo: boolean;
}

/** Trabajos que el cliente dejó pendientes antes, y paquetes de servicio de un toque. */
export default function AgregarRapido({ orden, onCambio }: { orden: OrdenTrabajo; onCambio: (o: OrdenTrabajo) => void }) {
  const toast = useToast();
  const [pendientes, setPendientes] = useState<Pendiente[]>([]);
  const [paquetes, setPaquetes] = useState<Paquete[]>([]);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    api
      .get<{ pendientes: Pendiente[] }>(`/api/taller/salud/${orden.vehiculo_id}`)
      .then((s) => setPendientes(s.pendientes))
      .catch(() => {});
    api
      .get<Paquete[]>("/api/taller/paquetes")
      .then((p) => setPaquetes(p.filter((x) => x.activo)))
      .catch(() => {});
  }, [orden.vehiculo_id]);

  async function hacer(ruta: string, msg: string, alTerminar?: () => void) {
    setOcupado(true);
    try {
      onCambio(await api.post<OrdenTrabajo>(ruta));
      alTerminar?.();
      toast.ok(msg);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo agregar.");
    } finally {
      setOcupado(false);
    }
  }

  if (pendientes.length === 0 && paquetes.length === 0) return null;

  return (
    <div id="pendientes" className="scroll-mt-24">
      <Card className="overflow-hidden">
        {pendientes.length > 0 && (
          <div className="border-b border-line bg-warn-soft/60 p-4">
            <p className="flex items-center gap-2 font-semibold text-warn">
              <History className="size-4" /> Quedó pendiente de visitas anteriores
            </p>
            <p className="mt-0.5 text-[0.87rem] text-ink-2">El cliente no lo aprobó la última vez. Es buen momento para ofrecerlo de nuevo.</p>
            <ul className="mt-3 space-y-2">
              {pendientes.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.descripcion}</span>
                    <span className="text-[0.8rem] text-ink-3">Rechazado en {p.orden}</span>
                  </span>
                  <span className="font-semibold">{formatoMoneda(p.subtotal)}</span>
                  <Button
                    size="sm"
                    icon={Plus}
                    disabled={ocupado}
                    onClick={() =>
                      hacer(`/api/ordenes/${orden.id}/retomar-pendiente/${p.id}`, `“${p.descripcion}” agregado.`, () =>
                        setPendientes((xs) => xs.filter((x) => x.id !== p.id)),
                      )
                    }
                  >
                    Agregar
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {paquetes.length > 0 && (
          <div className="p-4">
            <p className="mb-2 flex items-center gap-2 text-[0.87rem] font-semibold text-ink-2">
              <PackagePlus className="size-4" /> Paquetes de servicio
            </p>
            <div className="flex flex-wrap gap-2">
              {paquetes.map((p) => (
                <button
                  key={p.id}
                  disabled={ocupado}
                  onClick={() => hacer(`/api/ordenes/${orden.id}/paquete/${p.id}`, `Paquete “${p.nombre}” agregado.`)}
                  title={p.descripcion ?? undefined}
                  className="group flex items-center gap-2 rounded-full border border-line-strong bg-surface py-1.5 pr-3 pl-1.5 text-[0.93rem] transition-all hover:-translate-y-0.5 hover:border-brand hover:shadow-card disabled:opacity-50"
                >
                  <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-brand-text transition-transform group-hover:rotate-90">
                    <Plus className="size-3.5" />
                  </span>
                  <span className="font-semibold">{p.nombre}</span>
                  <span className="text-ink-3">{formatoMoneda(p.total)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Aviso arriba de la orden: lo pendiente de la visita anterior es lo primero que ve recepción. */
export function AvisoPendientes({ orden }: { orden: OrdenTrabajo }) {
  const [pendientes, setPendientes] = useState<Pendiente[]>([]);
  const lineas = orden.detalles.length;

  useEffect(() => {
    api
      .get<{ pendientes: Pendiente[] }>(`/api/taller/salud/${orden.vehiculo_id}`)
      .then((s) => setPendientes(s.pendientes))
      .catch(() => {});
  }, [orden.vehiculo_id, lineas]);

  if (pendientes.length === 0) return null;
  const total = pendientes.reduce((t, p) => t + p.subtotal, 0);
  const nombre = orden.cliente?.nombre?.split(" ")[0] ?? "El cliente";

  return (
    <button
      type="button"
      onClick={() => document.getElementById("pendientes")?.scrollIntoView({ behavior: "smooth" })}
      className="flex w-full items-center gap-3 rounded-xl border border-warn/30 bg-warn-soft/70 px-4 py-3 text-left transition-colors hover:bg-warn-soft"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn/15 text-warn">
        <History className="size-[1.1rem]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">
          {nombre} dejó {formatoMoneda(total)} pendientes de la visita anterior
        </span>
        <span className="block truncate text-[0.87rem] text-ink-2">{pendientes.map((p) => p.descripcion).join(" · ")}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[0.87rem] font-semibold text-warn">
        Ofrecer <ArrowDown className="size-4" />
      </span>
    </button>
  );
}
