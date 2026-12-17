"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Plus, TrendingDown, Truck } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoMoneda } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Proveedor } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Skeleton, Tabs, Td, Textarea, Th, cn } from "@/components/ui";

interface Prediccion {
  repuesto_id: number;
  nombre: string;
  stock_actual: number;
  stock_minimo: number;
  consumo_diario: number;
  dias_restantes: number | null;
  sugerido_comprar: number;
  proveedor_id: number | null;
  proveedor_nombre: string | null;
  costo_estimado: number;
}

function telefonoWa(n: string | null | undefined): string {
  const d = (n ?? "").replace(/\D/g, "");
  return d.startsWith("0") && d.length === 10 ? `593${d.slice(1)}` : d;
}

/** Cuándo se acaba cada repuesto al ritmo actual, y pedido sugerido por proveedor. */
export default function PrediccionYProveedores() {
  const toast = useToast();
  const [tab, setTab] = useState<"prediccion" | "proveedores">("prediccion");
  const [pred, setPred] = useState<Prediccion[] | null>(null);
  const [provs, setProvs] = useState<Proveedor[] | null>(null);
  const [edit, setEdit] = useState<Proveedor | "nuevo" | null>(null);

  const cargar = useCallback(() => {
    api.get<Prediccion[]>("/api/inventario/prediccion").then(setPred).catch(() => setPred([]));
    api.get<Proveedor[]>("/api/inventario/proveedores").then(setProvs).catch(() => setProvs([]));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  async function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const datos = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, (v as string).trim() || null]));
    try {
      if (edit === "nuevo") await api.post("/api/inventario/proveedores", datos);
      else if (edit) await api.patch(`/api/inventario/proveedores/${edit.id}`, datos);
      setEdit(null);
      toast.ok("Proveedor guardado.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar el proveedor.");
    }
  }

  function pedir(proveedorId: number | null) {
    const p = provs?.find((x) => x.id === proveedorId);
    const items = (pred ?? []).filter((x) => x.proveedor_id === proveedorId && x.sugerido_comprar > 0);
    const texto = `Hola${p?.contacto ? ` ${p.contacto}` : ""}, quisiera hacer un pedido:\n${items.map((i) => `• ${i.sugerido_comprar} × ${i.nombre}`).join("\n")}\n¡Gracias!`;
    window.open(`https://wa.me/${telefonoWa(p?.telefono)}?text=${encodeURIComponent(texto)}`, "_blank");
  }

  const urgentes = (pred ?? []).filter((p) => p.sugerido_comprar > 0);
  const grupos = [...new Set(urgentes.map((p) => p.proveedor_id))];

  return (
    <Card className="overflow-hidden">
      <div className="flex items-end justify-between px-3 pt-1">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "prediccion", label: "Qué comprar", count: urgentes.length },
            { value: "proveedores", label: "Proveedores", count: provs?.length },
          ]}
        />
        {tab === "proveedores" && (
          <Button size="sm" variant="secondary" icon={Plus} className="mb-2" onClick={() => setEdit("nuevo")}>
            Nuevo proveedor
          </Button>
        )}
      </div>

      {tab === "prediccion" &&
        (pred === null ? (
          <Skeleton className="m-4 h-32" />
        ) : urgentes.length === 0 ? (
          <EmptyState icon={TrendingDown} title="El stock alcanza para el próximo mes" description="Calculamos el consumo de los últimos 90 días en órdenes de trabajo." />
        ) : (
          <div className="space-y-4 p-4">
            {grupos.map((pid) => {
              const items = urgentes.filter((p) => p.proveedor_id === pid);
              const total = items.reduce((t, i) => t + i.costo_estimado, 0);
              return (
                <div key={pid ?? "sin"} className="rounded-xl border border-line">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-raised px-4 py-2.5">
                    <p className="flex items-center gap-2 font-semibold">
                      <Truck className="size-4 text-ink-3" /> {items[0].proveedor_nombre ?? "Sin proveedor asignado"}
                    </p>
                    <div className="flex items-center gap-3">
                      <span className="text-[0.87rem] text-ink-3">≈ {formatoMoneda(total)}</span>
                      {pid && (
                        <Button size="sm" icon={MessageCircle} onClick={() => pedir(pid)}>
                          Pedir por WhatsApp
                        </Button>
                      )}
                    </div>
                  </div>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <Th>Repuesto</Th>
                        <Th className="text-right">Stock</Th>
                        <Th className="text-right">Uso diario</Th>
                        <Th>Se acaba en</Th>
                        <Th className="text-right">Comprar</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {items.map((i) => (
                        <tr key={i.repuesto_id}>
                          <Td className="font-semibold">{i.nombre}</Td>
                          <Td className="text-right">{i.stock_actual}</Td>
                          <Td className="text-right text-ink-3">{i.consumo_diario ? i.consumo_diario.toFixed(2) : "—"}</Td>
                          <Td>
                            {i.dias_restantes == null ? (
                              <Badge tone="warn">Bajo el mínimo</Badge>
                            ) : (
                              <span className={cn("font-semibold", i.dias_restantes < 7 ? "text-bad" : i.dias_restantes < 15 ? "text-warn" : "text-ink-2")}>
                                {i.dias_restantes < 1 ? "Hoy" : `${Math.round(i.dias_restantes)} días`}
                              </span>
                            )}
                          </Td>
                          <Td className="text-right font-display text-lg font-semibold">{i.sugerido_comprar}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        ))}

      {tab === "proveedores" &&
        (provs === null ? (
          <Skeleton className="m-4 h-32" />
        ) : provs.length === 0 ? (
          <EmptyState icon={Truck} title="Sin proveedores" description="Regístralos para asignarlos a cada repuesto y pedirles por WhatsApp." />
        ) : (
          <ul className="divide-y divide-line">
            {provs.map((p) => (
              <li key={p.id}>
                <button onClick={() => setEdit(p)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-raised">
                  <span className="grid size-9 place-items-center rounded-full bg-raised text-ink-3">
                    <Truck className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{p.nombre}</span>
                    <span className="block truncate text-[0.87rem] text-ink-3">{[p.contacto, p.telefono, p.email, p.ruc && `RUC ${p.ruc}`].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "nuevo" ? "Nuevo proveedor" : "Editar proveedor"}>
        {edit && (
          <form onSubmit={guardar} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" className="sm:col-span-2">
              <Input name="nombre" required defaultValue={edit === "nuevo" ? "" : edit.nombre} />
            </Field>
            <Field label="RUC">
              <Input name="ruc" defaultValue={edit === "nuevo" ? "" : (edit.ruc ?? "")} />
            </Field>
            <Field label="Contacto">
              <Input name="contacto" defaultValue={edit === "nuevo" ? "" : (edit.contacto ?? "")} />
            </Field>
            <Field label="Teléfono / WhatsApp">
              <Input name="telefono" defaultValue={edit === "nuevo" ? "" : (edit.telefono ?? "")} />
            </Field>
            <Field label="Correo">
              <Input name="email" type="email" defaultValue={edit === "nuevo" ? "" : (edit.email ?? "")} />
            </Field>
            <Field label="Dirección" className="sm:col-span-2">
              <Input name="direccion" defaultValue={edit === "nuevo" ? "" : (edit.direccion ?? "")} />
            </Field>
            <Field label="Notas" className="sm:col-span-2">
              <Textarea name="notas" defaultValue={edit === "nuevo" ? "" : (edit.notas ?? "")} />
            </Field>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
                Cancelar
              </Button>
              <Button type="submit">Guardar</Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
