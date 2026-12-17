"use client";

import { useState } from "react";
import { FileText, Printer, Trash2, Upload, Wrench } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { etiqueta, formatoFecha, formatoKm } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Vehiculo } from "@/lib/types";
import { Button, ButtonLink, Card, CardHeader, EmptyState, Field, Input, Select } from "@/components/ui";

const TIPOS = ["matricula", "seguro", "factura", "peritaje", "manual", "otro"];

/** Documentos del vehículo (matrícula, seguro, facturas) y su próximo mantenimiento. */
export function Documentos({ vehiculo, onCambio }: { vehiculo: Vehiculo; onCambio: () => void }) {
  const toast = useToast();
  const [subiendo, setSubiendo] = useState(false);

  async function subir(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!(fd.get("archivo") as File)?.size) return;
    setSubiendo(true);
    try {
      await api.postForm(`/api/vehiculos/${vehiculo.id}/documentos`, fd);
      form.reset();
      toast.ok("Documento guardado.");
      onCambio();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo subir el documento.");
    } finally {
      setSubiendo(false);
    }
  }

  async function eliminar(id: number) {
    if (!window.confirm("¿Eliminar este documento?")) return;
    await api.delete(`/api/vehiculos/${vehiculo.id}/documentos/${id}`).catch(() => {});
    onCambio();
  }

  const docs = vehiculo.documentos ?? [];
  return (
    <Card className="p-5">
      <form onSubmit={subir} className="grid items-end gap-2 sm:grid-cols-[1fr_10rem_1fr_auto]">
        <Field label="Nombre">
          <Input name="nombre" required placeholder="Matrícula 2026" />
        </Field>
        <Field label="Tipo">
          <Select name="tipo" defaultValue="matricula">
            {TIPOS.map((t) => (
              <option key={t} value={t}>
                {t === "matricula" ? "Matrícula" : etiqueta(t)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Archivo (PDF o foto)">
          <Input name="archivo" type="file" accept="application/pdf,image/*" required className="py-1.5" />
        </Field>
        <Button type="submit" icon={Upload} disabled={subiendo}>
          {subiendo ? "Subiendo…" : "Subir"}
        </Button>
      </form>
      {docs.length === 0 ? (
        <EmptyState icon={FileText} title="Sin documentos" description="Guarda aquí la matrícula, la póliza de seguro o facturas anteriores del vehículo." />
      ) : (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <FileText className="size-5 text-ink-3" />
              <a href={d.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1">
                <span className="block truncate font-semibold hover:text-brand-text">{d.nombre}</span>
                <span className="text-[0.87rem] text-ink-3">
                  {d.tipo === "matricula" ? "Matrícula" : etiqueta(d.tipo)} · {formatoFecha(d.creado_en)}
                </span>
              </a>
              <button onClick={() => eliminar(d.id)} aria-label={`Eliminar ${d.nombre}`} className="rounded-lg p-1.5 text-ink-3 hover:bg-bad-soft hover:text-bad">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Mantenimiento({ vehiculo, ultimaOrdenId, onCambio }: { vehiculo: Vehiculo; ultimaOrdenId?: number; onCambio: () => void }) {
  const toast = useToast();
  const [km, setKm] = useState(vehiculo.proximo_mantenimiento_km ? String(vehiculo.proximo_mantenimiento_km) : "");
  const [fecha, setFecha] = useState(vehiculo.proximo_mantenimiento_fecha ?? "");

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api.patch(`/api/vehiculos/${vehiculo.id}`, { proximo_mantenimiento_km: km ? Number(km) : null, proximo_mantenimiento_fecha: fecha || null });
      toast.ok("Próximo mantenimiento guardado.");
      onCambio();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar.");
    }
  }

  return (
    <Card>
      <CardHeader
        title="Próximo mantenimiento"
        description="Se programa solo al entregar (+5 000 km o 6 meses). Con esto se generan los recordatorios."
        action={
          ultimaOrdenId && (
            <ButtonLink href={`/imprimir/orden/${ultimaOrdenId}?tipo=sticker`} target="_blank" size="sm" variant="secondary" icon={Printer}>
              Calcomanía QR
            </ButtonLink>
          )
        }
      />
      <form onSubmit={guardar} className="grid items-end gap-3 p-5 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="Kilometraje" hint={vehiculo.kilometraje_actual ? `Actual: ${formatoKm(vehiculo.kilometraje_actual)}` : undefined}>
          <Input type="number" min={0} value={km} onChange={(e) => setKm(e.target.value)} />
        </Field>
        <Field label="Fecha">
          <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" icon={Wrench}>
          Guardar
        </Button>
      </form>
    </Card>
  );
}
