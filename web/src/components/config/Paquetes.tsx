"use client";

import { useEffect, useState } from "react";
import { PackagePlus, Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoMoneda } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Repuesto } from "@/lib/types";
import { Button, Card, CardHeader, EmptyState, Field, Input, Modal, Select } from "@/components/ui";

interface Item {
  tipo: "mano_obra" | "repuesto" | "servicio_externo";
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  repuesto_id: number | null;
}
interface Paquete {
  id: number;
  nombre: string;
  descripcion: string | null;
  items: Item[];
  activo: boolean;
  total: number;
}

const VACIO: Item = { tipo: "mano_obra", descripcion: "", cantidad: 1, precio_unitario: 0, repuesto_id: null };
const SUGERIDOS = ["Cambio de aceite completo", "Mantenimiento de 10 000 km", "Frenos delanteros", "ABC de motor", "Alineación y balanceo"];

/** Trabajos predefinidos que se agregan a una orden de un toque. */
export default function Paquetes() {
  const toast = useToast();
  const [lista, setLista] = useState<Paquete[] | null>(null);
  const [repuestos, setRepuestos] = useState<Repuesto[]>([]);
  const [edit, setEdit] = useState<{ id?: number; nombre: string; descripcion: string; items: Item[] } | null>(null);

  const cargar = () => api.get<Paquete[]>("/api/taller/paquetes").then(setLista).catch(() => setLista([]));
  useEffect(() => {
    cargar();
    api.get<Repuesto[]>("/api/inventario/repuestos").then(setRepuestos).catch(() => {});
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const cuerpo = { nombre: edit.nombre, descripcion: edit.descripcion || null, items: edit.items.filter((i) => i.descripcion.trim()) };
    try {
      if (edit.id) await api.patch(`/api/taller/paquetes/${edit.id}`, cuerpo);
      else await api.post("/api/taller/paquetes", cuerpo);
      setEdit(null);
      toast.ok("Paquete guardado. Ya aparece en cada orden.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar el paquete.");
    }
  }

  const cambiar = (i: number, cambios: Partial<Item>) => setEdit((e) => e && { ...e, items: e.items.map((x, j) => (j === i ? { ...x, ...cambios } : x)) });
  const total = edit?.items.reduce((t, i) => t + i.cantidad * i.precio_unitario, 0) ?? 0;

  return (
    <Card>
      <CardHeader
        title="Paquetes de servicio"
        description="Trabajos que haces seguido, con su mano de obra y repuestos, listos para agregar de un toque"
        action={
          <Button size="sm" variant="secondary" icon={Plus} onClick={() => setEdit({ nombre: "", descripcion: "", items: [{ ...VACIO }] })}>
            Nuevo paquete
          </Button>
        }
      />
      {lista && lista.length === 0 ? (
        <EmptyState icon={PackagePlus} title="Aún no hay paquetes" description={`Ideas: ${SUGERIDOS.join(", ")}.`} />
      ) : (
        <ul className="divide-y divide-line">
          {(lista ?? []).map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3">
              <button className="min-w-0 flex-1 text-left" onClick={() => setEdit({ id: p.id, nombre: p.nombre, descripcion: p.descripcion ?? "", items: p.items })}>
                <span className="block font-semibold hover:text-brand-text">{p.nombre}</span>
                <span className="text-[0.87rem] text-ink-3">{p.items.length} línea(s) · {formatoMoneda(p.total)}</span>
              </button>
              <button
                aria-label={`Borrar ${p.nombre}`}
                onClick={async () => {
                  if (!window.confirm(`¿Borrar el paquete “${p.nombre}”?`)) return;
                  await api.delete(`/api/taller/paquetes/${p.id}`);
                  cargar();
                }}
                className="rounded-lg p-1.5 text-ink-3 hover:bg-bad-soft hover:text-bad"
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Editar paquete" : "Nuevo paquete"} width="max-w-3xl">
        {edit && (
          <form onSubmit={guardar} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nombre">
                <Input required list="paquetes-sugeridos" value={edit.nombre} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} />
                <datalist id="paquetes-sugeridos">
                  {SUGERIDOS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </Field>
              <Field label="Descripción (opcional)">
                <Input value={edit.descripcion} onChange={(e) => setEdit({ ...edit, descripcion: e.target.value })} />
              </Field>
            </div>
            <div className="space-y-2">
              {edit.items.map((it, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-[9rem_1fr_4.5rem_6rem_auto]">
                  <Select value={it.tipo} onChange={(e) => cambiar(i, { tipo: e.target.value as Item["tipo"], repuesto_id: null })} aria-label="Tipo">
                    <option value="mano_obra">Mano de obra</option>
                    <option value="repuesto">Repuesto</option>
                    <option value="servicio_externo">Servicio externo</option>
                  </Select>
                  {it.tipo === "repuesto" && repuestos.length > 0 ? (
                    <Select
                      value={it.repuesto_id ?? ""}
                      aria-label="Repuesto"
                      onChange={(e) => {
                        const r = repuestos.find((x) => String(x.id) === e.target.value);
                        cambiar(i, { repuesto_id: r ? r.id : null, descripcion: r?.nombre ?? "", precio_unitario: r ? Number(r.precio_venta) : it.precio_unitario });
                      }}
                    >
                      <option value="">Elige del inventario</option>
                      {repuestos.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nombre}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input placeholder="Descripción" value={it.descripcion} onChange={(e) => cambiar(i, { descripcion: e.target.value })} aria-label="Descripción" />
                  )}
                  <Input type="number" min={0.01} step="any" value={it.cantidad} onChange={(e) => cambiar(i, { cantidad: Number(e.target.value) })} aria-label="Cantidad" />
                  <Input type="number" min={0} step="0.01" value={it.precio_unitario} onChange={(e) => cambiar(i, { precio_unitario: Number(e.target.value) })} aria-label="Precio" />
                  <Button type="button" variant="ghost" icon={Trash2} aria-label="Quitar línea" onClick={() => setEdit({ ...edit, items: edit.items.filter((_, j) => j !== i) })} />
                </div>
              ))}
              <Button type="button" size="sm" variant="ghost" icon={Plus} onClick={() => setEdit({ ...edit, items: [...edit.items, { ...VACIO }] })}>
                Agregar línea
              </Button>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-4">
              <p className="font-display text-2xl font-semibold">{formatoMoneda(total)}</p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setEdit(null)}>
                  Cancelar
                </Button>
                <Button type="submit">Guardar paquete</Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
