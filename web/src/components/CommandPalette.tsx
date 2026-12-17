"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CarFront,
  ClipboardList,
  CornerDownLeft,
  Monitor,
  Plus,
  Receipt,
  ScanLine,
  Search,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { estadoOrden, nombreCliente, nombreVehiculo } from "@/lib/format";
import type { Cliente, OrdenTrabajo, Vehiculo } from "@/lib/types";
import { Plate, cn } from "@/components/ui";

interface Resultado {
  id: string;
  grupo: string;
  titulo: string;
  detalle?: string;
  icono: LucideIcon;
  placa?: string;
  accion: () => void;
}

/** Paleta de comandos (Ctrl K): busca placas, clientes y órdenes, y ejecuta acciones con el teclado. */
export default function CommandPalette({ onClose, onEscanear }: { onClose: () => void; onEscanear: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [activo, setActivo] = useState(0);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    api.get<OrdenTrabajo[]>("/api/ordenes?abiertas=true").then(setOrdenes).catch(() => {});
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      if (q.trim().length < 2) {
        setVehiculos([]);
        setClientes([]);
        return;
      }
      const term = encodeURIComponent(q.trim());
      api.get<Vehiculo[]>(`/api/vehiculos?q=${term}`).then((v) => setVehiculos(v.slice(0, 5))).catch(() => {});
      api.get<Cliente[]>(`/api/clientes?q=${term}`).then((c) => setClientes(c.slice(0, 5))).catch(() => {});
    }, 180);
    return () => window.clearTimeout(t);
  }, [q]);

  const ir = (ruta: string) => () => {
    onClose();
    router.push(ruta);
  };

  const resultados = useMemo<Resultado[]>(() => {
    const t = q.trim().toLowerCase();
    const acciones: Resultado[] = [
      { id: "a-escanear", grupo: "Acciones", titulo: "Escanear placa", icono: ScanLine, accion: () => (onClose(), onEscanear()) },
      { id: "a-recibir", grupo: "Acciones", titulo: "Recibir vehículo", icono: CarFront, accion: ir("/vehiculos") },
      { id: "a-cliente", grupo: "Acciones", titulo: "Nuevo cliente", icono: Plus, accion: ir("/clientes") },
      { id: "a-cita", grupo: "Acciones", titulo: "Agendar cita", icono: CalendarDays, accion: ir("/agenda?nueva=1") },
      { id: "a-caja", grupo: "Acciones", titulo: "Abrir o cerrar caja", icono: Wallet, accion: ir("/financiero") },
      { id: "a-egreso", grupo: "Acciones", titulo: "Registrar egreso", icono: Receipt, accion: ir("/financiero") },
      { id: "a-tv", grupo: "Acciones", titulo: "Modo TV del taller", icono: Monitor, accion: () => (onClose(), window.open("/tv", "_blank")) },
    ].filter((a) => !t || a.titulo.toLowerCase().includes(t));

    const ords: Resultado[] = ordenes
      .filter((o) => !t || [o.numero_orden, o.vehiculo?.placa, o.motivo_ingreso, o.cliente?.nombre].some((x) => x?.toLowerCase().includes(t)))
      .slice(0, t ? 6 : 4)
      .map((o) => ({
        id: `o-${o.id}`,
        grupo: "Órdenes abiertas",
        titulo: nombreVehiculo(o.vehiculo),
        detalle: `${o.numero_orden ?? `OT-${o.id}`} · ${estadoOrden(o.estado).label}`,
        icono: ClipboardList,
        placa: o.vehiculo?.placa,
        accion: ir(`/ordenes/${o.id}`),
      }));

    const vehs: Resultado[] = vehiculos.map((v) => ({
      id: `v-${v.id}`,
      grupo: "Vehículos",
      titulo: nombreVehiculo(v),
      detalle: nombreCliente(v.cliente),
      icono: CarFront,
      placa: v.placa,
      accion: ir(`/vehiculos/${v.id}`),
    }));

    const clis: Resultado[] = clientes.map((c) => ({
      id: `c-${c.id}`,
      grupo: "Clientes",
      titulo: nombreCliente(c),
      detalle: [c.cedula_ruc, c.telefono ?? c.whatsapp].filter(Boolean).join(" · "),
      icono: User,
      accion: ir(`/clientes?q=${encodeURIComponent(c.nombre)}`),
    }));

    const buscar: Resultado[] = t
      ? [{ id: "buscar", grupo: "Buscar", titulo: `Buscar “${q.trim()}” en vehículos`, icono: Search, accion: ir(`/vehiculos?q=${encodeURIComponent(q.trim())}`) }]
      : [];

    return [...ords, ...vehs, ...clis, ...acciones, ...buscar];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, ordenes, vehiculos, clientes]);

  const seleccion = Math.min(activo, Math.max(resultados.length - 1, 0));

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActivo(Math.min(seleccion + 1, resultados.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActivo(Math.max(seleccion - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      resultados[seleccion]?.accion();
    } else if (e.key === "Escape") {
      onClose();
    }
  }

  let grupoPrevio = "";
  return (
    <div className="overlay-in fixed inset-0 z-[60] flex items-start justify-center bg-black/45 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscar y ejecutar"
        onMouseDown={(e) => e.stopPropagation()}
        className="dialog-in w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-5 text-ink-3" aria-hidden />
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActivo(0);
            }}
            onKeyDown={onKey}
            placeholder="Placa, cliente, orden o acción…"
            className="h-14 flex-1 bg-transparent text-lg placeholder:text-ink-3 focus:outline-none focus-visible:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="paleta-resultados"
            aria-activedescendant={resultados[seleccion]?.id}
          />
          <kbd className="rounded border border-line px-1.5 text-[0.75rem] text-ink-3">Esc</kbd>
        </div>
        <ul id="paleta-resultados" role="listbox" className="max-h-[55vh] overflow-y-auto p-2">
          {resultados.length === 0 && <li className="px-3 py-8 text-center text-ink-3">Sin resultados.</li>}
          {resultados.map((r, i) => {
            const cabecera = r.grupo !== grupoPrevio;
            grupoPrevio = r.grupo;
            const Icono = r.icono;
            return (
              <li key={r.id} role="presentation">
                {cabecera && <p className="px-3 pt-3 pb-1 text-[0.75rem] font-semibold tracking-wide text-ink-3 uppercase">{r.grupo}</p>}
                <button
                  id={r.id}
                  role="option"
                  aria-selected={i === seleccion}
                  onMouseEnter={() => setActivo(i)}
                  onClick={r.accion}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left", i === seleccion && "bg-brand-soft")}
                >
                  {r.placa ? <Plate placa={r.placa} size="sm" /> : <Icono className="size-[1.1rem] shrink-0 text-ink-3" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{r.titulo}</span>
                    {r.detalle && <span className="block truncate text-[0.87rem] text-ink-3">{r.detalle}</span>}
                  </span>
                  {i === seleccion && <CornerDownLeft className="size-4 text-ink-3" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex gap-4 border-t border-line px-4 py-2 text-[0.75rem] text-ink-3">
          <span>↑↓ moverse</span>
          <span>↵ abrir</span>
          <span>Esc cerrar</span>
        </div>
      </div>
    </div>
  );
}
