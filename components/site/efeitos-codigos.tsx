"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  Clapperboard,
  Gamepad2,
  GraduationCap,
  MapPinned,
  Music2,
  Radio,
  Smartphone,
  Video,
  X,
  type LucideIcon,
} from "lucide-react";

/**
 * Efeitos da biblioteca Códigos Úteis do dono, refeitos para a página inicial (D88) nas cores da
 * Gigachip e sem bibliotecas externas: grade no cursor, texto trocando, antes x
 * depois no scroll, cards em arco, luz no ponteiro e botão fixo conforme o scroll.
 */

const calmo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lim = (v: number) => Math.min(1, Math.max(0, v));

/** Chama `fn(progresso)` a cada quadro de rolagem enquanto a seção está por perto. */
function useRolagem(ref: React.RefObject<HTMLElement | null>, fn: (el: HTMLElement, r: DOMRect, h: number) => void) {
  const f = useRef(fn);
  useEffect(() => {
    f.current = fn;
  });
  useEffect(() => {
    let raf = 0;
    const medir = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const h = window.innerHeight;
      if (r.bottom < -h || r.top > h * 2) return;
      f.current(el, r, h);
    };
    const pedir = () => {
      if (!raf) raf = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    return () => {
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      cancelAnimationFrame(raf);
    };
  }, [ref]);
}

/* ---------- "Grade no cursor": pontos que fogem do mouse e se ligam por fios ---------- */
export function GradeCursor() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    const pai = cv?.parentElement;
    const c = cv?.getContext("2d");
    if (!cv || !pai || !c) return;
    const ESP = 30;
    const RAIO = 170;
    let W = 0;
    let H = 0;
    let raf = 0;
    let mx = -9999;
    let my = -9999;
    let pts: { ox: number; oy: number; x: number; y: number; vx: number; vy: number }[] = [];
    const desenhar = () => {
      raf = 0;
      c.clearRect(0, 0, W, H);
      let mexe = false;
      const perto: typeof pts = [];
      for (const p of pts) {
        const dx = p.x - mx;
        const dy = p.y - my;
        const d = Math.hypot(dx, dy) || 1;
        const f = d < RAIO ? (1 - d / RAIO) * 2.4 : 0;
        p.vx = (p.vx + (dx / d) * f + (p.ox - p.x) * 0.06) * 0.82;
        p.vy = (p.vy + (dy / d) * f + (p.oy - p.y) * 0.06) * 0.82;
        p.x += p.vx;
        p.y += p.vy;
        if (Math.abs(p.vx) + Math.abs(p.vy) > 0.03) mexe = true;
        const a = d < RAIO ? 1 - d / RAIO : 0;
        if (a > 0.05) perto.push(p);
        c.fillStyle = `rgba(1,130,199,${0.2 + a * 0.8})`;
        c.beginPath();
        c.arc(p.x, p.y, 1.3 + a * 2, 0, 7);
        c.fill();
      }
      c.lineWidth = 1;
      for (let i = 0; i < perto.length; i++)
        for (let j = i + 1; j < perto.length; j++) {
          const a = perto[i]!;
          const b = perto[j]!;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > 48) continue;
          c.strokeStyle = `rgba(1,163,236,${(1 - d / 48) * 0.6})`;
          c.beginPath();
          c.moveTo(a.x, a.y);
          c.lineTo(b.x, b.y);
          c.stroke();
        }
      if (mexe) pedir();
    };
    const pedir = () => {
      if (!raf) raf = requestAnimationFrame(desenhar);
    };
    const montar = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = pai.clientWidth;
      H = pai.clientHeight;
      cv.width = W * dpr;
      cv.height = H * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      pts = [];
      for (let y = ESP / 2; y < H; y += ESP)
        for (let x = ESP / 2; x < W; x += ESP) pts.push({ ox: x, oy: y, x, y, vx: 0, vy: 0 });
      pedir();
    };
    const mover = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      mx = e.clientX - r.left;
      my = e.clientY - r.top;
      pedir();
    };
    const sair = () => {
      mx = my = -9999;
      pedir();
    };
    const ro = new ResizeObserver(montar);
    ro.observe(pai);
    const vivo = !calmo() && window.matchMedia("(hover: hover)").matches;
    if (vivo) {
      pai.addEventListener("pointermove", mover);
      pai.addEventListener("pointerleave", sair);
    }
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      pai.removeEventListener("pointermove", mover);
      pai.removeEventListener("pointerleave", sair);
    };
  }, []);
  return <canvas ref={ref} className="cx-grade" aria-hidden="true" />;
}

/* ---------- "Texto trocando informações" ---------- */
export function TextoTroca({ opcoes }: { opcoes: string[] }) {
  const [i, setI] = useState(0);
  const [saindo, setSaindo] = useState(false);
  useEffect(() => {
    if (calmo()) return;
    let t: ReturnType<typeof setTimeout>;
    const id = setInterval(() => {
      if (document.hidden) return;
      setSaindo(true);
      t = setTimeout(() => {
        setI((x) => (x + 1) % opcoes.length);
        setSaindo(false);
      }, 280);
    }, 2600);
    return () => {
      clearInterval(id);
      clearTimeout(t);
    };
  }, [opcoes.length]);
  return (
    <>
      <span className="sr-only">{opcoes[0]}</span>
      <span aria-hidden="true" key={i} className={`cx-troca ${saindo ? "is-saindo" : ""}`}>
        {opcoes[i]}
      </span>
    </>
  );
}

/* ---------- Título que sobe linha por linha, sem tarja ---------- */
export function TituloFaixa({ linhas, className = "", id }: { linhas: ReactNode[]; className?: string; id?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calmo()) return;
    el.classList.add("is-pronto");
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        el.classList.add("is-visivel");
        io.disconnect();
      },
      { rootMargin: "0px 0px -14% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <h2 ref={ref} id={id} className={`section-title cx-faixa ${className}`}>
      {linhas.map((l, i) => (
        <span key={i} className="cx-faixa-linha" style={{ ["--l" as string]: i }}>
          <span>{l}</span>{" "}
        </span>
      ))}
    </h2>
  );
}

/* ---------- "Antes x depois no scroll" ---------- */
const TROCAS = [
  { antes: "A internet acaba antes do mês", depois: "Até 400GB que renovam todo mês" },
  { antes: "Fidelidade e multa para sair", depois: "Zero fidelidade. Cancele sem multa" },
  { antes: "Consulta no SPC e Serasa", depois: "Sem consulta para contratar" },
  { antes: "Loja, fila e papelada", depois: "Tudo pelo celular, sem sair de casa" },
];

export function AntesDepois() {
  const ref = useRef<HTMLElement>(null);
  const [virados, setVirados] = useState(0);
  useRolagem(ref, (el, r, h) => {
    const p = lim(-r.top / Math.max(1, r.height - h));
    el.style.setProperty("--p", p.toFixed(4));
    let n = 0;
    el.querySelectorAll<HTMLElement>(".cx-ad-card").forEach((card, i) => {
      const fase = p * (TROCAS.length + 0.9) - 0.25 - i;
      const g = lim((fase - 0.45) / 0.55);
      const giro = g < 0.5 ? 4 * g * g * g : 1 - Math.pow(-2 * g + 2, 3) / 2;
      card.style.setProperty("--g", giro.toFixed(3));
      card.style.setProperty("--risco", lim(fase / 0.45).toFixed(3));
      if (giro > 0.5) n++;
    });
    setVirados(n);
  });
  return (
    <section ref={ref} className="cx-ad" aria-labelledby="cx-ad-t">
      <div className="cx-ad-fixo">
        <div className="container-site cx-ad-grade">
          <div>
            <h2 id="cx-ad-t" className="section-title">
              <span className="cx-ad-t1">Plano comum prende.</span>{" "}
              <span className="cx-ad-t2">Gigachip solta.</span>
            </h2>
            <p className="section-description">Role e veja o que muda quando a linha é Gigachip.</p>
            <p className={`cx-ad-placar ${virados === TROCAS.length ? "is-cheio" : ""}`} aria-hidden="true">
              <b>{virados}</b> de {TROCAS.length} problemas resolvidos
            </p>
          </div>
          <ul>
            {TROCAS.map((t) => (
              <li key={t.antes} className="cx-ad-card">
                <div className="cx-ad-antes">
                  <i aria-hidden="true">
                    <X size={20} strokeWidth={3} />
                  </i>
                  <span>
                    <span className="sr-only">Antes: </span>
                    {t.antes}
                  </span>
                </div>
                <div className="cx-ad-depois">
                  <i aria-hidden="true">
                    <Check size={20} strokeWidth={3.5} />
                  </i>
                  <span>
                    <span className="sr-only">Com a Gigachip: </span>
                    {t.depois}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ---------- "Cards em arco": o que cabe em 400GB ----------
 * Contas (consumo médio por hora): séries e lives em HD 3 GB, aulas 1,5 GB, videochamada 1,2 GB,
 * vídeos curtos 1 GB; música, jogos e mapas gastam tão pouco que cabem no mês inteiro. */
const USOS: { Icone: LucideIcon; nome: string; valor: string; un: string; cor: string }[] = [
  { Icone: Gamepad2, nome: "jogando online", valor: "24h", un: "por dia, o mês todo", cor: "noite" },
  { Icone: Video, nome: "em videochamada", valor: "330", un: "horas", cor: "claro" },
  { Icone: Clapperboard, nome: "de séries em HD", valor: "130", un: "horas", cor: "noite" },
  { Icone: Smartphone, nome: "de vídeos curtos", valor: "400", un: "horas", cor: "claro" },
  { Icone: Music2, nome: "ouvindo música", valor: "24h", un: "por dia, o mês todo", cor: "limao" },
  { Icone: GraduationCap, nome: "de aulas online", valor: "260", un: "horas", cor: "noite" },
  { Icone: Radio, nome: "de lives em HD", valor: "130", un: "horas", cor: "claro" },
  { Icone: MapPinned, nome: "com o mapa aberto", valor: "24h", un: "por dia, o mês todo", cor: "noite" },
];
const VOLTA = [...USOS.slice(-3), ...USOS, ...USOS.slice(0, 3)];

export function ArcoUsos() {
  const ref = useRef<HTMLElement>(null);
  useRolagem(ref, (el, r, h) => {
    const p = lim((h - r.top) / (h + r.height));
    el.style.setProperty("--volta", (3.2 + p * 6.6).toFixed(3));
  });
  return (
    <section ref={ref} className="cx-arco" aria-labelledby="cx-arco-t">
      <div className="container-site text-center">
        <TituloFaixa
          id="cx-arco-t"
          linhas={["O que cabe em", <span key="g" className="gc-text-gradient">400GB num mês?</span>]}
        />
      </div>
      <div className="cx-roda">
        <ul>
          {VOLTA.map(({ Icone, nome, valor, un, cor }, i) => (
            <li
              key={i}
              style={{ ["--i" as string]: i }}
              aria-hidden={i < 3 || i >= VOLTA.length - 3 ? true : undefined}
            >
              <div className={`cx-uso is-${cor}`} data-luz>
                <Icone size={44} strokeWidth={1.7} />
                <p>
                  <b>{valor}</b>
                  <small>{un}</small>
                  <span>{nome}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="cx-arco-nota">
        Cada cartão considera os 400GB usados só naquilo. Estimativa média: muda com a qualidade e o aplicativo.
      </p>
    </section>
  );
}

/* ---------- "Glow no ponteiro do mouse": uma escuta só para a página inteira ---------- */
export function LuzMouse() {
  useEffect(() => {
    if (calmo() || !window.matchMedia("(hover: hover)").matches) return;
    let chip: HTMLElement | null = null;
    const mover = (e: PointerEvent) => {
      const alvo = (e.target as HTMLElement).closest?.<HTMLElement>("[data-luz], .sim, .px-bloco");
      if (chip && chip !== alvo) {
        chip.style.setProperty("--rx", "0");
        chip.style.setProperty("--ry", "0");
        chip = null;
      }
      if (!alvo) return;
      const r = alvo.getBoundingClientRect();
      if (alvo.classList.contains("sim")) {
        chip = alvo;
        alvo.style.setProperty("--rx", ((0.5 - (e.clientY - r.top) / r.height) * 7).toFixed(2));
        alvo.style.setProperty("--ry", (((e.clientX - r.left) / r.width - 0.5) * 11).toFixed(2));
      }
      alvo.style.setProperty("--lx", `${e.clientX - r.left}px`);
      alvo.style.setProperty("--ly", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", mover, { passive: true });
    return () => document.removeEventListener("pointermove", mover);
  }, []);
  return null;
}

/* ---------- "Botão fixo na tela conforme scroll" ----------
 * Some do topo até os planos (cenas presas na tela) e no fim da página (lá já há um botão). */
export function BarraCompra({ preco }: { preco: string }) {
  const [mostra, setMostra] = useState(false);
  useEffect(() => {
    const alvos = document.querySelectorAll(".hero-section, .cx-ad, .px-passos, .cx-arco, .gc-plans-section, .final-section, footer");
    const na = new Set<Element>();
    const io = new IntersectionObserver((es) => {
      es.forEach((e) => (e.isIntersecting ? na.add(e.target) : na.delete(e.target)));
      setMostra(na.size === 0);
    });
    alvos.forEach((a) => io.observe(a));
    return () => io.disconnect();
  }, []);
  return (
    <div className={`cx-barra ${mostra ? "is-on" : ""}`} inert={!mostra}>
      <span>
        A partir de <b>{preco}</b>/mês
        <small>Sem fidelidade e sem consulta</small>
      </span>
      <Link href="/#planos">
        Ver planos <ArrowRight size={17} />
      </Link>
    </div>
  );
}
