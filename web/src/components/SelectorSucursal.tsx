"use client";

import { useEffect, useState } from "react";
import { Building } from "lucide-react";
import { api } from "@/lib/api";
import { elegirSucursal, useSucursal } from "@/lib/sucursal";

interface Sucursal {
  id: number;
  nombre: string;
  activa: boolean;
}

/** Solo aparece si el taller tiene más de una sucursal activa. */
export default function SelectorSucursal() {
  const actual = useSucursal();
  const [sucursales, setSucursales] = useState<Sucursal[]>([]);

  useEffect(() => {
    api
      .get<Sucursal[]>("/api/taller/sucursales")
      .then((s) => setSucursales(s.filter((x) => x.activa)))
      .catch(() => {});
  }, []);

  if (sucursales.length < 2) return null;
  return (
    <label className="relative hidden items-center sm:flex">
      <Building className="pointer-events-none absolute left-2.5 size-4 text-ink-3" aria-hidden />
      <select
        value={actual ?? ""}
        onChange={(e) => {
          elegirSucursal(e.target.value ? Number(e.target.value) : null);
          // Las pantallas releen sus datos con el filtro nuevo.
          window.location.reload();
        }}
        aria-label="Sucursal"
        className="h-9 rounded-lg border border-line bg-surface pr-7 pl-8 text-[0.93rem] text-ink hover:border-line-strong focus:border-brand focus:outline-none"
      >
        <option value="">Todas las sucursales</option>
        {sucursales.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}
