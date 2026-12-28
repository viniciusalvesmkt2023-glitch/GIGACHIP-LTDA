"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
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
  type LucideIcon,
} from "lucide-react";

/**
 * Efeitos da biblioteca Códigos Úteis do dono, refeitos para a página inicial (D88) nas cores da
 * Gigachip e sem bibliotecas externas: texto trocando, cards em
 * arco e botão fixo conforme o scroll. As partes da página não têm efeito de rolagem (pedido do dono).
 */

const calmo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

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

/** Título em duas linhas. */
export function TituloFaixa({ linhas, className = "", id }: { linhas: ReactNode[]; className?: string; id?: string }) {
  return (
    <h2 id={id} className={`section-title cx-faixa ${className}`}>
      {linhas.map((l, i) => (
        <span key={i}>{l} </span>
      ))}
    </h2>
  );
}

/* ---------- Antes x depois ---------- */
const TROCAS = [
  { antes: "A internet acaba antes do mês", depois: "Até 400GB que renovam todo mês" },
  { antes: "Fidelidade e multa para sair", depois: "Zero fidelidade. Cancele sem multa" },
  { antes: "Consulta no SPC e Serasa", depois: "Sem consulta para contratar" },
  { antes: "Loja, fila e papelada", depois: "Tudo pelo celular, sem sair de casa" },
];

export function AntesDepois() {
  return (
    <section className="cx-ad" aria-labelledby="cx-ad-t">
      <div className="container-site cx-ad-grade">
        <div>
          <h2 id="cx-ad-t" className="section-title">
            <span className="cx-ad-t1">Plano comum prende.</span> <span className="gc-text-gradient">Gigachip solta.</span>
          </h2>
          <p className="section-description">Veja o que muda quando a linha é Gigachip.</p>
        </div>
        <ul>
          {TROCAS.map((t) => (
            <li key={t.antes}>
              <i aria-hidden="true">
                <Check size={22} strokeWidth={3.5} />
              </i>
              <p>
                <s>
                  <span className="sr-only">Antes: </span>
                  {t.antes}
                </s>
                <strong>
                  <span className="sr-only">Com a Gigachip: </span>
                  {t.depois}
                </strong>
              </p>
            </li>
          ))}
        </ul>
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
  return (
    <section className="cx-arco" aria-labelledby="cx-arco-t">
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
              <div className={`cx-uso is-${cor}`}>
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

/* ---------- "Botão fixo na tela conforme scroll" ----------
 * Some do topo até os planos e no fim da página (lá já há um botão). */
export function BarraCompra({ preco }: { preco: string }) {
  const [mostra, setMostra] = useState(false);
  useEffect(() => {
    const alvos = document.querySelectorAll(".hero-section, .cx-ad, .tr, .cx-arco, .gc-plans-section, .final-section, footer");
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
