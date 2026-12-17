"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { api } from "@/lib/api";
import { formatoFechaHora } from "@/lib/format";
import type { Notificacion } from "@/lib/types";
import { cn } from "@/components/ui";

/** Campana con los avisos del usuario; se consulta cada 30 s y al volver a la pestaña. */
export default function NotificationBell() {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [items, setItems] = useState<Notificacion[]>([]);
  const [sinLeer, setSinLeer] = useState(0);
  const [pulso, setPulso] = useState(false);
  const previo = useRef(0);
  const caja = useRef<HTMLDivElement>(null);

  const cargar = useCallback(() => {
    api
      .get<{ sin_leer: number; items: Notificacion[] }>("/api/notificaciones")
      .then((b) => {
        if (b.sin_leer > previo.current) {
          setPulso(true);
          window.setTimeout(() => setPulso(false), 1200);
        }
        previo.current = b.sin_leer;
        setSinLeer(b.sin_leer);
        setItems(b.items);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    cargar();
    const t = window.setInterval(cargar, 30_000);
    const visible = () => document.visibilityState === "visible" && cargar();
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [cargar]);

  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: MouseEvent) => caja.current && !caja.current.contains(e.target as Node) && setAbierta(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAbierta(false);
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierta]);

  async function abrir(n: Notificacion) {
    setAbierta(false);
    if (!n.leida_en) {
      await api.post(`/api/notificaciones/${n.id}/leer`).catch(() => {});
      cargar();
    }
    if (n.enlace) router.push(n.enlace);
  }

  async function leerTodas() {
    await api.post("/api/notificaciones/leer-todas").catch(() => {});
    cargar();
  }

  return (
    <div className="relative" ref={caja}>
      <button
        onClick={() => setAbierta((a) => !a)}
        aria-label={sinLeer ? `Notificaciones: ${sinLeer} sin leer` : "Notificaciones"}
        aria-expanded={abierta}
        className="relative rounded-lg p-2 text-ink-2 hover:bg-raised hover:text-ink"
      >
        <Bell className={cn("size-[1.15rem]", pulso && "animate-bounce")} />
        {sinLeer > 0 && (
          <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-bad px-1 text-[0.65rem] leading-4 font-bold text-white">
            {sinLeer > 9 ? "9+" : sinLeer}
          </span>
        )}
      </button>
      {abierta && (
        <div className="dialog-in absolute right-0 z-50 mt-2 w-[min(23rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">Notificaciones</p>
            {sinLeer > 0 && (
              <button onClick={leerTodas} className="flex items-center gap-1 text-[0.8rem] font-semibold text-brand-text hover:underline">
                <CheckCheck className="size-3.5" /> Marcar todas
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto">
            {items.length === 0 && <li className="px-4 py-10 text-center text-[0.93rem] text-ink-3">Todo al día.</li>}
            {items.map((n) => (
              <li key={n.id}>
                <button onClick={() => abrir(n)} className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-raised", !n.leida_en && "bg-brand-soft/40")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.leida_en ? "bg-transparent" : "bg-brand")} />
                  <span className="min-w-0">
                    <span className="block text-[0.93rem] font-semibold text-ink">{n.titulo}</span>
                    {n.mensaje && <span className="line-clamp-2 block text-[0.87rem] text-ink-3">{n.mensaje}</span>}
                    <span className="mt-0.5 block text-[0.75rem] text-ink-3">{formatoFechaHora(n.creado_en)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
