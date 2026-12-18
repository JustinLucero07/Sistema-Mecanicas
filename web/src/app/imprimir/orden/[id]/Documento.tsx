"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { etiqueta, formatoFecha, formatoFechaHora, formatoKm, formatoMoneda, nombreCliente } from "@/lib/format";
import type { EnlaceCliente, OrdenTrabajo } from "@/lib/types";
import DamageMap, { leerDanos } from "@/components/DamageMap";
import { Button, cn } from "@/components/ui";

interface Org {
  nombre: string;
  ruc_identificacion: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  logo_url: string | null;
  mensaje_pie: string | null;
}

const TITULO = { orden: "Orden de trabajo", proforma: "Proforma", sticker: "Calcomanía de servicio" } as const;
const COMBUSTIBLE: Record<number, string> = { 0: "Reserva", 25: "1/4", 50: "1/2", 75: "3/4", 100: "Lleno" };

/** Documento imprimible con la marca del taller y un QR al seguimiento en línea. */
export default function Documento({ ordenId, tipo }: { ordenId: number; tipo: keyof typeof TITULO }) {
  const [orden, setOrden] = useState<OrdenTrabajo | null>(null);
  const [org, setOrg] = useState<Org | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<OrdenTrabajo>(`/api/ordenes/${ordenId}`),
      api.get<Org>("/api/taller/organizacion"),
      api.post<EnlaceCliente>(`/api/ordenes/${ordenId}/enlace-seguimiento?enviar=false`),
    ])
      .then(async ([o, g, enlace]) => {
        setOrden(o);
        setOrg(g);
        setQr(await QRCode.toDataURL(enlace.url, { margin: 0, width: 320, errorCorrectionLevel: "M" }));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "Inicia sesión para imprimir."));
  }, [ordenId]);

  useEffect(() => {
    if (orden && org && qr) {
      const t = window.setTimeout(() => window.print(), 400);
      return () => window.clearTimeout(t);
    }
  }, [orden, org, qr]);

  if (error) return <p className="p-10 text-center">{error}</p>;
  if (!orden || !org) return <p className="p-10 text-center text-ink-3">Preparando documento…</p>;

  const v = orden.vehiculo;
  const cliente = orden.cliente ?? v?.cliente;
  const numero = orden.numero_orden ?? `OT-${orden.id}`;
  const lineas = orden.detalles.filter((d) => tipo === "proforma" || d.aprobado !== false);

  if (tipo === "sticker") {
    return (
      <div className="min-h-screen bg-white p-8 text-black">
        <BarraImprimir />
        <div className="mx-auto w-[9cm] rounded-2xl border-2 border-black p-5 text-center">
          <p className="text-[0.75rem] font-bold tracking-[0.2em] uppercase">{org.nombre}</p>
          <p className="mt-2 font-display text-2xl font-bold">Próximo servicio</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-left">
            <div className="rounded-lg bg-black px-3 py-2 text-white">
              <p className="text-[0.65rem] uppercase opacity-70">Kilometraje</p>
              <p className="font-display text-xl font-bold">{v?.proximo_mantenimiento_km ? formatoKm(v.proximo_mantenimiento_km) : "—"}</p>
            </div>
            <div className="rounded-lg bg-black px-3 py-2 text-white">
              <p className="text-[0.65rem] uppercase opacity-70">Fecha</p>
              <p className="font-display text-xl font-bold">{v?.proximo_mantenimiento_fecha ? formatoFecha(v.proximo_mantenimiento_fecha) : "—"}</p>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR del historial" className="mx-auto mt-4 size-32" />}
          <p className="mt-2 text-[0.7rem]">Escanee para ver el trabajo realizado</p>
          <p className="mt-2 font-display text-lg font-bold tracking-wider">{v?.placa}</p>
          {org.telefono && <p className="text-[0.75rem]">Citas: {org.telefono}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-[13px] text-black">
      <BarraImprimir />
      <article className="mx-auto max-w-[21cm] p-8 print:p-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {org.logo_url && <img src={org.logo_url} alt="" className="h-16 w-auto object-contain" />}
            <div>
              <p className="font-display text-2xl font-bold">{org.nombre}</p>
              <p className="text-[11px] text-neutral-600">
                {[org.ruc_identificacion && `RUC ${org.ruc_identificacion}`, org.direccion, org.telefono, org.email].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-display text-xl font-bold uppercase">{TITULO[tipo]}</p>
            <p className="font-semibold">{numero}</p>
            <p className="text-[11px] text-neutral-600">{formatoFechaHora(tipo === "proforma" ? new Date().toISOString() : orden.fecha_ingreso)}</p>
          </div>
        </header>

        <section className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <h2 className="mb-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Cliente</h2>
            <p className="font-semibold">{nombreCliente(cliente)}</p>
            <p>{[cliente?.cedula_ruc, cliente?.telefono ?? cliente?.whatsapp].filter(Boolean).join(" · ")}</p>
            {cliente?.direccion && <p>{cliente.direccion}</p>}
          </div>
          <div>
            <h2 className="mb-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Vehículo</h2>
            <p className="font-semibold">
              {v?.placa} · {[v?.marca, v?.modelo, v?.anio].filter(Boolean).join(" ")}
            </p>
            <p>{[v?.color, v?.vin_chasis && `VIN ${v.vin_chasis}`, orden.kilometraje_ingreso && formatoKm(orden.kilometraje_ingreso)].filter(Boolean).join(" · ")}</p>
          </div>
        </section>

        {(orden.motivo_ingreso || orden.diagnostico) && (
          <section className="mt-4 grid grid-cols-2 gap-6">
            {orden.motivo_ingreso && (
              <div>
                <h2 className="mb-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Motivo de ingreso</h2>
                <p>{orden.motivo_ingreso}</p>
              </div>
            )}
            {orden.diagnostico && (
              <div>
                <h2 className="mb-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Diagnóstico</h2>
                <p className="whitespace-pre-line">{orden.diagnostico}</p>
              </div>
            )}
          </section>
        )}

        <table className="mt-5 w-full border-collapse">
          <thead>
            <tr className="border-y border-black text-left text-[11px] uppercase">
              <th className="py-1.5">Descripción</th>
              <th className="py-1.5">Tipo</th>
              <th className="py-1.5 text-right">Cant.</th>
              <th className="py-1.5 text-right">P. unit.</th>
              <th className="py-1.5 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {lineas.map((d) => (
              <tr key={d.id} className="border-b border-neutral-200">
                <td className="py-1.5">{d.descripcion}</td>
                <td className="py-1.5 text-neutral-600">{etiqueta(d.tipo)}</td>
                <td className="py-1.5 text-right">{d.cantidad}</td>
                <td className="py-1.5 text-right">{formatoMoneda(d.precio_unitario)}</td>
                <td className="py-1.5 text-right font-semibold">{formatoMoneda(d.subtotal)}</td>
              </tr>
            ))}
            {lineas.length === 0 && (
              <tr>
                <td colSpan={5} className="py-4 text-center text-neutral-500">
                  Sin trabajos registrados todavía.
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="mt-3 flex items-start justify-between gap-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="QR de seguimiento" className="size-24" />}
            <p className="max-w-[18ch] text-[11px] text-neutral-600">Escanee para ver el avance, las fotos y aprobar el presupuesto.</p>
          </div>
          <dl className="w-60 space-y-0.5">
            <Fila k="Subtotal" v={formatoMoneda(orden.subtotal)} />
            {(orden.descuento ?? 0) > 0 && <Fila k="Descuento" v={`−${formatoMoneda(orden.descuento)}`} />}
            {(orden.impuestos ?? 0) > 0 && <Fila k="IVA" v={formatoMoneda(orden.impuestos)} />}
            <div className="flex justify-between border-t border-black pt-1 font-display text-lg font-bold">
              <dt>Total</dt>
              <dd>{formatoMoneda(orden.total)}</dd>
            </div>
            {tipo === "orden" && (orden.monto_pagado ?? 0) > 0 && (
              <>
                <Fila k="Abonado" v={formatoMoneda(orden.monto_pagado)} />
                <Fila k="Saldo" v={formatoMoneda(orden.saldo_pendiente)} />
              </>
            )}
          </dl>
        </div>

        {tipo === "orden" && (
          <section className="mt-5 grid grid-cols-[auto_1fr] gap-6 border-t border-neutral-300 pt-4">
            <div className="text-neutral-700">
              <h2 className="mb-1 text-[11px] font-bold tracking-wider text-neutral-500 uppercase">Estado al ingresar</h2>
              <DamageMap marcas={leerDanos(orden.checklist_recepcion?.danos_graficos_json)} soloLectura className="!flex-row" />
            </div>
            <div className="space-y-2">
              {orden.checklist_recepcion && (
                <p>
                  <b>Combustible:</b> {COMBUSTIBLE[orden.checklist_recepcion.nivel_combustible] ?? `${orden.checklist_recepcion.nivel_combustible}%`}
                  {" · "}
                  <b>Accesorios:</b>{" "}
                  {[
                    orden.checklist_recepcion.radio && "radio",
                    orden.checklist_recepcion.herramientas && "herramientas",
                    orden.checklist_recepcion.gato_palanca && "gato",
                    orden.checklist_recepcion.llanta_emergencia && "llanta de emergencia",
                  ]
                    .filter(Boolean)
                    .join(", ") || "ninguno"}
                </p>
              )}
              {orden.checklist_recepcion?.observaciones_recepcion && (
                <p>
                  <b>Observaciones:</b> {orden.checklist_recepcion.observaciones_recepcion}
                </p>
              )}
            </div>
          </section>
        )}

        <section className={cn("mt-8 grid gap-10", tipo === "orden" ? "grid-cols-2" : "grid-cols-1")}>
          {tipo === "orden" ? (
            <>
              <Firma titulo="Firma del cliente (recepción)" url={orden.firma_cliente_url} />
              <Firma titulo="Firma del cliente (entrega)" url={orden.firma_entrega_url} />
            </>
          ) : (
            <p className="text-[11px] text-neutral-600">Proforma válida por 15 días. Los precios pueden variar según disponibilidad de repuestos.</p>
          )}
        </section>
        {org.mensaje_pie && <p className="mt-6 text-center text-[11px] text-neutral-600">{org.mensaje_pie}</p>}
      </article>
    </div>
  );
}

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-neutral-600">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function Firma({ titulo, url }: { titulo: string; url?: string | null }) {
  return (
    <div className="text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <div className="flex h-16 items-end justify-center">{url && <img src={url} alt="" className="max-h-16" />}</div>
      <div className="border-t border-black pt-1 text-[11px]">{titulo}</div>
    </div>
  );
}

function BarraImprimir() {
  return (
    <div className="no-print sticky top-0 z-10 flex justify-center gap-2 border-b border-neutral-200 bg-white/90 p-3 backdrop-blur">
      <Button icon={Printer} onClick={() => window.print()}>
        Imprimir o guardar PDF
      </Button>
    </div>
  );
}
