"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Plus, Sparkles } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoMoneda } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { OrdenTrabajo } from "@/lib/types";
import { Alert, Badge, Button, Modal, Textarea } from "@/components/ui";

interface Diagnostico {
  resumen: string;
  causas: { causa: string; probabilidad: string; como_verificar: string }[];
  preguntas_al_cliente: string[];
  presupuesto_sugerido: { tipo: string; descripcion: string; cantidad: number; precio_estimado: number; repuesto_id: number | null }[];
  explicacion_para_cliente: string;
  advertencias: string[];
}

const TONO = { alta: "bad", media: "warn", baja: "neutral" } as const;

/** Diagnóstico asistido con IA: causas probables, cómo verificarlas y presupuesto sugerido. */
export default function Asistente({ orden, onCambio, cerrada }: { orden: OrdenTrabajo; onCambio: (o: OrdenTrabajo) => void; cerrada: boolean }) {
  const toast = useToast();
  const [disponible, setDisponible] = useState<boolean | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [sintomas, setSintomas] = useState(orden.motivo_ingreso ?? "");
  const [resultado, setResultado] = useState<Diagnostico | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ disponible: boolean }>("/api/asistente/estado").then((r) => setDisponible(r.disponible)).catch(() => setDisponible(false));
  }, []);

  async function consultar(e: React.FormEvent) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      setResultado(await api.post<Diagnostico>("/api/asistente/diagnostico", { sintomas, orden_id: orden.id }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "El asistente no respondió.");
    } finally {
      setCargando(false);
    }
  }

  async function agregar(item: Diagnostico["presupuesto_sugerido"][number]) {
    try {
      const o = await api.post<OrdenTrabajo>(`/api/ordenes/${orden.id}/detalles`, {
        tipo: item.tipo === "repuesto" ? "repuesto" : "mano_obra",
        descripcion: item.descripcion,
        cantidad: item.cantidad || 1,
        precio_unitario: item.precio_estimado,
        repuesto_id: item.repuesto_id,
      });
      onCambio(o);
      toast.ok(`“${item.descripcion}” agregado a la orden.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo agregar.");
    }
  }

  async function usarDiagnostico() {
    if (!resultado) return;
    const texto = [resultado.resumen, ...resultado.causas.slice(0, 2).map((c) => `• ${c.causa}`)].join("\n");
    onCambio(await api.patch<OrdenTrabajo>(`/api/ordenes/${orden.id}`, { diagnostico: texto }));
    toast.ok("Diagnóstico copiado a la orden.");
  }

  if (disponible === false || cerrada) return null;

  return (
    <>
      <button
        onClick={() => setAbierto(true)}
        disabled={!disponible}
        className="group flex w-full items-center gap-3 rounded-xl border border-line bg-gradient-to-br from-brand-soft to-surface p-4 text-left transition-shadow hover:shadow-card"
      >
        <span className="grid size-10 place-items-center rounded-full bg-brand text-brand-ink transition-transform group-hover:rotate-12">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <span>
          <span className="block font-semibold">Asistente de diagnóstico</span>
          <span className="block text-[0.87rem] text-ink-3">Describe los síntomas y recibe causas probables y presupuesto</span>
        </span>
      </button>

      <Modal open={abierto} onClose={() => setAbierto(false)} title="Asistente de diagnóstico" description="Usa el historial del vehículo y tu inventario" width="max-w-2xl">
        <form onSubmit={consultar} className="space-y-3">
          <Textarea value={sintomas} onChange={(e) => setSintomas(e.target.value)} placeholder="Ej.: chirrido al frenar en frío, vibra el volante a más de 80 km/h" required minLength={5} />
          <Button type="submit" icon={Sparkles} disabled={cargando}>
            {cargando ? "Analizando…" : resultado ? "Analizar de nuevo" : "Analizar síntomas"}
          </Button>
        </form>
        {error && (
          <div className="mt-4">
            <Alert>{error}</Alert>
          </div>
        )}
        {cargando && (
          <div className="mt-5 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-raised" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </div>
        )}
        {resultado && !cargando && (
          <div className="mt-5 space-y-5">
            <p className="text-ink">{resultado.resumen}</p>
            {resultado.advertencias.length > 0 && (
              <div className="flex gap-2 rounded-lg bg-bad-soft px-3 py-2 text-bad">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <p className="text-[0.93rem] font-medium">{resultado.advertencias.join(" ")}</p>
              </div>
            )}
            <section>
              <h3 className="mb-2 font-display text-lg font-semibold">Causas probables</h3>
              <ol className="space-y-2">
                {resultado.causas.map((c, i) => (
                  <li key={i} className="rise rounded-lg border border-line p-3" style={{ animationDelay: `${i * 60}ms` }}>
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold">{c.causa}</p>
                      <Badge tone={TONO[c.probabilidad as keyof typeof TONO] ?? "neutral"}>{c.probabilidad}</Badge>
                    </div>
                    <p className="mt-1 text-[0.93rem] text-ink-2">Verificar: {c.como_verificar}</p>
                  </li>
                ))}
              </ol>
            </section>
            {resultado.preguntas_al_cliente.length > 0 && (
              <section>
                <h3 className="mb-2 font-display text-lg font-semibold">Preguntar al cliente</h3>
                <ul className="list-disc space-y-1 pl-5 text-[0.93rem] text-ink-2">
                  {resultado.preguntas_al_cliente.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="mb-2 font-display text-lg font-semibold">Presupuesto sugerido</h3>
              <ul className="divide-y divide-line rounded-lg border border-line">
                {resultado.presupuesto_sugerido.map((p, i) => (
                  <li key={i} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{p.descripcion}</p>
                      <p className="text-[0.8rem] text-ink-3">
                        {p.tipo === "repuesto" ? "Repuesto" : "Mano de obra"} · {p.cantidad} × {formatoMoneda(p.precio_estimado)}
                        {p.repuesto_id ? " · en inventario" : ""}
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" icon={Plus} onClick={() => agregar(p)}>
                      Agregar
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg bg-raised p-3">
              <p className="text-[0.8rem] font-semibold text-ink-3">Para explicarle al cliente</p>
              <p className="mt-1 text-ink-2">{resultado.explicacion_para_cliente}</p>
            </section>
            <div className="flex justify-end">
              <Button variant="secondary" onClick={usarDiagnostico}>
                Usar como diagnóstico de la orden
              </Button>
            </div>
            <p className="text-[0.8rem] text-ink-3">Sugerencias generadas con IA: verifica siempre en el vehículo antes de reparar.</p>
          </div>
        )}
      </Modal>
    </>
  );
}
