"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Gift, Radio, Smartphone } from "lucide-react";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";
import { Botao } from "./botao";
import { Chip3D, type AppDoChip } from "./chip-3d";
import { TextoTroca } from "./efeitos-codigos";
import { Inclina } from "./efeitos-home";
import "./topo-home.css";

/**
 * Topo da página inicial (D88): título de ponta a ponta, chip 3D no centro (acende o app da frase) e as vantagens à direita.
 * Sem preço e sem planos aqui, de propósito: primeiro o valor, depois a seção de planos.
 */
const FINAIS = ["do mês.", "do filme.", "da live.", "do jogo.", "da aula."];
/** App que acende no chip em cada final da frase (mesma ordem). */
const ACENDE: AppDoChip[] = ["todos", "netflix", "instagram", "twitch", "youtube"];

const VANTAGENS = [
  { Icone: Gift, titulo: `Teste ${TRIAL_HOURS}h de graça`, texto: "Sem pagar nada e sem cartão" },
  { Icone: Smartphone, titulo: "Sem sair de casa", texto: "Você pede tudo pelo celular" },
  { Icone: Radio, titulo: "Sinal da rede Vivo", texto: "No eSIM ou no chip físico" },
];

export function TopoHome() {
  const [passo, setPasso] = useState(0);
  const proximo = useCallback(() => setPasso((x) => x + 1), []);
  return (
    <section className="tp">
      <span className="tp-fundo" aria-hidden="true" />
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
            <span>Sua internet não</span> <span>acaba no meio</span> <TextoTroca opcoes={FINAIS} aoTrocar={proximo} />
          </p>
          <p className="tp-texto">
            Internet de sobra na rede Vivo, com ligações ilimitadas. Sem fidelidade e sem consulta ao SPC/Serasa.
          </p>
        </div>
        <div className="tp-palco">
          <Chip3D ativo={ACENDE[passo % ACENDE.length]!} passo={passo} />
        </div>
        <div className="tp-dir">
          <ul className="tp-valor">
            {VANTAGENS.map(({ Icone, titulo, texto }) => (
              <li key={titulo}>
                <Icone size={22} aria-hidden="true" />
                <span>
                  <b>{titulo}</b>
                  {texto}
                </span>
              </li>
            ))}
          </ul>
          <div className="tp-acoes">
            <Botao href="/#planos">Conhecer os planos</Botao>
            <Link href="/#teste" className="px-cta-2">
              Testar grátis por {TRIAL_HOURS}h
            </Link>
          </div>
        </div>
      </Inclina>
    </section>
  );
}
