"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Passagem entre as partes da página inicial (D88): cada parte é uma folha. Quando ela termina,
 * fica parada e recua enquanto a próxima sobe por cima com as pontas arredondadas.
 * `segura` deixa a parte parada e inteira na tela por mais um pouco (em % da altura da tela)
 * antes de a próxima subir: serve para as partes curtas não passarem depressa.
 * O `id` fica na caixa de fora, que não se move, para os links "/#planos" caírem no lugar certo.
 */
export function Pilha({ children, id, primeira = false, segura = 0 }: { children: ReactNode; id?: string; primeira?: boolean; segura?: number }) {
  const caixa = useRef<HTMLDivElement>(null);
  const folha = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = caixa.current;
    const f = folha.current;
    if (!c || !f || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let alt = 0;
    let antes = -1;
    const mover = () => {
      raf = 0;
      const vh = window.innerHeight;
      // quanto a próxima folha já cobriu desta (0 a 1)
      const coberto = Math.min(1, Math.max(0, (vh - (c.getBoundingClientRect().top + alt + (segura * vh) / 100)) / vh));
      if (coberto === antes) return;
      antes = coberto;
      f.style.setProperty("--c", coberto.toFixed(4));
      f.classList.toggle("is-coberta", coberto > 0 && coberto < 1);
    };
    const pedir = () => {
      if (!raf) raf = requestAnimationFrame(mover);
    };
    const medir = () => {
      alt = f.offsetHeight;
      f.style.top = `calc(100svh - ${alt}px)`;
      pedir();
    };
    c.classList.add("is-viva");
    const ro = new ResizeObserver(medir);
    ro.observe(f);
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      cancelAnimationFrame(raf);
      c.classList.remove("is-viva");
    };
  }, [segura]);
  return (
    <div ref={caixa} id={id} className="cx-pilha" style={{ ["--segura" as string]: `${segura}svh` }}>
      <div ref={folha} className={`cx-folha ${primeira ? "is-primeira" : ""}`}>
        {children}
      </div>
    </div>
  );
}
