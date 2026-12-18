/** Lluvia de confeti breve para celebrar (aprobación, entrega). Respeta "reducir movimiento". */
export function lanzarConfeti(cantidad = 90): void {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const colores = ["#0b6b6b", "#3db5ac", "#e8a317", "#f2877a", "#84b3f2", "#55c892"];
  const capa = document.createElement("div");
  capa.setAttribute("aria-hidden", "true");
  capa.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:80;overflow:hidden";
  document.body.appendChild(capa);
  for (let i = 0; i < cantidad; i++) {
    const p = document.createElement("span");
    const tam = 6 + Math.random() * 7;
    const x = 50 + (Math.random() - 0.5) * 30;
    p.style.cssText = `position:absolute;left:${x}vw;top:-12px;width:${tam}px;height:${tam * 0.45}px;background:${colores[i % colores.length]};border-radius:2px;opacity:0.95`;
    capa.appendChild(p);
    const dx = (Math.random() - 0.5) * 70;
    p.animate(
      [
        { transform: "translate(0,0) rotate(0deg)" },
        { transform: `translate(${dx}vw, ${60 + Math.random() * 50}vh) rotate(${Math.random() * 900}deg)`, opacity: 0 },
      ],
      { duration: 1400 + Math.random() * 1400, easing: "cubic-bezier(0.2,0.6,0.4,1)", delay: Math.random() * 180, fill: "forwards" },
    );
  }
  window.setTimeout(() => capa.remove(), 3200);
}
