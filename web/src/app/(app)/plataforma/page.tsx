"use client";

import { useEffect, useState } from "react";
import { Building2, Plus } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoFecha, formatoFechaHora } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, Td, Th } from "@/components/ui";

interface Taller {
  id: number;
  nombre: string;
  slug: string;
  ruc_identificacion: string | null;
  telefono: string | null;
  plan: string;
  activo: boolean;
  creado_en: string | null;
  usuarios: number;
  ordenes_30_dias: number;
  ultima_actividad: string | null;
}

const PLANES = ["FREE", "BASIC", "PRO", "ENTERPRISE"];

/** Panel del dueño del SaaS: alta de talleres, planes y suspensión. */
export default function PlataformaPage() {
  const toast = useToast();
  const [talleres, setTalleres] = useState<Taller[] | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = () => api.get<Taller[]>("/api/admin/talleres").then(setTalleres).catch((e) => setError(e instanceof ApiError ? e.message : "Sin acceso."));
  useEffect(() => {
    cargar();
  }, []);

  async function crear(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api.post("/api/admin/talleres", Object.fromEntries(fd.entries()));
      setNuevo(false);
      toast.ok("Taller creado. Comparte el correo y la contraseña con su administrador.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo crear el taller.");
    }
  }

  async function cambiar(t: Taller, datos: Partial<Taller>) {
    if (datos.activo === false && !window.confirm(`¿Suspender ${t.nombre}? Sus usuarios no podrán entrar.`)) return;
    try {
      await api.patch(`/api/admin/talleres/${t.id}`, datos);
      toast.ok("Taller actualizado.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo actualizar.");
    }
  }

  if (error) return <EmptyState icon={Building2} title="Solo para el administrador de la plataforma" description={error} />;

  return (
    <>
      <PageHeader
        title="Talleres"
        description="Clientes del servicio: alta, plan y suspensión."
        actions={
          <Button icon={Plus} onClick={() => setNuevo(true)}>
            Dar de alta un taller
          </Button>
        }
      />
      {!talleres ? (
        <Skeleton className="h-64" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[48rem]">
            <thead className="border-b border-line">
              <tr>
                <Th>Taller</Th>
                <Th>Plan</Th>
                <Th className="text-right">Usuarios</Th>
                <Th className="text-right">Órdenes 30 días</Th>
                <Th>Última actividad</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {talleres.map((t) => (
                <tr key={t.id}>
                  <Td>
                    <p className="font-semibold">{t.nombre}</p>
                    <p className="text-[0.87rem] text-ink-3">
                      {t.ruc_identificacion ?? t.slug} · desde {formatoFecha(t.creado_en)}
                    </p>
                  </Td>
                  <Td>
                    <Select value={t.plan} onChange={(e) => cambiar(t, { plan: e.target.value })} className="h-8 w-32" aria-label="Plan">
                      {PLANES.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </Select>
                  </Td>
                  <Td className="text-right">{t.usuarios}</Td>
                  <Td className="text-right font-semibold">{t.ordenes_30_dias}</Td>
                  <Td className="text-ink-2">{t.ultima_actividad ? formatoFechaHora(t.ultima_actividad) : "Sin uso"}</Td>
                  <Td>
                    <button onClick={() => cambiar(t, { activo: !t.activo })} title={t.activo ? "Suspender" : "Reactivar"}>
                      <Badge tone={t.activo ? "ok" : "bad"}>{t.activo ? "Activo" : "Suspendido"}</Badge>
                    </button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={nuevo} onClose={() => setNuevo(false)} title="Dar de alta un taller" width="max-w-xl">
        <form onSubmit={crear} className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre del taller" className="sm:col-span-2">
            <Input name="nombre" required />
          </Field>
          <Field label="RUC">
            <Input name="ruc" />
          </Field>
          <Field label="Teléfono">
            <Input name="telefono" />
          </Field>
          <Field label="Dirección">
            <Input name="direccion" />
          </Field>
          <Field label="Plan">
            <Select name="plan" defaultValue="BASIC">
              {PLANES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
          </Field>
          <Field label="Nombre del administrador">
            <Input name="admin_nombre" required />
          </Field>
          <Field label="Correo del administrador">
            <Input name="admin_email" type="email" required />
          </Field>
          <Field label="Contraseña inicial" hint="10 caracteres o más, con letras y números" className="sm:col-span-2">
            <Input name="admin_password" type="password" required minLength={10} autoComplete="new-password" />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setNuevo(false)}>
              Cancelar
            </Button>
            <Button type="submit">Crear taller</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
