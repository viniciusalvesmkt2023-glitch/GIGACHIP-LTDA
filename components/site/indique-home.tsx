"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgePercent, Gift, InfinityIcon as Sem, User, Users, Wallet } from "lucide-react";
import "./indique-home.css";

/**
 * "Indique e ganhe R$ 50" na página inicial (D72): mostra para quem ainda não é cliente que,
 * depois de contratar, cada amigo que ativar a linha pelo link dele vale R$ 50.
 * Visual escolhido pelo dono: fundo azul do site, textos "Indicou, ativou, ganhou." e um
 * simulador (arrasta e vê quanto ganharia — marcado como simulação).
 */

const VANTAGENS = [
  { Icon: Sem, texto: "Sem limite de indicações" },
  { Icon: BadgePercent, texto: "Desconto na mensalidade" },
  { Icon: Wallet, texto: "Ou Pix na sua conta" },
];

function Botoes({ claro = false }: { claro?: boolean }) {
  return (
    <div className="ih-botoes">
      <Link href="/#planos" className={claro ? "ih-btn ih-btn-claro" : "ih-btn"}>
        Quero ser cliente e indicar <ArrowRight size={18} />
      </Link>
      <Link href="/indique" className="ih-link">
        Como funciona
      </Link>
    </div>
  );
}

/** Número que sobe/desce animado até o valor novo. */
function useContador(alvo: number) {
  const [v, setV] = useState(alvo);
  const atual = useRef(alvo);
  useEffect(() => {
    const de = atual.current;
    if (de === alvo) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      atual.current = alvo;
      const t = requestAnimationFrame(() => setV(alvo));
      return () => cancelAnimationFrame(t);
    }
    const t0 = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const k = Math.min(1, (t - t0) / 450);
      const val = Math.round(de + (alvo - de) * (1 - (1 - k) ** 3));
      atual.current = val;
      setV(val);
      if (k < 1) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [alvo]);
  return v;
}

const RAPIDOS = [1, 3, 5, 10];

/** Caixa branca do simulador (também usada na página /indique). */
export function SimuladorBox() {
  const [n, setN] = useState(3);
  const valor = useContador(n * 50);
  return (
    <div className="ih-sim-box">
      <span className="ih-sim-selo">
        R$ 50 <small>por amigo</small>
      </span>
      <p className="ih-sim-rot">
        <Users size={16} /> Quantos amigos você indicaria?
      </p>
      <div className="ih-rapidos" role="group" aria-label="Escolha rápida">
        {RAPIDOS.map((q) => (
          <button key={q} type="button" className={q === n ? "is-on" : ""} onClick={() => setN(q)} aria-pressed={q === n}>
            {q}
          </button>
        ))}
      </div>
      <input
        type="range"
        min={1}
        max={10}
        value={n}
        onChange={(e) => setN(Number(e.target.value))}
        className="ih-range"
        aria-label="Amigos indicados"
        style={{ ["--p" as string]: `${((n - 1) / 9) * 100}%` }}
      />
      <div className="ih-pessoas" aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={i < n ? "is-on" : ""}>
            <User size={16} />
          </span>
        ))}
      </div>
      <p className="ih-sim-rot2">
        Com <b>{n}</b> {n === 1 ? "amigo" : "amigos"}, você ganharia
      </p>
      <p className="ih-sim-total" aria-live="polite">
        R$ {valor.toLocaleString("pt-BR")}
        <span key={n} className="ih-notas" aria-hidden="true">
          {Array.from({ length: Math.min(n, 6) }, (_, i) => (
            <i key={i} style={{ ["--n" as string]: i }}>
              +R$ 50
            </i>
          ))}
        </span>
      </p>
      <p className="ih-sim-obs">Simulação · sem limite de indicações · desconto ou Pix</p>
    </div>
  );
}

function Simulador() {
  return (
    <div className="ih-sim">
      <div className="ih-sim-texto">
        <span className="ih-pill ih-pill-claro">
          <Gift size={14} /> Indique e ganhe
        </span>
        <h2 id="ih-titulo" className="ih-sim-title">
          Indicou, ativou, <span>ganhou.</span>
        </h2>
        <p className="ih-sim-sub">
          Virou cliente Gigachip? Cada amigo que ativar a linha pelo seu link coloca <b>R$ 50</b> no seu bolso.
        </p>
        <ul className="ih-chips ih-chips-claro">
          {VANTAGENS.map(({ Icon, texto }) => (
            <li key={texto}>
              <Icon size={16} /> {texto}
            </li>
          ))}
        </ul>
        <Botoes claro />
      </div>
      <SimuladorBox />
    </div>
  );
}

export function IndiqueHome() {
  return (
    <section id="indique-e-ganhe" className="ih-section gc-onda scroll-mt-24" aria-labelledby="ih-titulo">
      <div className="container-site">
        <Simulador />
      </div>
    </section>
  );
}
