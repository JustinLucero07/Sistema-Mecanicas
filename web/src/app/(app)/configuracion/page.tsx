"use client";

import { useEffect, useState } from "react";
import { Building, ImageUp, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Select, Skeleton } from "@/components/ui";
import Paquetes from "@/components/config/Paquetes";

interface Org {
  nombre: string;
  ruc_identificacion: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  logo_url: string | null;
  plan: string;
  iva_pct: number;
  comision_pct: number;
  mensaje_pie: string | null;
  banco_nombre: string | null;
  banco_tipo_cuenta: string | null;
  banco_numero: string | null;
  banco_titular: string | null;
  banco_identificacion: string | null;
}

interface Sucursal {
  id: number;
  nombre: string;
  codigo: string | null;
  telefono: string | null;
  direccion: string | null;
  activa: boolean;
  es_matriz: boolean;
}

export default function ConfiguracionPage() {
  const toast = useToast();
  const [org, setOrg] = useState<Org | null>(null);
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [editSuc, setEditSuc] = useState<Sucursal | "nueva" | null>(null);

  useEffect(() => {
    api.get<Org>("/api/taller/organizacion").then(setOrg).catch(() => {});
    api.get<Sucursal[]>("/api/taller/sucursales").then(setSucursales).catch(() => {});
  }, []);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setGuardando(true);
    try {
      setOrg(
        await api.patch<Org>("/api/taller/organizacion", {
          nombre: org.nombre,
          ruc_identificacion: org.ruc_identificacion,
          telefono: org.telefono,
          email: org.email,
          direccion: org.direccion,
          iva_pct: Number(org.iva_pct),
          comision_pct: Number(org.comision_pct),
          mensaje_pie: org.mensaje_pie,
          banco_nombre: org.banco_nombre || null,
          banco_tipo_cuenta: org.banco_tipo_cuenta || null,
          banco_numero: org.banco_numero || null,
          banco_titular: org.banco_titular || null,
          banco_identificacion: org.banco_identificacion || null,
        }),
      );
      toast.ok("Datos del taller guardados.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  async function subirLogo(archivo: File) {
    const fd = new FormData();
    fd.append("logo", archivo);
    try {
      setOrg(await api.postForm<Org>("/api/taller/organizacion/logo", fd));
      toast.ok("Logo actualizado. Aparece en órdenes, proformas y en el enlace del cliente.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo subir el logo.");
    }
  }

  async function guardarSucursal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const datos = {
      nombre: fd.get("nombre"),
      codigo: fd.get("codigo") || null,
      telefono: fd.get("telefono") || null,
      direccion: fd.get("direccion") || null,
      activa: fd.get("activa") === "on",
    };
    try {
      if (editSuc === "nueva") await api.post("/api/taller/sucursales", datos);
      else if (editSuc) await api.patch(`/api/taller/sucursales/${editSuc.id}`, datos);
      setSucursales(await api.get<Sucursal[]>("/api/taller/sucursales"));
      setEditSuc(null);
      toast.ok("Sucursal guardada.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar la sucursal.");
    }
  }

  if (!org) return <Skeleton className="h-96" />;
  const set = (k: keyof Org) => (e: React.ChangeEvent<HTMLInputElement>) => setOrg({ ...org, [k]: e.target.value });

  return (
    <>
      <PageHeader title="Configuración del taller" description="Estos datos salen en las órdenes impresas, las proformas y la página que ve el cliente." actions={<Badge tone="brand">Plan {org.plan}</Badge>} />

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]">
        <Card>
          <CardHeader title="Datos del negocio" />
          <form onSubmit={guardar} className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Nombre comercial" className="sm:col-span-2">
              <Input required value={org.nombre} onChange={set("nombre")} />
            </Field>
            <Field label="RUC">
              <Input value={org.ruc_identificacion ?? ""} onChange={set("ruc_identificacion")} />
            </Field>
            <Field label="Teléfono / WhatsApp" hint="Los clientes te escriben a este número desde su enlace">
              <Input value={org.telefono ?? ""} onChange={set("telefono")} />
            </Field>
            <Field label="Correo">
              <Input type="email" value={org.email ?? ""} onChange={set("email")} />
            </Field>
            <Field label="Dirección">
              <Input value={org.direccion ?? ""} onChange={set("direccion")} />
            </Field>
            <Field label="IVA (%)">
              <Input type="number" min={0} max={100} step="0.01" value={org.iva_pct} onChange={set("iva_pct")} />
            </Field>
            <Field label="Comisión de mecánicos (%)" hint="Sobre la mano de obra cobrada; se calcula al entregar">
              <Input type="number" min={0} max={100} step="0.5" value={org.comision_pct} onChange={set("comision_pct")} />
            </Field>
            <Field label="Mensaje al pie de los documentos" className="sm:col-span-2">
              <Input value={org.mensaje_pie ?? ""} onChange={set("mensaje_pie")} placeholder="Garantía de 3 meses o 5 000 km en mano de obra" />
            </Field>
            <div className="mt-2 border-t border-line pt-4 sm:col-span-2">
              <p className="font-display text-lg font-semibold">Cobro por transferencia</p>
              <p className="text-[0.87rem] text-ink-3">El cliente ve estos datos en su enlace cuando tiene saldo, y puede subir la foto del comprobante.</p>
            </div>
            <Field label="Banco">
              <Input value={org.banco_nombre ?? ""} onChange={set("banco_nombre")} placeholder="Banco Pichincha" />
            </Field>
            <Field label="Tipo de cuenta">
              <Select value={org.banco_tipo_cuenta ?? ""} onChange={(e) => setOrg({ ...org, banco_tipo_cuenta: e.target.value })}>
                <option value="">—</option>
                <option value="ahorros">Ahorros</option>
                <option value="corriente">Corriente</option>
              </Select>
            </Field>
            <Field label="Número de cuenta">
              <Input value={org.banco_numero ?? ""} onChange={set("banco_numero")} inputMode="numeric" />
            </Field>
            <Field label="Titular">
              <Input value={org.banco_titular ?? ""} onChange={set("banco_titular")} />
            </Field>
            <Field label="Cédula o RUC del titular">
              <Input value={org.banco_identificacion ?? ""} onChange={set("banco_identificacion")} />
            </Field>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={guardando}>
                {guardando ? "Guardando…" : "Guardar cambios"}
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Logo" />
          <div className="flex flex-col items-center gap-4 p-5">
            <div className="grid size-32 place-items-center overflow-hidden rounded-2xl border border-line bg-white">
              {org.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={org.logo_url} alt="Logo del taller" className="size-full object-contain p-2" />
              ) : (
                <Building className="size-10 text-slate-300" />
              )}
            </div>
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-[0.93rem] font-semibold hover:bg-raised">
              <ImageUp className="size-4" /> Subir logo
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => e.target.files?.[0] && subirLogo(e.target.files[0])} />
            </label>
          </div>
        </Card>
      </div>

      <Paquetes />

      <Card>
        <CardHeader
          title="Sucursales"
          description="Cada orden queda en la sucursal del usuario que la abre"
          action={
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => setEditSuc("nueva")}>
              Nueva sucursal
            </Button>
          }
        />
        <ul className="divide-y divide-line">
          {sucursales.map((s) => (
            <li key={s.id}>
              <button onClick={() => setEditSuc(s)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-raised">
                <span className="flex-1">
                  <span className="font-semibold">{s.nombre}</span>
                  <span className="block text-[0.87rem] text-ink-3">{[s.direccion, s.telefono].filter(Boolean).join(" · ") || "Sin dirección"}</span>
                </span>
                {s.es_matriz && <Badge tone="brand">Matriz</Badge>}
                {!s.activa && <Badge>Inactiva</Badge>}
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <Modal open={!!editSuc} onClose={() => setEditSuc(null)} title={editSuc === "nueva" ? "Nueva sucursal" : "Editar sucursal"}>
        {editSuc && (
          <form onSubmit={guardarSucursal} className="space-y-4">
            <Field label="Nombre">
              <Input name="nombre" required defaultValue={editSuc === "nueva" ? "" : editSuc.nombre} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Código">
                <Input name="codigo" defaultValue={editSuc === "nueva" ? "" : (editSuc.codigo ?? "")} />
              </Field>
              <Field label="Teléfono">
                <Input name="telefono" defaultValue={editSuc === "nueva" ? "" : (editSuc.telefono ?? "")} />
              </Field>
            </div>
            <Field label="Dirección">
              <Input name="direccion" defaultValue={editSuc === "nueva" ? "" : (editSuc.direccion ?? "")} />
            </Field>
            <label className="flex items-center gap-2 font-semibold text-ink-2">
              <input type="checkbox" name="activa" defaultChecked={editSuc === "nueva" ? true : editSuc.activa} className="size-4 accent-[var(--brand)]" /> Activa
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditSuc(null)}>
                Cancelar
              </Button>
              <Button type="submit">Guardar</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
