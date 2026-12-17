"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ChevronRight, Info, Sparkles, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import type { Pendiente } from "@/lib/types";
import { Card, CardHeader, Skeleton, cn } from "@/components/ui";

const NIVEL = {
  alta: { icono: AlertCircle, clase: "text-bad bg-bad-soft" },
  media: { icono: TriangleAlert, clase: "text-warn bg-warn-soft" },
  info: { icono: Info, clase: "text-info bg-info-soft" },
};

/** Lo que alguien del taller debería resolver hoy. */
export default function Atencion() {
  const [items, setItems] = useState<Pendiente[] | null>(null);

  useEffect(() => {
    const cargar = () => api.get<Pendiente[]>("/api/taller/atencion").then(setItems).catch(() => setItems([]));
    cargar();
    const t = window.setInterval(cargar, 60_000);
    return () => window.clearInterval(t);
  }, []);

  return (
    <Card>
      <CardHeader title="Necesitan tu atención" description={items && items.length > 0 ? `${items.length} pendiente(s)` : undefined} />
      {items === null ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : items.length === 0 ? (
        <div className="flex items-center gap-3 px-5 py-6 text-ink-2">
          <span className="grid size-9 place-items-center rounded-full bg-ok-soft text-ok">
            <Sparkles className="size-4" />
          </span>
          Todo bajo control. No hay nada urgente.
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {items.slice(0, 8).map((p, i) => {
            const n = NIVEL[p.nivel];
            const Icono = n.icono;
            const contenido = (
              <>
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", n.clase)}>
                  <Icono className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-ink">{p.titulo}</span>
                  {p.detalle && <span className="block truncate text-[0.87rem] text-ink-3">{p.detalle}</span>}
                </span>
                {p.enlace && <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />}
              </>
            );
            return (
              <li key={i} className="rise" style={{ animationDelay: `${i * 40}ms` }}>
                {p.enlace ? (
                  <Link href={p.enlace} className="flex items-center gap-3 px-5 py-3 hover:bg-raised">
                    {contenido}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 px-5 py-3">{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
