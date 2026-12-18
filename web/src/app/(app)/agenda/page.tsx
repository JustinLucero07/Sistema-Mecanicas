"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, ClipboardPlus, MessageCircle, Plus, Trash2, Warehouse } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { nombreCliente } from "@/lib/format";
import { useToast } from "@/lib/toast";
import type { Cliente, OrdenTrabajo, Vehiculo } from "@/lib/types";
import { esAdmin } from "@/components/ProtectedShell";
import { Badge, Button, Card, CardHeader, Field, Input, Modal, PageHeader, Plate, Select, Skeleton, Textarea, cn } from "@/components/ui";

interface Cita {
  id: number;
  cliente_id: number;
  vehiculo_id: number | null;
  bahia_id: number | null;
  mecanico_asignado_id: number | null;
  fecha_inicio: string;
  fecha_fin: string | null;
  tipo_servicio: string;
  estado: "programada" | "confirmada" | "completada" | "cancelada" | "no_asistio";
  notas: string | null;
  cliente: { id: number; nombre: string; apellidos: string | null; telefono: string | null; whatsapp: string | null } | null;
  vehiculo: { id: number; placa: string; marca: string | null; modelo: string | null } | null;
  mecanico: { id: number; nombre: string } | null;
}

interface Bahia {
  id: number;
  nombre: string;
  tipo: string | null;
  estado: "disponible" | "ocupada" | "mantenimiento" | "reservada";
  vehiculo_actual_id: number | null;
  vehiculo_actual: { placa: string; marca: string | null; modelo: string | null } | null;
}

const ESTADO_CITA: Record<Cita["estado"], { label: string; tone: "info" | "ok" | "neutral" | "bad" | "warn"; borde: string }> = {
  programada: { label: "Programada", tone: "info", borde: "border-l-info" },
  confirmada: { label: "Confirmada", tone: "ok", borde: "border-l-ok" },
  completada: { label: "Atendida", tone: "neutral", borde: "border-l-line-strong" },
  cancelada: { label: "Cancelada", tone: "bad", borde: "border-l-bad" },
  no_asistio: { label: "No asistió", tone: "warn", borde: "border-l-signal" },
};

const ESTADO_BAHIA: Record<Bahia["estado"], { label: string; clase: string }> = {
  disponible: { label: "Libre", clase: "bg-ok-soft text-ok" },
  ocupada: { label: "Ocupada", clase: "bg-brand-soft text-brand-text" },
  reservada: { label: "Reservada", clase: "bg-info-soft text-info" },
  mantenimiento: { label: "Mantenimiento", clase: "bg-warn-soft text-warn" },
};

const SERVICIOS = ["Mantenimiento preventivo", "Cambio de aceite", "Revisión de frenos", "Alineación y balanceo", "Diagnóstico electrónico", "ABC de motor"];

function lunes(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
  return r;
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function AgendaInterna() {
  const { sesion } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [semana, setSemana] = useState(() => lunes(new Date()));
  const [citas, setCitas] = useState<Cita[] | null>(null);
  const [bahias, setBahias] = useState<Bahia[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [mecanicos, setMecanicos] = useState<{ id: number; nombre: string }[]>([]);
  const [abiertas, setAbiertas] = useState<OrdenTrabajo[]>([]);
  const [modal, setModal] = useState(params.get("nueva") === "1");
  const [detalle, setDetalle] = useState<Cita | null>(null);
  const [bahiaModal, setBahiaModal] = useState<Bahia | "nueva" | null>(null);
  const [form, setForm] = useState({ cliente_id: "", vehiculo_id: "", fecha: iso(new Date()), hora: "09:00", duracion: "60", tipo_servicio: SERVICIOS[0], mecanico_asignado_id: "", bahia_id: "", notas: "" });
  const [guardando, setGuardando] = useState(false);

  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(semana.getFullYear(), semana.getMonth(), semana.getDate() + i)), [semana]);

  const cargar = useCallback(() => {
    const hasta = new Date(semana);
    hasta.setDate(hasta.getDate() + 6);
    api.get<Cita[]>(`/api/agenda/citas?desde=${iso(semana)}&hasta=${iso(hasta)}`).then(setCitas).catch(() => setCitas([]));
    api.get<Bahia[]>("/api/agenda/bahias").then(setBahias).catch(() => {});
  }, [semana]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    api.get<Cliente[]>("/api/clientes").then(setClientes).catch(() => {});
    api.get<Vehiculo[]>("/api/vehiculos").then(setVehiculos).catch(() => {});
    api.get<OrdenTrabajo[]>("/api/ordenes?abiertas=true").then(setAbiertas).catch(() => {});
    api
      .get<{ id: number; nombre: string; rol: string; activo: boolean }[]>("/api/usuarios")
      .then((u) => setMecanicos(u.filter((x) => x.activo && x.rol === "mecanico")))
      .catch(() => {});
  }, []);

  const vehiculosCliente = vehiculos.filter((v) => String(v.cliente_id) === form.cliente_id);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setGuardando(true);
    try {
      const inicio = new Date(`${form.fecha}T${form.hora}:00`);
      const fin = new Date(inicio.getTime() + Number(form.duracion) * 60_000);
      await api.post("/api/agenda/citas", {
        cliente_id: Number(form.cliente_id),
        vehiculo_id: form.vehiculo_id ? Number(form.vehiculo_id) : null,
        mecanico_asignado_id: form.mecanico_asignado_id ? Number(form.mecanico_asignado_id) : null,
        bahia_id: form.bahia_id ? Number(form.bahia_id) : null,
        fecha_inicio: inicio.toISOString(),
        fecha_fin: fin.toISOString(),
        tipo_servicio: form.tipo_servicio,
        notas: form.notas || null,
      });
      setModal(false);
      setSemana(lunes(inicio));
      toast.ok("Cita agendada.");
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo agendar la cita.");
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstado(c: Cita, estado: Cita["estado"]) {
    try {
      await api.patch(`/api/agenda/citas/${c.id}`, { estado });
      setDetalle(null);
      toast.ok(`Cita marcada como “${ESTADO_CITA[estado].label.toLowerCase()}”.`, {
        label: "Deshacer",
        onClick: async () => {
          await api.patch(`/api/agenda/citas/${c.id}`, { estado: c.estado });
          cargar();
        },
      });
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo actualizar la cita.");
    }
  }

  async function recordar(c: Cita) {
    const ventana = window.open("", "_blank");
    try {
      const r = await api.get<{ whatsapp_url: string; enviado: boolean }>(`/api/agenda/citas/${c.id}/recordatorio?enviar=true`);
      if (r.enviado) {
        ventana?.close();
        toast.ok("Recordatorio enviado por WhatsApp.");
      } else if (ventana) ventana.location.href = r.whatsapp_url;
    } catch {
      ventana?.close();
      toast.error("No se pudo preparar el mensaje.");
    }
  }

  async function abrirOrden(c: Cita) {
    if (!c.vehiculo_id) {
      toast.info("Esta cita no tiene vehículo. Recíbelo desde Vehículos.");
      router.push("/vehiculos");
      return;
    }
    try {
      const o = await api.post<OrdenTrabajo>("/api/ordenes", {
        vehiculo_id: c.vehiculo_id,
        cliente_id: c.cliente_id,
        mecanico_id: c.mecanico_asignado_id,
        motivo_ingreso: [c.tipo_servicio, c.notas].filter(Boolean).join(". "),
      });
      await api.patch(`/api/agenda/citas/${c.id}`, { estado: "completada" });
      toast.ok(`Orden ${o.numero_orden} abierta.`);
      router.push(`/ordenes/${o.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo abrir la orden.");
    }
  }

  async function eliminar(c: Cita) {
    if (!window.confirm("¿Eliminar esta cita?")) return;
    await api.delete(`/api/agenda/citas/${c.id}`).catch(() => {});
    setDetalle(null);
    cargar();
  }

  async function guardarBahia(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      if (bahiaModal === "nueva") {
        await api.post("/api/agenda/bahias", { nombre: fd.get("nombre"), tipo: fd.get("tipo") || null });
      } else if (bahiaModal) {
        const veh = fd.get("vehiculo") as string;
        await api.patch(`/api/agenda/bahias/${bahiaModal.id}`, {
          estado: fd.get("estado"),
          vehiculo_actual_id: veh ? Number(veh) : null,
        });
      }
      setBahiaModal(null);
      cargar();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "No se pudo guardar el puesto.");
    }
  }

  const hoy = iso(new Date());
  const rango = `${dias[0].toLocaleDateString("es-EC", { day: "numeric", month: "short" })} – ${dias[6].toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <>
      <PageHeader
        title="Agenda"
        description="Citas de la semana y puestos de trabajo del taller."
        actions={
          <Button icon={Plus} onClick={() => setModal(true)}>
            Nueva cita
          </Button>
        }
      />

      <Card>
        <CardHeader
          title="Puestos de trabajo"
          description="Toca un puesto para cambiar su estado o el vehículo que ocupa"
          action={
            esAdmin(sesion?.rol) && (
              <Button size="sm" variant="secondary" icon={Plus} onClick={() => setBahiaModal("nueva")}>
                Agregar puesto
              </Button>
            )
          }
        />
        <div className="flex gap-3 overflow-x-auto p-4">
          {bahias.length === 0 && <p className="text-[0.93rem] text-ink-3">Aún no hay puestos. Agrega elevadores, fosas o áreas de trabajo.</p>}
          {bahias.map((b) => (
            <button
              key={b.id}
              onClick={() => setBahiaModal(b)}
              className="flex min-w-44 flex-col items-start gap-2 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-brand"
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Warehouse className="size-4 text-ink-3" /> {b.nombre}
                </span>
                <span className={cn("rounded-md px-1.5 text-[0.75rem] font-semibold", ESTADO_BAHIA[b.estado].clase)}>{ESTADO_BAHIA[b.estado].label}</span>
              </span>
              {b.vehiculo_actual ? <Plate placa={b.vehiculo_actual.placa} size="sm" /> : <span className="text-[0.87rem] text-ink-3">{b.tipo ?? "Sin vehículo"}</span>}
            </button>
          ))}
        </div>
      </Card>

      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" icon={ChevronLeft} aria-label="Semana anterior" onClick={() => setSemana((s) => new Date(s.getFullYear(), s.getMonth(), s.getDate() - 7))} />
        <Button variant="secondary" size="sm" onClick={() => setSemana(lunes(new Date()))}>
          Hoy
        </Button>
        <Button variant="secondary" size="sm" icon={ChevronRight} aria-label="Semana siguiente" onClick={() => setSemana((s) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7))} />
        <h2 className="ml-2 font-display text-xl font-semibold capitalize">{rango}</h2>
      </div>

      {citas === null ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="grid gap-3 md:grid-cols-7">
          {dias.map((d) => {
            const delDia = citas.filter((c) => iso(new Date(c.fecha_inicio)) === iso(d));
            const esHoy = iso(d) === hoy;
            return (
              <section key={iso(d)} className={cn("flex min-h-40 flex-col rounded-xl bg-raised p-2", esHoy && "ring-2 ring-brand")}>
                <header className="flex items-baseline justify-between px-1.5 pt-1 pb-2">
                  <span className={cn("text-[0.8rem] font-semibold uppercase", esHoy ? "text-brand-text" : "text-ink-3")}>
                    {d.toLocaleDateString("es-EC", { weekday: "short" })}
                  </span>
                  <span className={cn("font-display text-2xl font-semibold", esHoy && "grid size-9 place-items-center rounded-full bg-brand text-brand-ink")}>{d.getDate()}</span>
                </header>
                <div className="flex flex-col gap-1.5">
                  {delDia.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setDetalle(c)}
                      className={cn(
                        "rise rounded-lg border border-l-4 border-line bg-surface p-2 text-left text-[0.87rem] transition-shadow hover:shadow-card",
                        ESTADO_CITA[c.estado].borde,
                        ["cancelada", "no_asistio"].includes(c.estado) && "opacity-55",
                      )}
                    >
                      <p className="font-semibold tabular-nums">{new Date(c.fecha_inicio).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}</p>
                      <p className="truncate">{c.tipo_servicio}</p>
                      <p className="truncate text-ink-3">{c.vehiculo?.placa ?? (c.cliente ? nombreCliente(c.cliente) : "")}</p>
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      setForm((f) => ({ ...f, fecha: iso(d) }));
                      setModal(true);
                    }}
                    className="rounded-lg border border-dashed border-transparent py-1.5 text-[0.8rem] text-ink-3 hover:border-line-strong hover:text-ink"
                  >
                    + Cita
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Modal open={modal} onClose={() => setModal(false)} title="Nueva cita" width="max-w-xl">
        <form onSubmit={crear} className="grid gap-4 sm:grid-cols-2">
          <Field label="Cliente" className="sm:col-span-2">
            <Select required value={form.cliente_id} onChange={(e) => setForm((f) => ({ ...f, cliente_id: e.target.value, vehiculo_id: "" }))}>
              <option value="">Elige un cliente</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {nombreCliente(c)}
                  {c.telefono ? ` · ${c.telefono}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vehículo" className="sm:col-span-2">
            <Select value={form.vehiculo_id} onChange={(e) => setForm((f) => ({ ...f, vehiculo_id: e.target.value }))} disabled={!form.cliente_id}>
              <option value="">{vehiculosCliente.length ? "Elige el vehículo" : "Sin vehículos registrados"}</option>
              {vehiculosCliente.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.placa} · {[v.marca, v.modelo].filter(Boolean).join(" ")}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Día">
            <Input type="date" required value={form.fecha} onChange={(e) => setForm((f) => ({ ...f, fecha: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Hora">
              <Input type="time" required value={form.hora} onChange={(e) => setForm((f) => ({ ...f, hora: e.target.value }))} />
            </Field>
            <Field label="Duración">
              <Select value={form.duracion} onChange={(e) => setForm((f) => ({ ...f, duracion: e.target.value }))}>
                <option value="30">30 min</option>
                <option value="60">1 h</option>
                <option value="120">2 h</option>
                <option value="240">4 h</option>
                <option value="480">Todo el día</option>
              </Select>
            </Field>
          </div>
          <Field label="Servicio" className="sm:col-span-2">
            <Input list="servicios" required value={form.tipo_servicio} onChange={(e) => setForm((f) => ({ ...f, tipo_servicio: e.target.value }))} />
            <datalist id="servicios">
              {SERVICIOS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
          {mecanicos.length > 0 && (
            <Field label="Mecánico">
              <Select value={form.mecanico_asignado_id} onChange={(e) => setForm((f) => ({ ...f, mecanico_asignado_id: e.target.value }))}>
                <option value="">Sin asignar</option>
                {mecanicos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {bahias.length > 0 && (
            <Field label="Puesto">
              <Select value={form.bahia_id} onChange={(e) => setForm((f) => ({ ...f, bahia_id: e.target.value }))}>
                <option value="">Sin puesto</option>
                {bahias.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nombre}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Notas" className="sm:col-span-2">
            <Textarea value={form.notas} onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} placeholder="Lo que el cliente comentó al agendar" />
          </Field>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardando}>
              {guardando ? "Guardando…" : "Agendar"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!detalle} onClose={() => setDetalle(null)} title={detalle?.tipo_servicio ?? ""} description={detalle ? new Date(detalle.fecha_inicio).toLocaleString("es-EC", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : ""}>
        {detalle && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              {detalle.vehiculo && <Plate placa={detalle.vehiculo.placa} />}
              <div>
                <p className="font-semibold">{detalle.cliente ? nombreCliente(detalle.cliente) : "—"}</p>
                <p className="text-[0.87rem] text-ink-3">{detalle.cliente?.whatsapp ?? detalle.cliente?.telefono ?? "Sin teléfono"}</p>
              </div>
              <Badge tone={ESTADO_CITA[detalle.estado].tone}>{ESTADO_CITA[detalle.estado].label}</Badge>
            </div>
            {detalle.mecanico && <p className="text-ink-2">Mecánico: {detalle.mecanico.nombre}</p>}
            {detalle.notas && <p className="rounded-lg bg-raised p-3 text-ink-2">{detalle.notas}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button icon={ClipboardPlus} onClick={() => abrirOrden(detalle)}>
                Llegó: abrir orden
              </Button>
              <Button variant="secondary" icon={MessageCircle} onClick={() => recordar(detalle)}>
                Recordar por WhatsApp
              </Button>
              {detalle.estado === "programada" && (
                <Button variant="secondary" onClick={() => cambiarEstado(detalle, "confirmada")}>
                  Marcar confirmada
                </Button>
              )}
              <Button variant="secondary" onClick={() => cambiarEstado(detalle, "no_asistio")}>
                No asistió
              </Button>
              <Button variant="ghost" onClick={() => cambiarEstado(detalle, "cancelada")}>
                Cancelar cita
              </Button>
              <Button variant="danger" icon={Trash2} onClick={() => eliminar(detalle)}>
                Eliminar
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!bahiaModal} onClose={() => setBahiaModal(null)} title={bahiaModal === "nueva" ? "Nuevo puesto de trabajo" : (bahiaModal?.nombre ?? "")}>
        {bahiaModal && (
          <form onSubmit={guardarBahia} className="space-y-4">
            {bahiaModal === "nueva" ? (
              <>
                <Field label="Nombre">
                  <Input name="nombre" required placeholder="Elevador 1" />
                </Field>
                <Field label="Tipo">
                  <Input name="tipo" placeholder="Elevador de 2 columnas, fosa, alineadora…" />
                </Field>
              </>
            ) : (
              <>
                <Field label="Estado">
                  <Select name="estado" defaultValue={bahiaModal.estado}>
                    {Object.entries(ESTADO_BAHIA).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Vehículo en el puesto">
                  <Select name="vehiculo" defaultValue={bahiaModal.vehiculo_actual_id ?? ""}>
                    <option value="">Ninguno</option>
                    {abiertas.map((o) => (
                      <option key={o.id} value={o.vehiculo_id}>
                        {o.vehiculo?.placa} · {o.vehiculo?.marca} {o.vehiculo?.modelo}
                      </option>
                    ))}
                  </Select>
                </Field>
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setBahiaModal(null)}>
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

export default function AgendaPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <AgendaInterna />
    </Suspense>
  );
}

