"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";
import { BadgeCheck, PhoneCall, Unlock } from "lucide-react";
import { Botao } from "./botao";
import { TextoTroca } from "./efeitos-codigos";
import { Inclina } from "./efeitos-home";
import { IconeApp, type NomeIcone } from "./icones-apps";
import { PhoneHero } from "./phone-hero";
import "./topo-home.css";

/**
 * Topo da página inicial (D88): título de ponta a ponta, celular inteiro no centro (o pé passa por
 * cima da faixa de benefícios) e, à direita, o preço. Tocar em 200/300/400GB troca o preço e o plano
 * que aparece no celular. Preços vêm do cadastro.
 */
export type PlanoTopo = { slug: string; gb: number; precoCents: number };

const Escolha = createContext<{ gb: number | null; escolher: (gb: number) => void }>({ gb: null, escolher: () => {} });

const FINAIS = ["do mês.", "do filme.", "da live.", "do jogo.", "da aula."];

const APPS: [NomeIcone, string][] = [
  ["netflix", "#e50914"],
  ["youtube", "#ff0033"],
  ["tiktok", "#0b0f17"],
  ["instagram", "radial-gradient(circle at 25% 105%, #ffd35c 8%, #f7702f 32%, #d6257d 58%, #7b3fe4 95%)"],
  ["spotify", "#1db954"],
  ["whatsapp", "linear-gradient(#5ff27a, #1fbf57)"],
];

export function TopoHome({ children }: { children: ReactNode }) {
  const [gb, escolher] = useState<number | null>(null);
  return (
    <Escolha.Provider value={{ gb, escolher }}>
      <section className="tp">
        <span className="tp-fundo" aria-hidden="true">
          <i />
        </span>
        <Inclina className="tp-grade" forca={8}>
          <h1 className="tp-titulo">
            {["Use", "sem", "medo."].map((p) => (
              <span key={p}>
                <span>{p}</span>{" "}
              </span>
            ))}
          </h1>
          <div className="tp-esq">
            <div className="hero-eyebrow">
              <span className="status-dot" aria-hidden="true" />
              <strong>+800 linhas vendidas</strong> na rede Vivo
            </div>
            <p className="tp-sub">
              <span>Sua internet não</span> <span>acaba no meio</span> <TextoTroca opcoes={FINAIS} />
            </p>
            <ul className="tp-lista">
              <li>
                <Unlock size={17} /> Sem fidelidade
              </li>
              <li>
                <BadgeCheck size={17} /> Sem consulta ao SPC/Serasa
              </li>
              <li>
                <PhoneCall size={17} /> Ligações ilimitadas
              </li>
            </ul>
          </div>
          <div className="tp-palco" data-inclina>
            {APPS.map(([nome, cor], i) => (
              <span key={nome} className={`tp-app a${i}`} style={{ background: cor }} aria-hidden="true">
                <IconeApp nome={nome} size={30} />
              </span>
            ))}
            <PhoneHero planoGb={gb ?? undefined} notificacoes={false} />
          </div>
          <div className="tp-dir">
            {children}
            <div className="tp-acoes">
              <Botao href="/#planos">Escolher meu plano</Botao>
              <Link href="/#teste" className="px-cta-2">
                Testar grátis por 24h
              </Link>
            </div>
          </div>
        </Inclina>
      </section>
    </Escolha.Provider>
  );
}

/** Botões de internet + preço. Sem planos (carregando), só guarda o espaço. */
export function EscolhaTopo({ planos }: { planos: PlanoTopo[] }) {
  const { gb, escolher } = useContext(Escolha);
  const atual = planos.find((p) => p.gb === gb) ?? planos[0];
  if (!atual) return <div className="tp-escolha" aria-hidden="true" />;
  const [reais, centavos] = (atual.precoCents / 100).toFixed(2).split(".");
  return (
    <div className="tp-escolha">
      <p className="tp-rotulo">Quanta internet você quer?</p>
      <div className="tp-gbs" role="group" aria-label="Internet por mês">
        {planos.map((p) => (
          <button key={p.slug} type="button" aria-pressed={p === atual} onClick={() => escolher(p.gb)}>
            {p.gb}
            <small>GB</small>
          </button>
        ))}
      </div>
      <p className="tp-preco" aria-live="polite">
        <small>R$</small>
        <b key={atual.slug}>{reais}</b>
        <small>,{centavos}/mês</small>
      </p>
    </div>
  );
}
