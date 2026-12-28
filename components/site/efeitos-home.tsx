"use client";

import { useEffect, useRef, useState } from "react";

/** Peças de movimento da página inicial (D88). Sem JavaScript ou com "menos movimento", tudo aparece parado. */

const calmo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Número que conta do zero quando aparece na tela (no servidor já sai o valor final). */
export function Conta({ ate }: { ate: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(ate);
  useEffect(() => {
    const el = ref.current;
    if (!el || calmo()) return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const passo = (t: number) => {
          const k = Math.min(1, Math.max(0, (t - t0) / 1300));
          setV(Math.round(ate * (1 - (1 - k) ** 4)));
          if (k < 1) raf = requestAnimationFrame(passo);
        };
        raf = requestAnimationFrame(passo);
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [ate]);
  return <span ref={ref} className="px-conta">{v}</span>;
}

/** Relógio de uma ligação que não acaba (cartão "Ligações ilimitadas"). */
export function TempoLigacao() {
  const [s, setS] = useState(2 * 3600 + 14 * 60 + 7);
  useEffect(() => {
    if (calmo()) return;
    const id = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const d = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="px-lig-tempo">
      {d(Math.floor(s / 3600))}:{d(Math.floor(s / 60) % 60)}:{d(s % 60)}
    </span>
  );
}
