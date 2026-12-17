"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, Clock, MapPin, MessageCircle, Phone, Star, Wrench, X } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { formatoFecha, formatoFechaHora, formatoMoneda } from "@/lib/format";
import { Plate, cn } from "@/components/ui";

interface Item {
  id: number;
  tipo: string;
  descripcion: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  aprobado: boolean | null;
}

interface Datos {
  taller: { nombre: string; telefono: string | null; direccion: string | null; logo_url: string | null; whatsapp_url: string | null };
  numero_orden: string;
  estado: string;
  estado_titulo: string;
  etapas: { clave: string; titulo: string; estado: "hecha" | "actual" | "pendiente" }[];
  cliente_nombre: string;
  vehiculo: { placa: string; marca: string | null; modelo: string | null; anio: number | null; color: string | null };
  fecha_ingreso: string;
  fecha_entrega_estimada: string | null;
  fecha_entrega_real: string | null;
  actualizado_en: string | null;
  motivo_ingreso: string | null;
  diagnostico: string | null;
  trabajos_realizados: string | null;
  mecanico_nombre: string | null;
  items: Item[];
  subtotal: number;
  descuento: number;
  impuestos: number;
  total: number;
  monto_pagado: number;
  saldo_pendiente: number;
  cotizacion_estado: string | null;
  puede_aprobar: boolean;
  puede_calificar: boolean;
  calificacion: number | null;
  fotos: { tipo: string; url: string; descripcion: string | null; creado_en: string | null }[];
  inspeccion: { sistema: string; estado: string; observacion: string | null; foto_url: string | null }[];
}

const PUNTO: Record<string, string> = { bueno: "bg-emerald-500", revisar: "bg-amber-400", deficiente: "bg-red-500", requiere_reparacion: "bg-red-500" };
const ESTADO_PUNTO: Record<string, string> = { bueno: "Bien", revisar: "Revisar pronto", deficiente: "Deficiente", requiere_reparacion: "Requiere reparación" };
const TIPO_FOTO: Record<string, string> = { antes: "Antes", despues: "Después", danio: "Daño", motor: "Motor", frente: "Frente", interior: "Interior" };

/** Página del cliente: sin cuenta, desde el celular, como seguir un pedido a domicilio. */
export default function Seguimiento({ token }: { token: string }) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [decision, setDecision] = useState<Record<number, boolean>>({});
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [estrellas, setEstrellas] = useState(0);
  const [fotoAbierta, setFotoAbierta] = useState<string | null>(null);
  const [gracias, setGracias] = useState<string | null>(null);

  const cargar = useCallback(() => {
    api
      .get<Datos>(`/api/publico/orden/${token}`)
      .then((d) => {
        setDatos(d);
        setDecision((prev) => (Object.keys(prev).length ? prev : Object.fromEntries(d.items.map((i) => [i.id, i.aprobado !== false]))));
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "No se pudo cargar la información."));
  }, [token]);

  useEffect(() => {
    cargar();
    // Se actualiza sola mientras el cliente la tiene abierta.
    const t = window.setInterval(cargar, 30_000);
    return () => window.clearInterval(t);
  }, [cargar]);

  const totalElegido = useMemo(() => {
    if (!datos) return 0;
    const sub = datos.items.filter((i) => decision[i.id]).reduce((t, i) => t + i.subtotal, 0);
    return Math.max(0, sub - datos.descuento + datos.impuestos);
  }, [datos, decision]);

  async function responder() {
    if (!datos) return;
    setEnviando(true);
    try {
      const aprobados = datos.items.filter((i) => decision[i.id]).map((i) => i.id);
      const rechazados = datos.items.filter((i) => !decision[i.id]).map((i) => i.id);
      setDatos(await api.post<Datos>(`/api/publico/orden/${token}/respuesta`, { aprobados, rechazados, comentario: comentario || null }));
      setGracias(aprobados.length ? "¡Listo! El taller ya recibió su aprobación y continúa con el trabajo." : "Gracias. El taller recibió su respuesta y se comunicará con usted.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar su respuesta.");
    } finally {
      setEnviando(false);
    }
  }

  async function calificar() {
    setEnviando(true);
    try {
      setDatos(await api.post<Datos>(`/api/publico/orden/${token}/calificar`, { estrellas, comentario: comentario || null }));
      setGracias("¡Gracias por su calificación! Nos ayuda a mejorar.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo enviar la calificación.");
    } finally {
      setEnviando(false);
    }
  }

  if (error && !datos) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#0d2a2c] p-6 text-center text-white">
        <div>
          <p className="font-display text-3xl font-semibold">Enlace no disponible</p>
          <p className="mt-2 text-white/70">{error}</p>
        </div>
      </main>
    );
  }

  if (!datos) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#0d2a2c]">
        <div className="size-10 animate-spin rounded-full border-4 border-white/20 border-t-white" aria-label="Cargando" />
      </main>
    );
  }

  const v = datos.vehiculo;
  const nombreAuto = [v.marca, v.modelo, v.anio].filter(Boolean).join(" ");
  const listo = ["listo_para_entregar", "completado"].includes(datos.estado);
  const entregado = datos.estado === "entregado";
  const antes = datos.fotos.filter((f) => f.tipo !== "despues");
  const despues = datos.fotos.filter((f) => f.tipo === "despues");

  return (
    <div className="min-h-screen bg-canvas pb-32">
      {/* Cabecera de marca */}
      <header className="blueprint relative overflow-hidden bg-[#0d2a2c] px-5 pt-6 pb-24 text-white">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          {datos.taller.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={datos.taller.logo_url} alt="" className="size-10 rounded-lg bg-white object-contain p-1" />
          ) : (
            <span className="grid size-10 place-items-center rounded-lg bg-white/10">
              <Wrench className="size-5" />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-semibold">{datos.taller.nombre}</p>
            <p className="text-[0.8rem] text-white/60">Orden {datos.numero_orden}</p>
          </div>
          {!entregado && (
            <span className="ml-auto flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[0.8rem] font-semibold">
              <span className="live-dot size-2 rounded-full bg-emerald-400" /> En vivo
            </span>
          )}
        </div>

        <div className="mx-auto mt-8 max-w-xl">
          <p className="text-white/70">{datos.cliente_nombre ? `Hola, ${datos.cliente_nombre}` : "Hola"}</p>
          <h1 className="mt-1 font-display text-[2.6rem] leading-[0.95] font-semibold tracking-tight">{datos.estado_titulo}</h1>
          <p className="mt-2 text-white/70">
            {nombreAuto || "Su vehículo"}
            {v.color ? ` · ${v.color}` : ""}
          </p>
        </div>
        <div className="stamp absolute -right-3 bottom-8 opacity-95 sm:right-10">
          <Plate placa={v.placa} size="lg" />
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-14 max-w-xl space-y-4 px-4">
        {gracias && (
          <div className="rise flex items-start gap-3 rounded-2xl bg-emerald-600 p-4 text-white shadow-card">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            <p className="font-medium">{gracias}</p>
          </div>
        )}
        {error && <p className="rounded-xl bg-bad-soft px-4 py-3 text-bad">{error}</p>}

        {/* Línea de avance */}
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
          <ol className="relative space-y-5">
            {datos.etapas.map((e, i) => (
              <li key={e.clave} className="relative flex items-center gap-4">
                {i < datos.etapas.length - 1 && (
                  <span className={cn("absolute top-8 left-[15px] h-[calc(100%-4px)] w-0.5", e.estado === "hecha" ? "bg-brand" : "bg-line")} aria-hidden />
                )}
                <span
                  className={cn(
                    "relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 transition-colors",
                    e.estado === "hecha" && "border-brand bg-brand text-brand-ink",
                    e.estado === "actual" && "border-brand bg-surface text-brand-text",
                    e.estado === "pendiente" && "border-line bg-surface text-ink-3",
                  )}
                >
                  {e.estado === "hecha" ? <Check className="size-4" /> : e.estado === "actual" ? <span className="live-dot size-2.5 rounded-full bg-brand" /> : <span className="size-1.5 rounded-full bg-line-strong" />}
                </span>
                <div>
                  <p className={cn("font-semibold", e.estado === "pendiente" ? "text-ink-3" : "text-ink")}>{e.titulo}</p>
                  {e.estado === "actual" && datos.actualizado_en && (
                    <p className="text-[0.8rem] text-ink-3">Actualizado {formatoFechaHora(datos.actualizado_en)}</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4 text-[0.87rem]">
            <div>
              <p className="text-ink-3">Ingresó</p>
              <p className="font-semibold">{formatoFecha(datos.fecha_ingreso)}</p>
            </div>
            <div>
              <p className="text-ink-3">{entregado ? "Entregado" : "Entrega estimada"}</p>
              <p className="font-semibold">
                {entregado ? formatoFecha(datos.fecha_entrega_real) : datos.fecha_entrega_estimada ? formatoFechaHora(datos.fecha_entrega_estimada) : "Por confirmar"}
              </p>
            </div>
            {datos.mecanico_nombre && (
              <div className="col-span-2 flex items-center gap-2 text-ink-2">
                <Wrench className="size-4 text-ink-3" /> Lo atiende {datos.mecanico_nombre}
              </div>
            )}
          </div>
        </section>

        {listo && (
          <section className="rise rounded-2xl bg-brand p-5 text-brand-ink shadow-card">
            <p className="font-display text-2xl font-semibold">Ya puede retirar su vehículo</p>
            {datos.saldo_pendiente > 0 && <p className="mt-1 opacity-90">Saldo a cancelar: {formatoMoneda(datos.saldo_pendiente)}</p>}
            {datos.taller.direccion && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${datos.taller.nombre} ${datos.taller.direccion}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 font-semibold underline"
              >
                <MapPin className="size-4" /> Cómo llegar
              </a>
            )}
          </section>
        )}

        {(datos.diagnostico || datos.trabajos_realizados || datos.motivo_ingreso) && (
          <section className="rounded-2xl border border-line bg-surface p-5">
            {datos.motivo_ingreso && (
              <>
                <h2 className="text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Motivo de ingreso</h2>
                <p className="mt-1 text-ink">{datos.motivo_ingreso}</p>
              </>
            )}
            {datos.diagnostico && (
              <>
                <h2 className="mt-4 text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Lo que encontramos</h2>
                <p className="mt-1 whitespace-pre-line text-ink">{datos.diagnostico}</p>
              </>
            )}
            {datos.trabajos_realizados && (
              <>
                <h2 className="mt-4 text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Trabajo realizado</h2>
                <p className="mt-1 whitespace-pre-line text-ink">{datos.trabajos_realizados}</p>
              </>
            )}
          </section>
        )}

        {datos.inspeccion.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-xl font-semibold">Revisión de su vehículo</h2>
            <p className="text-[0.87rem] text-ink-3">Verde: bien · Ámbar: revisar pronto · Rojo: requiere atención</p>
            <ul className="mt-3 divide-y divide-line">
              {datos.inspeccion.map((p) => (
                <li key={p.sistema} className="flex items-center gap-3 py-2.5">
                  <span className={cn("size-3 shrink-0 rounded-full", PUNTO[p.estado])} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.sistema}</p>
                    <p className="text-[0.87rem] text-ink-3">{p.observacion || ESTADO_PUNTO[p.estado]}</p>
                  </div>
                  {p.foto_url && (
                    <button onClick={() => setFotoAbierta(p.foto_url)} className="size-12 shrink-0 overflow-hidden rounded-lg">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.foto_url} alt={`Foto de ${p.sistema}`} className="size-full object-cover" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {datos.fotos.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-xl font-semibold">Fotos</h2>
            {[["Durante el servicio", antes], ["Al terminar", despues]].map(([titulo, lista]) =>
              (lista as Datos["fotos"]).length ? (
                <div key={titulo as string} className="mt-3">
                  <p className="mb-2 text-[0.87rem] text-ink-3">{titulo as string}</p>
                  <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
                    {(lista as Datos["fotos"]).map((f, i) => (
                      <button key={i} onClick={() => setFotoAbierta(f.url)} className="relative size-28 shrink-0 snap-start overflow-hidden rounded-xl">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={f.url} alt={f.descripcion ?? TIPO_FOTO[f.tipo] ?? "Foto"} className="size-full object-cover" />
                        <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[0.7rem] text-white">{TIPO_FOTO[f.tipo] ?? f.tipo}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null,
            )}
          </section>
        )}

        {datos.items.length > 0 && (
          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-xl font-semibold">{datos.puede_aprobar ? "Presupuesto para su aprobación" : "Detalle"}</h2>
            {datos.puede_aprobar && <p className="text-[0.87rem] text-ink-3">Puede aprobar o quitar cada ítem. Solo se cobra lo que apruebe.</p>}
            <ul className="mt-3 divide-y divide-line">
              {datos.items.map((i) => {
                const elegido = datos.puede_aprobar ? decision[i.id] : i.aprobado !== false;
                return (
                  <li key={i.id} className={cn("flex items-center gap-3 py-3 transition-opacity", !elegido && "opacity-50")}>
                    {datos.puede_aprobar && (
                      <button
                        role="switch"
                        aria-checked={elegido}
                        aria-label={`${elegido ? "Quitar" : "Aprobar"} ${i.descripcion}`}
                        onClick={() => setDecision((d) => ({ ...d, [i.id]: !d[i.id] }))}
                        className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", elegido ? "bg-brand" : "bg-line-strong")}
                      >
                        <span className={cn("absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-white shadow transition-transform", elegido && "translate-x-5")}>
                          {elegido ? <Check className="size-3 text-brand" /> : <X className="size-3 text-ink-3" />}
                        </span>
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={cn("font-semibold", !elegido && "line-through")}>{i.descripcion}</p>
                      <p className="text-[0.8rem] text-ink-3">
                        {i.tipo === "repuesto" ? "Repuesto" : i.tipo === "mano_obra" ? "Mano de obra" : "Servicio"}
                        {i.cantidad !== 1 ? ` · ${i.cantidad} × ${formatoMoneda(i.precio_unitario)}` : ""}
                      </p>
                    </div>
                    <p className="font-semibold tabular-nums">{formatoMoneda(i.subtotal)}</p>
                  </li>
                );
              })}
            </ul>
            <dl className="mt-2 space-y-1 border-t border-line pt-3 text-[0.93rem]">
              {datos.descuento > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>Descuento</dt>
                  <dd>−{formatoMoneda(datos.descuento)}</dd>
                </div>
              )}
              {datos.impuestos > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>IVA</dt>
                  <dd>{formatoMoneda(datos.impuestos)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between">
                <dt className="font-semibold">Total</dt>
                <dd className="font-display text-3xl font-semibold tabular-nums">{formatoMoneda(datos.puede_aprobar ? totalElegido : datos.total)}</dd>
              </div>
              {datos.monto_pagado > 0 && (
                <div className="flex justify-between text-ink-2">
                  <dt>Abonado</dt>
                  <dd>{formatoMoneda(datos.monto_pagado)}</dd>
                </div>
              )}
            </dl>
            {datos.puede_aprobar && (
              <textarea
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                placeholder="¿Algún comentario para el taller? (opcional)"
                maxLength={1000}
                className="mt-4 min-h-20 w-full rounded-xl border border-line-strong bg-surface p-3 text-[0.93rem] focus:border-brand focus:outline-none"
              />
            )}
          </section>
        )}

        {datos.puede_calificar && !gracias && (
          <section className="rise rounded-2xl border border-line bg-surface p-5 text-center">
            <h2 className="font-display text-2xl font-semibold">¿Cómo le atendimos?</h2>
            <div className="mt-3 flex justify-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => setEstrellas(n)} aria-label={`${n} estrella${n > 1 ? "s" : ""}`} className="p-1 transition-transform hover:scale-110 active:scale-95">
                  <Star className={cn("size-10 transition-colors", n <= estrellas ? "fill-signal text-signal" : "text-line-strong")} />
                </button>
              ))}
            </div>
            {estrellas > 0 && (
              <>
                <textarea
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  placeholder={estrellas >= 4 ? "¿Qué fue lo que más le gustó?" : "¿Qué podemos mejorar?"}
                  className="mt-3 min-h-20 w-full rounded-xl border border-line-strong bg-surface p-3 text-left text-[0.93rem] focus:border-brand focus:outline-none"
                />
                <button onClick={calificar} disabled={enviando} className="mt-3 h-12 w-full rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-60">
                  Enviar calificación
                </button>
              </>
            )}
          </section>
        )}
        {datos.calificacion && datos.calificacion >= 4 && (
          <section className="rounded-2xl border border-line bg-surface p-5 text-center">
            <p className="font-semibold">¡Gracias por su confianza!</p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(datos.taller.nombre + " " + (datos.taller.direccion ?? ""))}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block font-semibold text-brand-text underline"
            >
              Déjenos una reseña en Google Maps
            </a>
          </section>
        )}

        <footer className="flex flex-wrap justify-center gap-4 py-4 text-[0.87rem] text-ink-3">
          {datos.taller.telefono && (
            <a href={`tel:${datos.taller.telefono}`} className="flex items-center gap-1.5 hover:text-ink">
              <Phone className="size-4" /> Llamar al taller
            </a>
          )}
          <span className="flex items-center gap-1.5">
            <Clock className="size-4" /> Se actualiza sola
          </span>
        </footer>
      </main>

      {/* Barra inferior fija */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/85 p-3 backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl gap-2">
          {datos.puede_aprobar && !gracias ? (
            <button onClick={responder} disabled={enviando} className="h-13 flex-1 rounded-xl bg-brand px-4 py-3.5 font-semibold text-brand-ink shadow-card transition-transform active:scale-[0.98] disabled:opacity-60">
              {enviando
                ? "Enviando…"
                : Object.values(decision).some(Boolean)
                  ? `Aprobar ${formatoMoneda(totalElegido)}`
                  : "Rechazar presupuesto"}
            </button>
          ) : null}
          {datos.taller.whatsapp_url && (
            <a
              href={datos.taller.whatsapp_url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn("flex items-center justify-center gap-2 rounded-xl bg-[#25d366] px-4 py-3.5 font-semibold text-white", !(datos.puede_aprobar && !gracias) && "flex-1")}
              aria-label="Escribir al taller por WhatsApp"
            >
              <MessageCircle className="size-5" />
              {!(datos.puede_aprobar && !gracias) && "Escribir al taller"}
            </a>
          )}
        </div>
      </div>

      {fotoAbierta && (
        <button className="overlay-in fixed inset-0 z-50 grid place-items-center bg-black/90 p-4" onClick={() => setFotoAbierta(null)} aria-label="Cerrar foto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={fotoAbierta} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </button>
      )}
    </div>
  );
}
