"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Animações do site (tudo desligado para quem pede "reduzir movimento"; sem JavaScript o site
 * aparece parado, já no lugar):
 * - cartões de plano inclinam e ganham um brilho que segue o mouse;
 * - o celular do topo inclina de leve acompanhando o mouse;
 * - barrinha de leitura no topo (o elemento é daqui; a animação é só CSS).
 * Os blocos [data-revelar] surgem ao rolar só com CSS (animation-timeline: view(), no site.css).
 */

export const semMovimento = () =>
  typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const facil = (t: number) => 1 - Math.pow(1 - t, 3);

export function AnimacoesSite() {
  useEffect(() => {
    if (semMovimento()) return;
    const raiz = document.documentElement;
    raiz.classList.add("gc-anim");

    // inclinação dos cartões de plano e do celular do topo (só com mouse)
    const mouse = window.matchMedia("(hover: hover) and (pointer: fine)");
    let raf = 0;
    let ultimo: PointerEvent | null = null;
    let cartaoAtivo: HTMLElement | null = null;
    const aplicar = () => {
      raf = 0;
      const e = ultimo;
      if (!e) return;
      const alvo = e.target instanceof Element ? e.target : null;
      const cartao = alvo?.closest<HTMLElement>(".gc-plan") ?? null;
      if (cartaoAtivo && cartaoAtivo !== cartao) {
        cartaoAtivo.style.removeProperty("--rx");
        cartaoAtivo.style.removeProperty("--ry");
      }
      cartaoAtivo = cartao;
      if (cartao) {
        const r = cartao.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        cartao.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
        cartao.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
        cartao.style.setProperty("--rx", `${((0.5 - y) * 6).toFixed(2)}deg`);
        cartao.style.setProperty("--ry", `${((x - 0.5) * 7).toFixed(2)}deg`);
      }
      const celular = document.querySelector<HTMLElement>(".hero-section .phone");
      const topo = alvo?.closest(".hero-section");
      if (celular) {
        if (topo) {
          const r = celular.getBoundingClientRect();
          const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2)));
          const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 3)) / (window.innerHeight / 2)));
          const ang = Math.hypot(dx, dy) * 7;
          celular.style.setProperty("--tx", (-dy).toFixed(3));
          celular.style.setProperty("--ty", dx.toFixed(3));
          celular.style.setProperty("--ta", `${ang.toFixed(2)}deg`);
        } else {
          celular.style.removeProperty("--ta");
        }
      }
    };
    const mover = (e: PointerEvent) => {
      if (!mouse.matches || e.pointerType !== "mouse") return;
      ultimo = e;
      if (!raf) raf = requestAnimationFrame(aplicar);
    };
    document.addEventListener("pointermove", mover, { passive: true });

    return () => {
      document.removeEventListener("pointermove", mover);
      if (raf) cancelAnimationFrame(raf);
      raiz.classList.remove("gc-anim");
    };
  }, []);

  return <div className="gc-progresso" aria-hidden="true" />;
}

/**
 * Número que conta de 0 até o valor quando aparece na tela (ex.: "+800 linhas", "200 GB").
 * No servidor e sem movimento já mostra o valor final.
 */
export function Contador({ valor, ms = 1300 }: { valor: number; ms?: number }) {
  const [n, setN] = useState(valor);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const alvo = el.current;
    if (!alvo || semMovimento() || typeof IntersectionObserver === "undefined") return;
    let raf = 0;
    const comecar = () => {
      const inicio = performance.now();
      const quadro = (agora: number) => {
        const t = Math.min(1, (agora - inicio) / ms);
        setN(Math.round(valor * facil(t)));
        if (t < 1) raf = requestAnimationFrame(quadro);
      };
      raf = requestAnimationFrame(quadro);
    };
    const obs = new IntersectionObserver(
      ([item]) => {
        if (!item?.isIntersecting) return;
        obs.disconnect();
        comecar();
      },
      { threshold: 0.35 },
    );
    // fora da tela fica em 0 até aparecer; na tela já começa a contar
    const r = alvo.getBoundingClientRect();
    if (r.top > window.innerHeight || r.bottom < 0) setN(0);
    // no carrossel de planos (celular) os cartões ao lado ficam fora da tela na horizontal:
    // conta todos juntos quando a grade aparece
    obs.observe(alvo.closest(".gc-plan-grid") ?? alvo);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [valor, ms]);
  return (
    <span ref={el} className="gc-contador">
      {n.toLocaleString("pt-BR")}
    </span>
  );
}

/** Valor em centavos que "rola" até o novo número quando muda (ex.: marcar o Watch TV). */
export function useCentavosAnimados(alvo: number, ms = 550) {
  const [valor, setValor] = useState(alvo);
  const atual = useRef(alvo);
  useEffect(() => {
    if (semMovimento() || atual.current === alvo) {
      atual.current = alvo;
      setValor(alvo);
      return;
    }
    const de = atual.current;
    const inicio = performance.now();
    let raf = 0;
    const quadro = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / ms);
      const v = Math.round(de + (alvo - de) * facil(t));
      atual.current = v;
      setValor(v);
      if (t < 1) raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(raf);
  }, [alvo, ms]);
  return valor;
}

/**
 * Grade dos planos. No computador, 3 colunas; no celular vira um carrossel de arrastar com
 * bolinhas embaixo, começando no plano "MAIS ESCOLHIDO".
 */
export function GradePlanos({ total, inicial, children }: { total: number; inicial: number; children: ReactNode }) {
  const grade = useRef<HTMLDivElement>(null);
  const [ativo, setAtivo] = useState(inicial);

  const passo = (el: HTMLDivElement) => {
    const primeiro = el.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    return primeiro ? primeiro.offsetWidth + gap : el.clientWidth;
  };

  useEffect(() => {
    const el = grade.current;
    if (!el || el.scrollWidth <= el.clientWidth + 1) return;
    el.scrollLeft = passo(el) * inicial;
    const rolar = () => setAtivo(Math.round(el.scrollLeft / passo(el)));
    el.addEventListener("scroll", rolar, { passive: true });
    return () => el.removeEventListener("scroll", rolar);
  }, [inicial]);

  const irPara = (i: number) => {
    const el = grade.current;
    if (el) el.scrollTo({ left: passo(el) * i, behavior: semMovimento() ? "auto" : "smooth" });
  };

  return (
    <>
      <div ref={grade} className="gc-plan-grid">
        {children}
      </div>
      {total > 1 && (
        <div className="gc-plan-dots" role="group" aria-label="Escolher plano">
          {Array.from({ length: total }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Ver plano ${i + 1} de ${total}`}
              aria-current={i === ativo}
              className={i === ativo ? "is-ativo" : ""}
              onClick={() => irPara(i)}
            />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Botão "Ver planos" fixo embaixo, só no celular: aparece depois que a pessoa passa do topo e
 * some enquanto os planos estão na tela.
 */
export function CtaFixoCelular() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const topo = document.querySelector(".hero-section");
    const planos = document.getElementById("planos");
    if (!topo || !planos || typeof IntersectionObserver === "undefined") return;
    const naTela = new Map<Element, boolean>([
      [topo, true],
      [planos, false],
    ]);
    const obs = new IntersectionObserver((itens) => {
      for (const i of itens) naTela.set(i.target, i.isIntersecting);
      setVisivel(!naTela.get(topo) && !naTela.get(planos));
    });
    obs.observe(topo);
    obs.observe(planos);
    return () => obs.disconnect();
  }, []);
  return (
    <Link href="/#planos" className="gc-cta-fixo" data-visivel={visivel} tabIndex={visivel ? 0 : -1} aria-hidden={!visivel}>
      Ver planos e preços
      <span aria-hidden="true">→</span>
    </Link>
  );
}
