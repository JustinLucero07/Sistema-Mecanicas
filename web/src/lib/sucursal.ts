"use client";

import { useSyncExternalStore } from "react";

/** Sucursal elegida en este navegador. null = todas. */
const CLAVE = "mecanica_sucursal";
const EVENTO = "mecanica:sucursal";

export function sucursalActual(): number | null {
  if (typeof window === "undefined") return null;
  const v = localStorage.getItem(CLAVE);
  return v ? Number(v) : null;
}

export function elegirSucursal(id: number | null): void {
  if (id) localStorage.setItem(CLAVE, String(id));
  else localStorage.removeItem(CLAVE);
  window.dispatchEvent(new Event(EVENTO));
}

function suscribir(cb: () => void): () => void {
  window.addEventListener(EVENTO, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENTO, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSucursal(): number | null {
  return useSyncExternalStore(suscribir, sucursalActual, () => null);
}

/** Agrega el filtro de sucursal a una ruta de la API, si hay una elegida. */
export function conSucursal(ruta: string, id: number | null = sucursalActual()): string {
  if (!id) return ruta;
  return `${ruta}${ruta.includes("?") ? "&" : "?"}sucursal_id=${id}`;
}
