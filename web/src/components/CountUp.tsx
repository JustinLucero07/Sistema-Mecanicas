"use client";

import { useEffect, useRef, useState } from "react";

/** Cifra que sube desde cero al aparecer (respeta "reducir movimiento"). */
export default function CountUp({ valor, formato = (n) => String(Math.round(n)), duracion = 700 }: { valor: number; formato?: (n: number) => string; duracion?: number }) {
  const [mostrado, setMostrado] = useState(0);
  const desde = useRef(0);

  useEffect(() => {
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const inicio = performance.now();
    const origen = desde.current;
    let frame = 0;
    const paso = (t: number) => {
      const p = reducido ? 1 : Math.min(1, (t - inicio) / duracion);
      const suave = 1 - Math.pow(1 - p, 3);
      setMostrado(origen + (valor - origen) * suave);
      if (p < 1) frame = requestAnimationFrame(paso);
      else desde.current = valor;
    };
    frame = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(frame);
  }, [valor, duracion]);

  return <span className="tabular-nums">{formato(mostrado)}</span>;
}
