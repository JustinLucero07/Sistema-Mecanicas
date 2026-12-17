"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { HandCoins, MessageCircle, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoFecha, formatoMoneda, nombreCliente } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Proveedor } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Skeleton, Tabs, Td, Th, cn } from "@/components/ui";

type Estado = "pendiente" | "parcial" | "pagado" | "vencido";
interface Cobrar {
  id: number;
  monto_total: number;
  monto_pagado: number;
  saldo: number;
  fecha_vencimiento: string | null;
  estado: Estado;
  cliente: { id: number; nombre: string; apellidos: string | null; telefono: string | null; whatsapp: string | null } | null;
  orden: { id: number; numero_orden: string | null } | null;
}
interface Pagar {
  id: number;
  concepto: string;
  monto_total: number;
  monto_pagado: number;
  saldo: number;
  fecha_vencimiento: string | null;
  estado: Estado;
  proveedor: { id: number; nombre: string; telefono: string | null } | null;
}
interface Comision {
  id: number;
  orden_id: number;
  numero_orden: string | null;
  placa: string | null;
  mecanico_id: number;
  mecanico_nombre: string;
  porcentaje: number;
  monto: number;
  estado: "pendiente" | "pagado";
  fecha: string | null;
}

type Tab = "cobrar" | "pagar" | "comisiones";

function vencida(fecha: string | null, estado: Estado) {
  return !!fecha && estado !== "pagado" && new Date(fecha) < new Date(new Date().toDateString());
}

function telefonoWa(n: string | null | undefined): string {
  const d = (n ?? "").replace(/\D/g, "");
  return d.startsWith("0") && d.length === 10 ? `593${d.slice(1)}` : d;
}

/** Cuentas por cobrar, por pagar y comisiones del equipo. */
export default function CuentasYComisiones({ tabInicial }: { tabInicial?: Tab }) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(tabInicial ?? "cobrar");
  const [cobrar, setCobrar] = useState<Cobrar[] | null>(null);
  const [pagar, setPagar] = useState<Pagar[] | null>(null);
  const [comisiones, setComisiones] = useState<Comision[] | null>(null);
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [abono, setAbono] = useState<{ tipo: "cobrar" | "pagar"; id: number; saldo: number; nombre: string } | null>(null);
  const [montoAbono, setMontoAbono] = useState("");
  const [nuevaDeuda, setNuevaDeuda] = useState(false);
  const [seleccion, setSeleccion] = useState<number[]>([]);
  const [verPagadas, setVerPagadas] = useState(false);

  const cargar = useCallback(() => {
    api.get<Cobrar[]>("/api/financiero/cuentas-por-cobrar").then(setCobrar).catch(() => setCobrar([]));
    api.get<Pagar[]>("/api/financiero/cuentas-por-pagar").then(setPagar).catch(() => setPagar([]));
    api.get<Comision[]>("/api/taller/comisiones").then(setComisiones).catch(() => setComisiones([]));
  }, []);

  useEffect(() => {
    cargar();
    api.get<Proveedor[]>("/api/inventario/proveedores").then(setProveedores).catch(() => {});
  }, [cargar]);

  async function registrarAbono(e: React.FormEvent) {
    e.preventDefault();
    if (!abono) return;
    try {
      const ruta = abono.tipo === "cobrar" ? "cuentas-por-cobrar" : "cuentas-por-pagar";
      await api.post(`/api/financiero/${ruta}/${abono.id}/pagos`, { monto: Number(montoAbono) });
      toast.ok(`Abono de ${formatoMoneda(Number(montoAbono))} registrado.`);
      setAbono(null);
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo registrar el abono.");
    }
  }

  async function crearDeuda(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api.post("/api/financiero/cuentas-por-pagar", {
        proveedor_id: Number(fd.get("proveedor_id")),
        concepto: fd.get("concepto"),
        monto_total: Number(fd.get("monto_total")),
        fecha_vencimiento: fd.get("fecha_vencimiento") || null,
      });
      setNuevaDeuda(false);
      toast.ok("Deuda registrada.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo registrar.");
    }
  }

  async function pagarComisiones() {
    try {
      await api.post("/api/taller/comisiones/pagar", { ids: seleccion });
      toast.ok(`${seleccion.length} comisión(es) liquidadas. Se registró el egreso de sueldos.`);
      setSeleccion([]);
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo liquidar.");
    }
  }

  const cobrarVisibles = (cobrar ?? []).filter((c) => verPagadas || c.estado !== "pagado");
  const pagarVisibles = (pagar ?? []).filter((c) => verPagadas || c.estado !== "pagado");
  const comisionesPend = (comisiones ?? []).filter((c) => c.estado === "pendiente");
  const totalSel = comisionesPend.filter((c) => seleccion.includes(c.id)).reduce((t, c) => t + c.monto, 0);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-end justify-between gap-2 px-3 pt-1">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "cobrar", label: "Por cobrar", count: (cobrar ?? []).filter((c) => c.estado !== "pagado").length },
            { value: "pagar", label: "Por pagar", count: (pagar ?? []).filter((c) => c.estado !== "pagado").length },
            { value: "comisiones", label: "Comisiones", count: comisionesPend.length },
          ]}
        />
        <div className="flex items-center gap-3 pb-2">
          {tab !== "comisiones" && (
            <label className="flex items-center gap-1.5 text-[0.87rem] text-ink-3">
              <input type="checkbox" checked={verPagadas} onChange={(e) => setVerPagadas(e.target.checked)} className="accent-[var(--brand)]" /> Ver pagadas
            </label>
          )}
          {tab === "pagar" && (
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setNuevaDeuda(true)}>
              Registrar deuda
            </Button>
          )}
          {tab === "comisiones" && seleccion.length > 0 && (
            <Button size="sm" icon={HandCoins} onClick={pagarComisiones}>
              Liquidar {formatoMoneda(totalSel)}
            </Button>
          )}
        </div>
      </div>

      {tab === "cobrar" &&
        (cobrar === null ? (
          <Skeleton className="m-4 h-32" />
        ) : cobrarVisibles.length === 0 ? (
          <EmptyState icon={HandCoins} title="Nadie le debe al taller" description="Cuando una orden queda con saldo, aparece aquí." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem]">
              <thead className="border-y border-line">
                <tr>
                  <Th>Cliente</Th>
                  <Th>Orden</Th>
                  <Th>Vence</Th>
                  <Th className="text-right">Total</Th>
                  <Th className="text-right">Saldo</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cobrarVisibles.map((c) => {
                  const venc = vencida(c.fecha_vencimiento, c.estado);
                  const msg = `Hola ${c.cliente?.nombre ?? ""}, le recordamos que tiene un saldo pendiente de ${formatoMoneda(c.saldo)} con el taller${c.orden?.numero_orden ? ` (orden ${c.orden.numero_orden})` : ""}. ¡Gracias!`;
                  return (
                    <tr key={c.id}>
                      <Td className="font-semibold">{c.cliente ? nombreCliente(c.cliente) : "—"}</Td>
                      <Td>
                        {c.orden ? (
                          <Link href={`/ordenes/${c.orden.id}`} className="text-brand-text hover:underline">
                            {c.orden.numero_orden ?? `OT-${c.orden.id}`}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </Td>
                      <Td className={cn(venc ? "font-semibold text-bad" : "text-ink-2")}>{c.fecha_vencimiento ? formatoFecha(c.fecha_vencimiento) : "Sin fecha"}</Td>
                      <Td className="text-right text-ink-2">{formatoMoneda(c.monto_total)}</Td>
                      <Td className="text-right font-semibold">
                        {c.estado === "pagado" ? <Badge tone="ok">Pagado</Badge> : formatoMoneda(c.saldo)}
                        {venc && <Badge tone="bad">Vencida</Badge>}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        {c.estado !== "pagado" && (
                          <>
                            {(c.cliente?.whatsapp || c.cliente?.telefono) && (
                              <a
                                href={`https://wa.me/${telefonoWa(c.cliente.whatsapp ?? c.cliente.telefono)}?text=${encodeURIComponent(msg)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mr-1 inline-grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-raised hover:text-ok"
                                aria-label="Recordar por WhatsApp"
                                title="Recordar por WhatsApp"
                              >
                                <MessageCircle className="size-4" />
                              </a>
                            )}
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setAbono({ tipo: "cobrar", id: c.id, saldo: c.saldo, nombre: c.cliente ? nombreCliente(c.cliente) : "" });
                                setMontoAbono(String(c.saldo));
                              }}
                            >
                              Abonar
                            </Button>
                          </>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "pagar" &&
        (pagar === null ? (
          <Skeleton className="m-4 h-32" />
        ) : pagarVisibles.length === 0 ? (
          <EmptyState icon={HandCoins} title="Sin deudas con proveedores" description="Registra compras a crédito para no olvidar sus vencimientos." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem]">
              <thead className="border-y border-line">
                <tr>
                  <Th>Proveedor</Th>
                  <Th>Concepto</Th>
                  <Th>Vence</Th>
                  <Th className="text-right">Saldo</Th>
                  <Th />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagarVisibles.map((c) => {
                  const venc = vencida(c.fecha_vencimiento, c.estado);
                  return (
                    <tr key={c.id}>
                      <Td className="font-semibold">{c.proveedor?.nombre ?? "—"}</Td>
                      <Td className="text-ink-2">{c.concepto}</Td>
                      <Td className={cn(venc ? "font-semibold text-bad" : "text-ink-2")}>{c.fecha_vencimiento ? formatoFecha(c.fecha_vencimiento) : "Sin fecha"}</Td>
                      <Td className="text-right font-semibold">{c.estado === "pagado" ? <Badge tone="ok">Pagado</Badge> : formatoMoneda(c.saldo)}</Td>
                      <Td className="text-right">
                        {c.estado !== "pagado" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setAbono({ tipo: "pagar", id: c.id, saldo: c.saldo, nombre: c.proveedor?.nombre ?? "" });
                              setMontoAbono(String(c.saldo));
                            }}
                          >
                            Pagar
                          </Button>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}

      {tab === "comisiones" &&
        (comisiones === null ? (
          <Skeleton className="m-4 h-32" />
        ) : comisiones.length === 0 ? (
          <EmptyState icon={HandCoins} title="Sin comisiones todavía" description="Se calculan solas al entregar una orden con mecánico asignado, según el % configurado." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem]">
              <thead className="border-y border-line">
                <tr>
                  <Th className="w-10" />
                  <Th>Mecánico</Th>
                  <Th>Orden</Th>
                  <Th>Entregada</Th>
                  <Th className="text-right">Comisión</Th>
                  <Th>Estado</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {comisiones.map((c) => (
                  <tr key={c.id}>
                    <Td>
                      {c.estado === "pendiente" && (
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar comisión de ${c.mecanico_nombre}`}
                          checked={seleccion.includes(c.id)}
                          onChange={(e) => setSeleccion((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))}
                          className="size-4 accent-[var(--brand)]"
                        />
                      )}
                    </Td>
                    <Td className="font-semibold">{c.mecanico_nombre}</Td>
                    <Td>
                      <Link href={`/ordenes/${c.orden_id}`} className="text-brand-text hover:underline">
                        {c.placa} · {c.numero_orden}
                      </Link>
                    </Td>
                    <Td className="text-ink-2">{formatoFecha(c.fecha)}</Td>
                    <Td className="text-right font-semibold">
                      {formatoMoneda(c.monto)} <span className="text-[0.8rem] font-normal text-ink-3">({c.porcentaje}%)</span>
                    </Td>
                    <Td>
                      <Badge tone={c.estado === "pagado" ? "ok" : "warn"}>{c.estado === "pagado" ? "Pagada" : "Pendiente"}</Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      <Modal open={!!abono} onClose={() => setAbono(null)} title={abono?.tipo === "cobrar" ? "Registrar abono del cliente" : "Registrar pago al proveedor"} description={abono ? `${abono.nombre} · saldo ${formatoMoneda(abono.saldo)}` : ""}>
        <form onSubmit={registrarAbono} className="space-y-4">
          <Field label="Monto">
            <Input type="number" min={0.01} max={abono?.saldo} step="0.01" required value={montoAbono} onChange={(e) => setMontoAbono(e.target.value)} autoFocus />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setAbono(null)}>
              Cancelar
            </Button>
            <Button type="submit">Registrar</Button>
          </div>
        </form>
      </Modal>

      <Modal open={nuevaDeuda} onClose={() => setNuevaDeuda(false)} title="Registrar deuda con proveedor">
        <form onSubmit={crearDeuda} className="space-y-4">
          <Field label="Proveedor">
            <Select name="proveedor_id" required>
              <option value="">{proveedores.length ? "Elige un proveedor" : "Primero crea proveedores en Inventario"}</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Concepto">
            <Input name="concepto" required placeholder="Factura 001-002-345 de filtros" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto">
              <Input name="monto_total" type="number" min={0.01} step="0.01" required />
            </Field>
            <Field label="Vence">
              <Input name="fecha_vencimiento" type="date" />
            </Field>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setNuevaDeuda(false)}>
              Cancelar
            </Button>
            <Button type="submit">Registrar</Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}
