"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Check, HeartHandshake, History, MessageCircle, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { formatoFecha, formatoKm, formatoMoneda } from "@/lib/format";
import { useToast } from "@/lib/toast";
import CountUp from "@/components/CountUp";
import { Badge, Button, Card, EmptyState, PageHeader, Plate, Select, Skeleton, Tabs } from "@/components/ui";

interface Recordatorio {
  vehiculo_id: number;
  placa: string;
  vehiculo: string;
  cliente_nombre: string;
  telefono: string | null;
  acepta_comunicaciones: boolean;
  km_estimado: number | null;
  proxima_fecha: string | null;
  motivo: string;
  urgencia: "vencido" | "pronto";
  whatsapp_url: string;
}
interface Pendiente {
  vehiculo_id: number;
  placa: string;
  vehiculo: string;
  cliente_nombre: string;
  telefono: string | null;
  acepta_comunicaciones: boolean;
  items: { id: number; descripcion: string; subtotal: number }[];
  total: number;
  desde: string | null;
  whatsapp_url: string;
}
interface Inactivo {
  cliente_id: number;
  nombre: string;
  telefono: string | null;
  acepta_comunicaciones: boolean;
  ultima_visita: string;
  meses: number;
  visitas: number;
  gastado: number;
  placa: string | null;
  whatsapp_url: string;
}

type Tab = "mantenimiento" | "pendientes" | "inactivos";

function SinPermiso() {
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[0.8rem] text-warn">
      <ShieldAlert className="size-3.5" /> No autorizó mensajes: pide su permiso antes.
    </p>
  );
}

/** Todo lo que trae al cliente de vuelta, a un mensaje de distancia. */
export default function RecordatoriosPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("mantenimiento");
  const [manten, setManten] = useState<Recordatorio[] | null>(null);
  const [pend, setPend] = useState<Pendiente[] | null>(null);
  const [inact, setInact] = useState<Inactivo[] | null>(null);
  const [meses, setMeses] = useState("6");

  const cargar = useCallback(() => {
    api.get<Recordatorio[]>("/api/taller/recordatorios").then(setManten).catch(() => setManten([]));
    api.get<Pendiente[]>("/api/taller/trabajos-pendientes").then(setPend).catch(() => setPend([]));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    api.get<Inactivo[]>(`/api/taller/clientes-inactivos?meses=${meses}`).then(setInact).catch(() => setInact([]));
  }, [meses]);

  /** Envía solo si WhatsApp Business está configurado; si no, abre WhatsApp con el mensaje listo. */
  async function enviar(rutaAuto: string | null, url: string, despues: () => void) {
    const ventana = window.open("", "_blank");
    const res = rutaAuto ? await api.post<{ enviado: boolean }>(rutaAuto).catch(() => ({ enviado: false })) : { enviado: false };
    if (res.enviado) {
      ventana?.close();
      toast.ok("Mensaje enviado por WhatsApp.");
    } else if (ventana) ventana.location.href = url;
    despues();
  }

  const totalPend = (pend ?? []).reduce((t, p) => t + p.total, 0);
  const totalInact = (inact ?? []).reduce((t, p) => t + p.gastado, 0);

  return (
    <>
      <PageHeader title="Traer clientes de vuelta" description="Mantenimientos que tocan, trabajos que el cliente dejó pendientes y clientes que no regresan. Un mensaje a tiempo vale más que publicidad." />

      <Card className="grid grid-cols-1 gap-px overflow-hidden bg-line sm:grid-cols-3 [&>*]:bg-surface">
        <div className="px-5 py-4">
          <p className="text-[0.87rem] text-ink-3">Mantenimientos por avisar</p>
          <p className="mt-1 font-display text-[2rem] leading-none font-semibold">
            <CountUp valor={manten?.length ?? 0} />
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-[0.87rem] text-ink-3">Trabajos pendientes por recuperar</p>
          <p className="mt-1 font-display text-[2rem] leading-none font-semibold text-warn">
            <CountUp valor={totalPend} formato={formatoMoneda} />
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-[0.87rem] text-ink-3">Clientes que no vuelven (gastaron)</p>
          <p className="mt-1 font-display text-[2rem] leading-none font-semibold">
            <CountUp valor={totalInact} formato={formatoMoneda} />
          </p>
        </div>
      </Card>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: "mantenimiento", label: "Mantenimiento", count: manten?.length },
          { value: "pendientes", label: "Trabajos pendientes", count: pend?.length },
          { value: "inactivos", label: "Te extrañamos", count: inact?.length },
        ]}
      />

      {tab === "mantenimiento" &&
        (manten === null ? (
          <Skeleton className="h-64" />
        ) : manten.length === 0 ? (
          <Card>
            <EmptyState icon={BellRing} title="No hay mantenimientos por avisar" description="Al entregar un vehículo se programa su próximo servicio (+5 000 km o 6 meses)." />
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {manten.map((r, i) => (
              <div key={r.vehiculo_id} className="rise flex flex-col rounded-xl border border-line bg-surface p-4" style={{ animationDelay: `${i * 40}ms` }}>
                <div className="flex items-start justify-between gap-2">
                  <Plate placa={r.placa} />
                  <Badge tone={r.urgencia === "vencido" ? "bad" : "warn"}>{r.urgencia === "vencido" ? "Ya le toca" : "Pronto"}</Badge>
                </div>
                <p className="mt-3 font-semibold">{r.vehiculo}</p>
                <Link href={`/vehiculos/${r.vehiculo_id}`} className="text-[0.93rem] text-brand-text hover:underline">
                  {r.cliente_nombre}
                </Link>
                <p className="mt-2 text-[0.93rem] text-ink-2">{r.motivo}</p>
                <p className="text-[0.87rem] text-ink-3">
                  {r.km_estimado ? `Estimado hoy: ${formatoKm(r.km_estimado)}` : ""}
                  {r.proxima_fecha ? ` · Fecha: ${formatoFecha(r.proxima_fecha)}` : ""}
                </p>
                {!r.acepta_comunicaciones && <SinPermiso />}
                <div className="mt-auto flex gap-2 pt-4">
                  <Button
                    icon={MessageCircle}
                    className="flex-1"
                    disabled={!r.telefono}
                    onClick={() =>
                      enviar(`/api/taller/recordatorios/${r.vehiculo_id}/enviar`, r.whatsapp_url, async () => {
                        await api.post(`/api/taller/recordatorios/${r.vehiculo_id}/enviado`).catch(() => {});
                        setManten((l) => l?.filter((x) => x.vehiculo_id !== r.vehiculo_id) ?? l);
                      })
                    }
                  >
                    {r.telefono ? "Enviar por WhatsApp" : "Sin teléfono"}
                  </Button>
                  <Button
                    variant="ghost"
                    icon={Check}
                    aria-label="Descartar"
                    title="Descartar"
                    onClick={async () => {
                      await api.post(`/api/taller/recordatorios/${r.vehiculo_id}/enviado`).catch(() => {});
                      setManten((l) => l?.filter((x) => x.vehiculo_id !== r.vehiculo_id) ?? l);
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        ))}

      {tab === "pendientes" &&
        (pend === null ? (
          <Skeleton className="h-64" />
        ) : pend.length === 0 ? (
          <Card>
            <EmptyState icon={History} title="No hay trabajos pendientes" description="Cuando un cliente rechaza un ítem del presupuesto, queda aquí para ofrecérselo más adelante." />
          </Card>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {pend.map((p, i) => (
              <div key={p.vehiculo_id} className="rise rounded-xl border border-line bg-surface p-4" style={{ animationDelay: `${i * 40}ms` }}>
                <div className="flex items-start gap-3">
                  <Plate placa={p.placa} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.vehiculo}</p>
                    <Link href={`/vehiculos/${p.vehiculo_id}`} className="text-[0.93rem] text-brand-text hover:underline">
                      {p.cliente_nombre}
                    </Link>
                  </div>
                  <p className="font-display text-2xl font-semibold text-warn">{formatoMoneda(p.total)}</p>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {p.items.map((it) => (
                    <li key={it.id} className="flex items-center gap-2 text-[0.93rem]">
                      <span className="flex-1 text-ink-2">{it.descripcion}</span>
                      <span className="text-ink-3">{formatoMoneda(it.subtotal)}</span>
                      <button
                        title="Ya no ofrecer"
                        aria-label={`Ya no ofrecer ${it.descripcion}`}
                        onClick={async () => {
                          await api.post(`/api/taller/trabajos-pendientes/${it.id}/resolver`);
                          cargar();
                        }}
                        className="rounded p-1 text-ink-3 hover:bg-raised hover:text-ink"
                      >
                        <Check className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[0.8rem] text-ink-3">Rechazado el {formatoFecha(p.desde)}</p>
                {!p.acepta_comunicaciones && <SinPermiso />}
                <Button icon={MessageCircle} className="mt-3 w-full" disabled={!p.telefono} onClick={() => enviar(`/api/taller/trabajos-pendientes/vehiculo/${p.vehiculo_id}/enviar`, p.whatsapp_url, () => {})}>
                  Ofrecer de nuevo por WhatsApp
                </Button>
              </div>
            ))}
          </div>
        ))}

      {tab === "inactivos" && (
        <>
          <div className="flex items-center gap-2">
            <span className="text-ink-2">Sin venir hace más de</span>
            <Select value={meses} onChange={(e) => setMeses(e.target.value)} className="w-32" aria-label="Meses sin venir">
              <option value="3">3 meses</option>
              <option value="6">6 meses</option>
              <option value="12">1 año</option>
            </Select>
          </div>
          {inact === null ? (
            <Skeleton className="h-64" />
          ) : inact.length === 0 ? (
            <Card>
              <EmptyState icon={HeartHandshake} title="Todos tus clientes vuelven" description="Aquí aparecen los clientes que no regresan, ordenados por lo que han invertido." />
            </Card>
          ) : (
            <Card>
              <ul className="divide-y divide-line">
                {inact.map((c) => (
                  <li key={c.cliente_id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                    {c.placa && <Plate placa={c.placa} size="sm" />}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{c.nombre}</p>
                      <p className="text-[0.87rem] text-ink-3">
                        {c.meses} meses sin venir · {c.visitas} visita(s) · invirtió {formatoMoneda(c.gastado)}
                      </p>
                      {!c.acepta_comunicaciones && <SinPermiso />}
                    </div>
                    <Button size="sm" icon={MessageCircle} disabled={!c.telefono} onClick={() => enviar(null, c.whatsapp_url, () => {})}>
                      “Te extrañamos”
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </>
  );
}
