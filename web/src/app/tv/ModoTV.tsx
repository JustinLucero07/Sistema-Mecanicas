"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Maximize, Timer, Wrench } from "lucide-react";
import { api } from "@/lib/api";
import { conSucursal } from "@/lib/sucursal";
import type { OrdenTrabajo } from "@/lib/types";
import WorkshopBoard, { diasEnTaller } from "@/components/WorkshopBoard";
import CountUp from "@/components/CountUp";
import { Plate } from "@/components/ui";

const CERRADAS = ["entregado", "cancelado"];

/** Pantalla para la pared del taller: letra grande, sin menús, se actualiza sola. */
export default function ModoTV() {
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[] | null>(null);
  const [taller, setTaller] = useState<string>("");
  const [ahora, setAhora] = useState<Date | null>(null);
  const [sinSesion, setSinSesion] = useState(false);
  const [ranking, setRanking] = useState<{ mecanico_id: number; nombre: string; horas: number; ordenes_entregadas: number; calificacion_promedio: number | null }[]>([]);

  const cargar = useCallback(() => {
    if (!localStorage.getItem("token")) {
      setSinSesion(true);
      return;
    }
    api.get<OrdenTrabajo[]>(conSucursal("/api/ordenes?abiertas=true")).then((o) => setOrdenes(o.filter((x) => !CERRADAS.includes(x.estado)))).catch(() => {});
    api.get<{ nombre: string }>("/api/taller/organizacion").then((o) => setTaller(o.nombre)).catch(() => {});
    // Solo administración y finanzas pueden ver la productividad; si no, el ranking no aparece.
    api.get<typeof ranking>("/api/reportes/productividad?dias=30").then((r) => setRanking(r.filter((x) => x.horas > 0 || x.ordenes_entregadas > 0).slice(0, 3))).catch(() => {});
  }, []);

  useEffect(() => {
    const inicial = window.setTimeout(() => {
      cargar();
      setAhora(new Date());
    }, 0);
    const datos = window.setInterval(cargar, 30_000);
    const reloj = window.setInterval(() => setAhora(new Date()), 1000);
    return () => {
      window.clearTimeout(inicial);
      window.clearInterval(datos);
      window.clearInterval(reloj);
    };
  }, [cargar]);

  if (sinSesion) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#071214] text-white">
        <div className="text-center">
          <p className="font-display text-4xl">Inicia sesión en este navegador para ver el taller.</p>
          <Link href="/login" className="mt-4 inline-block text-xl text-teal-300 underline">
            Ir al login
          </Link>
        </div>
      </main>
    );
  }

  const lista = ordenes ?? [];
  const trabajando = lista.filter((o) => o.cronometro_activo && o.mecanico);
  const listos = lista.filter((o) => ["listo_para_entregar", "completado"].includes(o.estado)).length;
  const demorados = lista.filter((o) => diasEnTaller(o.fecha_ingreso) >= 5).length;

  return (
    <main className="dark blueprint min-h-screen bg-[#071214] p-6 text-white xl:p-8">
      <header className="mb-6 flex items-center gap-6">
        <span className="grid size-14 place-items-center rounded-2xl bg-teal-500/20 text-teal-300">
          <Wrench className="size-7" />
        </span>
        <div>
          <p className="font-display text-4xl font-semibold tracking-tight">{taller || "Taller"}</p>
          <p className="flex items-center gap-2 text-lg text-white/60">
            <span className="live-dot size-2.5 rounded-full bg-emerald-400" /> En vivo ·{" "}
            {ahora?.toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-8">
          {[
            ["En taller", lista.length],
            ["Listos", listos],
            ["Más de 5 días", demorados],
          ].map(([l, v]) => (
            <div key={l as string} className="text-right">
              <p className="font-display text-5xl leading-none font-semibold">
                <CountUp valor={v as number} />
              </p>
              <p className="text-white/50">{l as string}</p>
            </div>
          ))}
          <p className="font-display text-7xl leading-none font-semibold tabular-nums">
            {ahora?.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" }) ?? "--:--"}
          </p>
          <button
            onClick={() => document.documentElement.requestFullscreen?.()}
            className="rounded-xl p-3 text-white/50 hover:bg-white/10 hover:text-white"
            aria-label="Pantalla completa"
          >
            <Maximize className="size-6" />
          </button>
        </div>
      </header>

      {ranking.length > 0 && (
        <section className="mb-6 flex flex-wrap items-stretch gap-3">
          <div className="flex items-center rounded-2xl bg-white/5 px-5 font-display text-2xl font-semibold text-white/70">Ranking del mes</div>
          {ranking.map((m, i) => (
            <div key={m.mecanico_id} className="rise flex items-center gap-3 rounded-2xl bg-white/[0.07] py-2.5 pr-6 pl-3 ring-1 ring-white/10" style={{ animationDelay: `${i * 120}ms` }}>
              <span className="text-4xl" aria-hidden>{["🥇", "🥈", "🥉"][i]}</span>
              <div>
                <p className="text-xl font-semibold">{m.nombre.split(" ")[0]}</p>
                <p className="text-white/60">
                  {m.horas} h · {m.ordenes_entregadas} entregados{m.calificacion_promedio ? ` · ${m.calificacion_promedio}★` : ""}
                </p>
              </div>
            </div>
          ))}
        </section>
      )}

      {trabajando.length > 0 && (
        <section className="mb-6 flex flex-wrap gap-3">
          {trabajando.map((o) => (
            <div key={o.id} className="flex items-center gap-3 rounded-2xl bg-teal-500/15 py-2 pr-5 pl-2 ring-1 ring-teal-400/30">
              <span className="grid size-10 place-items-center rounded-full bg-teal-400 font-bold text-[#071214]">
                {o.mecanico!.nombre.slice(0, 1)}
              </span>
              <div>
                <p className="font-semibold">{o.mecanico!.nombre.split(" ")[0]}</p>
                <p className="flex items-center gap-1 text-sm text-teal-200">
                  <Timer className="size-3.5 animate-pulse" /> trabajando en
                </p>
              </div>
              <Plate placa={o.vehiculo?.placa ?? "—"} size="sm" />
            </div>
          ))}
        </section>
      )}

      {ordenes === null ? <p className="text-2xl text-white/50">Cargando…</p> : <WorkshopBoard ordenes={lista} tv />}
    </main>
  );
}
