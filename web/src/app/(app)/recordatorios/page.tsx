"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Check, MessageCircle, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { formatoFecha, formatoKm } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { Badge, Button, Card, EmptyState, PageHeader, Plate, Skeleton } from "@/components/ui";

interface Recordatorio {
  vehiculo_id: number;
  placa: string;
  vehiculo: string;
  cliente_id: number;
  cliente_nombre: string;
  telefono: string | null;
  acepta_comunicaciones: boolean;
  km_estimado: number | null;
  proximo_km: number | null;
  proxima_fecha: string | null;
  motivo: string;
  urgencia: "vencido" | "pronto";
  mensaje: string;
  whatsapp_url: string;
}

/** Clientes a los que les toca mantenimiento, estimado por kilometraje y fecha. */
export default function RecordatoriosPage() {
  const toast = useToast();
  const [lista, setLista] = useState<Recordatorio[] | null>(null);

  const cargar = useCallback(() => {
    api.get<Recordatorio[]>("/api/taller/recordatorios").then(setLista).catch(() => setLista([]));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function enviar(r: Recordatorio) {
    window.open(r.whatsapp_url, "_blank");
    await api.post(`/api/taller/recordatorios/${r.vehiculo_id}/enviado`).catch(() => {});
    setLista((l) => l?.filter((x) => x.vehiculo_id !== r.vehiculo_id) ?? l);
    toast.ok(`Recordatorio a ${r.cliente_nombre} marcado como enviado.`);
  }

  async function descartar(r: Recordatorio) {
    await api.post(`/api/taller/recordatorios/${r.vehiculo_id}/enviado`).catch(() => {});
    setLista((l) => l?.filter((x) => x.vehiculo_id !== r.vehiculo_id) ?? l);
  }

  return (
    <>
      <PageHeader
        title="Recordatorios de mantenimiento"
        description="Calculamos cuándo le toca a cada vehículo según su kilometraje de las últimas visitas. Un mensaje a tiempo trae al cliente de vuelta."
      />
      {lista === null ? (
        <Skeleton className="h-64" />
      ) : lista.length === 0 ? (
        <Card>
          <EmptyState icon={BellRing} title="No hay recordatorios pendientes" description="Al entregar un vehículo se programa su próximo servicio (+5 000 km o 6 meses). Cuando se acerque, aparecerá aquí." />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lista.map((r, i) => (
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
              {!r.acepta_comunicaciones && (
                <p className="mt-2 flex items-center gap-1.5 text-[0.8rem] text-warn">
                  <ShieldAlert className="size-3.5" /> No autorizó mensajes: pide su permiso antes.
                </p>
              )}
              <div className="mt-auto flex gap-2 pt-4">
                <Button icon={MessageCircle} className="flex-1" onClick={() => enviar(r)} disabled={!r.telefono}>
                  {r.telefono ? "Enviar por WhatsApp" : "Sin teléfono"}
                </Button>
                <Button variant="ghost" icon={Check} aria-label="Descartar" title="Descartar" onClick={() => descartar(r)} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
