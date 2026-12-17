"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Star, Timer } from "lucide-react";
import { api } from "@/lib/api";
import { formatoFecha, formatoMoneda } from "@/lib/format";
import CountUp from "@/components/CountUp";
import { Card, CardHeader, PageHeader, Select, Skeleton, Td, Th, cn } from "@/components/ui";

interface Rentabilidad {
  ordenes: { orden_id: number; numero_orden: string | null; placa: string | null; fecha: string; mano_obra: number; repuestos_venta: number; repuestos_costo: number; total: number; margen: number; margen_pct: number | null; horas: number }[];
  total_vendido: number;
  total_margen: number;
  margen_pct: number | null;
  ticket_promedio: number;
  horas_totales: number;
  valor_por_hora: number | null;
}
interface Productividad {
  mecanico_id: number;
  nombre: string;
  horas: number;
  ordenes_trabajadas: number;
  ordenes_entregadas: number;
  calificacion_promedio: number | null;
  en_curso: string | null;
}
interface Satisfaccion {
  promedio: number | null;
  total: number;
  distribucion: Record<string, number>;
  recientes: { orden_id: number; placa: string | null; estrellas: number; comentario: string | null; fecha: string | null }[];
}
interface ClienteTop {
  cliente_id: number;
  nombre: string;
  total_gastado: number;
  numero_visitas: number;
  ultima_visita: string | null;
}

function Kpi({ label, valor, formato, nota }: { label: string; valor: number; formato?: (n: number) => string; nota?: string }) {
  return (
    <div className="px-5 py-4">
      <p className="text-[0.87rem] text-ink-3">{label}</p>
      <p className="mt-1 font-display text-[2rem] leading-none font-semibold">
        <CountUp valor={valor} formato={formato} />
      </p>
      {nota && <p className="mt-1 text-[0.8rem] text-ink-3">{nota}</p>}
    </div>
  );
}

export default function ReportesPage() {
  const [dias, setDias] = useState("30");
  const [rent, setRent] = useState<Rentabilidad | null>(null);
  const [prod, setProd] = useState<Productividad[] | null>(null);
  const [sat, setSat] = useState<Satisfaccion | null>(null);
  const [top, setTop] = useState<ClienteTop[] | null>(null);

  useEffect(() => {
    api.get<Rentabilidad>(`/api/reportes/rentabilidad?dias=${dias}`).then(setRent).catch(() => {});
    api.get<Productividad[]>(`/api/reportes/productividad?dias=${dias}`).then(setProd).catch(() => {});
  }, [dias]);

  useEffect(() => {
    api.get<Satisfaccion>("/api/reportes/satisfaccion").then(setSat).catch(() => {});
    api.get<ClienteTop[]>("/api/reportes/por-cliente?limite=10").then(setTop).catch(() => {});
  }, []);

  const pct = (n: number) => `${n.toFixed(1)}%`;
  const maxHoras = Math.max(1, ...(prod ?? []).map((p) => p.horas));

  return (
    <>
      <PageHeader
        title="Reportes"
        description="Cuánto gana el taller de verdad, quién produce más y qué opinan los clientes."
        actions={
          <Select value={dias} onChange={(e) => setDias(e.target.value)} aria-label="Periodo" className="w-44">
            <option value="7">Últimos 7 días</option>
            <option value="30">Últimos 30 días</option>
            <option value="90">Últimos 3 meses</option>
            <option value="365">Último año</option>
          </Select>
        }
      />

      {!rent ? (
        <Skeleton className="h-24" />
      ) : (
        <Card className="grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-5 [&>*]:bg-surface">
          <Kpi label="Vendido (entregado)" valor={rent.total_vendido} formato={formatoMoneda} nota={`${rent.ordenes.length} órdenes`} />
          <Kpi label="Margen real" valor={rent.total_margen} formato={formatoMoneda} nota="Lo cobrado menos el costo de repuestos" />
          <Kpi label="Margen %" valor={rent.margen_pct ?? 0} formato={pct} />
          <Kpi label="Ticket promedio" valor={rent.ticket_promedio} formato={formatoMoneda} />
          <Kpi label="Ganancia por hora" valor={rent.valor_por_hora ?? 0} formato={formatoMoneda} nota={`${rent.horas_totales} h cronometradas`} />
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Productividad del equipo" description="Horas cronometradas y vehículos entregados" />
          {!prod ? (
            <Skeleton className="m-5 h-40" />
          ) : prod.length === 0 ? (
            <p className="p-5 text-ink-3">No hay mecánicos activos.</p>
          ) : (
            <ul className="divide-y divide-line">
              {prod.map((p) => (
                <li key={p.mecanico_id} className="grid grid-cols-[2.5rem_1fr_auto] items-center gap-3 px-5 py-3">
                  <span className="grid size-10 place-items-center rounded-full bg-brand-soft font-display text-lg font-semibold text-brand-text">{p.nombre.slice(0, 1)}</span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold">
                      {p.nombre}
                      {p.en_curso && (
                        <span className="flex items-center gap-1 rounded-md bg-brand-soft px-1.5 text-[0.75rem] text-brand-text">
                          <Timer className="size-3 animate-pulse" /> {p.en_curso}
                        </span>
                      )}
                    </p>
                    <div className="mt-1.5 h-2 rounded-full bg-raised">
                      <div className="h-full rounded-full bg-brand transition-[width] duration-700" style={{ width: `${(p.horas / maxHoras) * 100}%` }} />
                    </div>
                  </div>
                  <div className="text-right text-[0.87rem]">
                    <p className="font-semibold">{p.horas} h</p>
                    <p className="text-ink-3">
                      {p.ordenes_entregadas} entregados
                      {p.calificacion_promedio ? ` · ${p.calificacion_promedio}★` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Satisfacción" description={sat?.total ? `${sat.total} calificaciones` : "Los clientes califican desde su enlace"} />
          {!sat ? (
            <Skeleton className="m-5 h-40" />
          ) : (
            <div className="p-5">
              <div className="flex items-center gap-4">
                <p className="font-display text-6xl leading-none font-semibold">{sat.promedio?.toFixed(1) ?? "—"}</p>
                <div className="flex">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} className={cn("size-6", sat.promedio && n <= Math.round(sat.promedio) ? "fill-signal text-signal" : "text-line-strong")} />
                  ))}
                </div>
              </div>
              <ul className="mt-4 space-y-1.5">
                {[5, 4, 3, 2, 1].map((n) => {
                  const c = sat.distribucion[String(n)] ?? 0;
                  return (
                    <li key={n} className="flex items-center gap-2 text-[0.87rem]">
                      <span className="w-4 text-ink-3">{n}</span>
                      <div className="h-2 flex-1 rounded-full bg-raised">
                        <div className="h-full rounded-full bg-signal" style={{ width: `${sat.total ? (c / sat.total) * 100 : 0}%` }} />
                      </div>
                      <span className="w-6 text-right text-ink-3">{c}</span>
                    </li>
                  );
                })}
              </ul>
              {sat.recientes.filter((r) => r.comentario).slice(0, 3).map((r) => (
                <blockquote key={r.orden_id} className="mt-3 rounded-lg bg-raised p-3 text-[0.93rem] text-ink-2">
                  “{r.comentario}” <span className="text-ink-3">— {r.estrellas}★ {r.placa}</span>
                </blockquote>
              ))}
            </div>
          )}
        </Card>
      </div>

      {rent && rent.ordenes.length > 0 && (
        <Card>
          <CardHeader title="Margen por orden" description="Venta de mano de obra y repuestos frente al costo" />
          <div className="p-5">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={rent.ordenes.slice(0, 20).reverse()} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="placa" tick={{ fontSize: 11, fill: "var(--ink-3)" }} tickLine={false} axisLine={{ stroke: "var(--line)" }} />
                <YAxis tick={{ fontSize: 12, fill: "var(--ink-3)" }} tickLine={false} axisLine={false} />
                <Tooltip
                  formatter={(v) => formatoMoneda(Number(v))}
                  contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, color: "var(--ink)" }}
                />
                <Bar dataKey="margen" name="Margen" stackId="a" fill="var(--brand)" radius={[0, 0, 0, 0]} />
                <Bar dataKey="repuestos_costo" name="Costo repuestos" stackId="a" fill="var(--signal)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full min-w-[40rem]">
              <thead className="border-b border-line">
                <tr>
                  <Th>Orden</Th>
                  <Th>Entregada</Th>
                  <Th className="text-right">Mano de obra</Th>
                  <Th className="text-right">Repuestos</Th>
                  <Th className="text-right">Costo</Th>
                  <Th className="text-right">Margen</Th>
                  <Th className="text-right">Horas</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rent.ordenes.slice(0, 30).map((o) => (
                  <tr key={o.orden_id}>
                    <Td>
                      <Link href={`/ordenes/${o.orden_id}`} className="font-semibold text-brand-text hover:underline">
                        {o.placa} · {o.numero_orden}
                      </Link>
                    </Td>
                    <Td className="text-ink-2">{formatoFecha(o.fecha)}</Td>
                    <Td className="text-right">{formatoMoneda(o.mano_obra)}</Td>
                    <Td className="text-right">{formatoMoneda(o.repuestos_venta)}</Td>
                    <Td className="text-right text-ink-3">{formatoMoneda(o.repuestos_costo)}</Td>
                    <Td className={cn("text-right font-semibold", o.margen < 0 ? "text-bad" : "text-ok")}>
                      {formatoMoneda(o.margen)} {o.margen_pct != null && <span className="text-[0.8rem] font-normal text-ink-3">({o.margen_pct}%)</span>}
                    </Td>
                    <Td className="text-right text-ink-2">{o.horas || "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {top && top.length > 0 && (
        <Card>
          <CardHeader title="Mejores clientes" description="Por lo que han invertido en el taller" />
          <ol className="divide-y divide-line">
            {top.map((c, i) => (
              <li key={c.cliente_id} className="flex items-center gap-4 px-5 py-3">
                <span className="w-6 font-display text-xl font-semibold text-ink-3">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.nombre}</p>
                  <p className="text-[0.87rem] text-ink-3">
                    {c.numero_visitas} visita(s) · última {formatoFecha(c.ultima_visita)}
                  </p>
                </div>
                <p className="font-semibold">{formatoMoneda(c.total_gastado)}</p>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </>
  );
}
