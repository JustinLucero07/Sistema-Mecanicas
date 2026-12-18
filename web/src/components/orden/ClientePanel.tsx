"use client";

import { useState } from "react";
import { Copy, Eye, MessageCircle, Send, Star } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoFechaHora } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { EnlaceCliente, OrdenTrabajo } from "@/lib/types";
import { Badge, Button, Card, CardHeader } from "@/components/ui";

const COTIZACION: Record<string, { label: string; tone: "warn" | "info" | "ok" | "bad" | "neutral" }> = {
  enviada: { label: "Presupuesto enviado", tone: "info" },
  vista: { label: "El cliente lo abrió", tone: "warn" },
  aprobada: { label: "Aprobado por el cliente", tone: "ok" },
  rechazada: { label: "Rechazado", tone: "bad" },
};

/** Todo lo que se le comunica al cliente, a un toque de WhatsApp. */
export default function ClientePanel({ orden, onCambio }: { orden: OrdenTrabajo; onCambio: (o: OrdenTrabajo) => void }) {
  const toast = useToast();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const listo = ["listo_para_entregar", "completado"].includes(orden.estado);
  const cerrada = ["entregado", "cancelado"].includes(orden.estado);

  async function accion(clave: string, ruta: string, exito: string) {
    setOcupado(clave);
    // La ventana se abre antes de esperar al servidor: así el navegador no la bloquea.
    const ventana = window.open("", "_blank");
    try {
      const enlace = await api.post<EnlaceCliente>(`/api/ordenes/${orden.id}/${ruta}`);
      onCambio(await api.get<OrdenTrabajo>(`/api/ordenes/${orden.id}`));
      if (enlace.enviado) {
        // El servidor ya lo envió por la API de WhatsApp Business.
        ventana?.close();
        toast.ok("Mensaje enviado al cliente por WhatsApp.");
        return;
      }
      if (ventana) ventana.location.href = enlace.whatsapp_url;
      else window.open(enlace.whatsapp_url, "_blank");
      toast.ok(enlace.telefono ? exito : `${exito} El cliente no tiene celular registrado: elige el contacto en WhatsApp.`);
    } catch (err) {
      ventana?.close();
      toast.error(err instanceof ApiError ? err.message : "No se pudo preparar el mensaje.");
    } finally {
      setOcupado(null);
    }
  }

  async function copiar() {
    setOcupado("copiar");
    try {
      const enlace = await api.post<EnlaceCliente>(`/api/ordenes/${orden.id}/enlace-seguimiento?enviar=false`);
      await navigator.clipboard.writeText(enlace.url);
      onCambio(await api.get<OrdenTrabajo>(`/api/ordenes/${orden.id}`));
      toast.ok("Enlace copiado.");
    } catch {
      toast.error("No se pudo copiar el enlace.");
    } finally {
      setOcupado(null);
    }
  }

  const estadoCot = orden.cotizacion_estado ? COTIZACION[orden.cotizacion_estado] : null;

  return (
    <Card>
      <CardHeader title="Cliente" description="Seguimiento en vivo y aprobación por WhatsApp" />
      <div className="space-y-3 p-5">
        {estadoCot && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={estadoCot.tone}>{estadoCot.label}</Badge>
            {orden.cotizacion_respondida_en && <span className="text-[0.8rem] text-ink-3">{formatoFechaHora(orden.cotizacion_respondida_en)}</span>}
          </div>
        )}
        {orden.comentario_cliente && (
          <blockquote className="rounded-lg border-l-4 border-brand bg-raised px-3 py-2 text-[0.93rem] text-ink-2">“{orden.comentario_cliente}”</blockquote>
        )}
        {orden.calificacion != null && (
          <div className="flex items-center gap-1" aria-label={`Calificación ${orden.calificacion} de 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className={n <= orden.calificacion! ? "size-5 fill-signal text-signal" : "size-5 text-line-strong"} />
            ))}
          </div>
        )}
        {orden.seguimiento_visto_en && (
          <p className="flex items-center gap-1.5 text-[0.8rem] text-ink-3">
            <Eye className="size-3.5" /> Vio su enlace {formatoFechaHora(orden.seguimiento_visto_en)}
          </p>
        )}

        {!cerrada && (
          <div className="grid gap-2">
            {listo ? (
              <Button icon={MessageCircle} disabled={!!ocupado} onClick={() => accion("listo", "avisar-listo", "Mensaje de “listo para retirar” preparado.")}>
                {orden.cliente_avisado_listo_en ? "Avisar otra vez que está listo" : "Avisar que está listo"}
              </Button>
            ) : (
              <Button
                icon={Send}
                disabled={!!ocupado || orden.detalles.length === 0}
                title={orden.detalles.length === 0 ? "Agrega trabajos o repuestos primero" : undefined}
                onClick={() => accion("cot", "enviar-cotizacion", "Presupuesto listo para enviar.")}
              >
                {orden.cotizacion_estado ? "Reenviar presupuesto" : "Enviar presupuesto para aprobar"}
              </Button>
            )}
            <Button variant="secondary" icon={MessageCircle} disabled={!!ocupado} onClick={() => accion("seg", "enlace-seguimiento", "Enlace de seguimiento listo para enviar.")}>
              Enviar seguimiento en vivo
            </Button>
          </div>
        )}
        <Button variant="ghost" size="sm" icon={Copy} className="w-full" disabled={!!ocupado} onClick={copiar}>
          Copiar enlace del cliente
        </Button>
      </div>
    </Card>
  );
}
