"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { cn } from "@/components/ui";

type Tipo = "ok" | "error" | "info";

interface Aviso {
  id: number;
  tipo: Tipo;
  texto: string;
  accion?: { label: string; onClick: () => void };
}

interface ToastApi {
  ok: (texto: string, accion?: Aviso["accion"]) => void;
  error: (texto: string) => void;
  info: (texto: string, accion?: Aviso["accion"]) => void;
}

const Ctx = createContext<ToastApi | null>(null);

const ICONOS = { ok: CheckCircle2, error: AlertTriangle, info: Info };

/** Avisos breves abajo a la derecha; los que tienen acción (p. ej. Deshacer) duran más. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const siguiente = useRef(1);

  const quitar = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), []);

  const mostrar = useCallback(
    (tipo: Tipo, texto: string, accion?: Aviso["accion"]) => {
      const id = siguiente.current++;
      setAvisos((a) => [...a.slice(-3), { id, tipo, texto, accion }]);
      window.setTimeout(() => quitar(id), accion ? 7000 : tipo === "error" ? 6000 : 3500);
    },
    [quitar],
  );

  const apiToast = useMemo<ToastApi>(
    () => ({
      ok: (t, a) => mostrar("ok", t, a),
      error: (t) => mostrar("error", t),
      info: (t, a) => mostrar("info", t, a),
    }),
    [mostrar],
  );

  return (
    <Ctx.Provider value={apiToast}>
      {children}
      <div aria-live="polite" className="no-print pointer-events-none fixed right-4 bottom-4 z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {avisos.map((a) => {
          const Icono = ICONOS[a.tipo];
          return (
            <div
              key={a.id}
              role={a.tipo === "error" ? "alert" : "status"}
              className="toast-in pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-ink px-4 py-3 text-canvas shadow-card"
            >
              <Icono className={cn("mt-0.5 size-[1.1rem] shrink-0", a.tipo === "ok" ? "text-ok" : a.tipo === "error" ? "text-bad" : "text-info")} aria-hidden />
              <p className="flex-1 text-[0.93rem] leading-snug">{a.texto}</p>
              {a.accion && (
                <button
                  onClick={() => {
                    a.accion!.onClick();
                    quitar(a.id);
                  }}
                  className="shrink-0 rounded-md px-2 py-0.5 text-[0.87rem] font-bold text-brand hover:bg-white/10"
                >
                  {a.accion.label}
                </button>
              )}
              <button onClick={() => quitar(a.id)} aria-label="Cerrar aviso" className="-mr-1 shrink-0 rounded p-0.5 opacity-60 hover:opacity-100">
                <X className="size-4" />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast debe usarse dentro de ToastProvider");
  return ctx;
}
