"use client";

import { useEffect, useRef } from "react";

/**
 * Mural de aplicativos no rodapé (D88): "Hover shopify vinculado ao ponteiro do mouse", dos Códigos
 * Úteis. Os ícones ficam apagados e uma luz os acende. Ela segue o mouse e, sem mouse (celular),
 * passeia sozinha. Os ícones são uma imagem só: public/apps-mural.svg.
 */
export function MuralApps() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let mouse: { x: number; y: number } | null = null;
    let x = 0.5;
    let y = 0.5;
    const quadro = (t: number) => {
      const alvo = mouse ?? { x: 0.5 + 0.42 * Math.sin(t / 2600), y: 0.5 + 0.24 * Math.sin(t / 1500) };
      const passo = mouse ? 0.16 : 0.05;
      x += (alvo.x - x) * passo;
      y += (alvo.y - y) * passo;
      el.style.setProperty("--x", `${(x * 100).toFixed(2)}%`);
      el.style.setProperty("--y", `${(y * 100).toFixed(2)}%`);
      raf = requestAnimationFrame(quadro);
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      mouse = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    };
    const sair = () => {
      mouse = null;
    };
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      if (e?.isIntersecting) raf = requestAnimationFrame(quadro);
    });
    io.observe(el);
    el.addEventListener("pointermove", mover, { passive: true });
    el.addEventListener("pointerleave", sair);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerleave", sair);
    };
  }, []);
  return (
    <div ref={ref} className="ft-apps">
      <p>
        Seus apps favoritos, <span>o mês inteiro.</span>
      </p>
      <div role="img" aria-label="WhatsApp, Instagram, YouTube, TikTok, Netflix, Spotify, iFood, Uber e outros aplicativos">
        <i />
        <i />
      </div>
    </div>
  );
}
