"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

/**
 * Tema do painel (D66): claro, escuro ou automático (segue o computador/celular).
 * A escolha fica no navegador (localStorage). O atributo data-tema="escuro" no <html> liga o
 * arquivo tema-escuro.css. Um script curto aplica o tema antes de a tela aparecer (sem piscar
 * branco) e o atributo sai quando a pessoa deixa o painel (tela de entrar e site continuam claros).
 */
export type Tema = "claro" | "escuro" | "auto";
const CHAVE = "gc-tema";
const EVENTO = "gc-tema";

const SCRIPT = `(function(){try{var t=localStorage.getItem("${CHAVE}");var e=t==="escuro"||(t==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches);if(e)document.documentElement.setAttribute("data-tema","escuro")}catch(_){}})()`;

function lerTema(): Tema {
  try {
    const t = window.localStorage.getItem(CHAVE);
    return t === "escuro" || t === "auto" ? t : "claro";
  } catch {
    return "claro";
  }
}

function aplicar(t: Tema) {
  const escuro = t === "escuro" || (t === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (escuro) document.documentElement.setAttribute("data-tema", "escuro");
  else document.documentElement.removeAttribute("data-tema");
}

/** Vai no painel (menu e tela de espera): aplica o tema e acompanha as mudanças. */
export function TemaPainel() {
  useLayoutEffect(() => {
    aplicar(lerTema());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const atualizar = () => aplicar(lerTema());
    mq.addEventListener("change", atualizar);
    window.addEventListener(EVENTO, atualizar);
    window.addEventListener("storage", atualizar);
    return () => {
      mq.removeEventListener("change", atualizar);
      window.removeEventListener(EVENTO, atualizar);
      window.removeEventListener("storage", atualizar);
      document.documentElement.removeAttribute("data-tema");
    };
  }, []);
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: SCRIPT }}
    />
  );
}

const PROXIMO: Record<Tema, Tema> = { claro: "escuro", escuro: "auto", auto: "claro" };
const ROTULO: Record<Tema, string> = { claro: "Tema claro", escuro: "Tema escuro", auto: "Tema automático" };
const ICONE = { claro: Sun, escuro: Moon, auto: Monitor };

/** Botão do menu: Claro → Escuro → Automático. */
export function TemaBotao({ mini }: { mini: boolean }) {
  const [tema, setTema] = useState<Tema>("claro");
  useEffect(() => {
    const id = requestAnimationFrame(() => setTema(lerTema()));
    return () => cancelAnimationFrame(id);
  }, []);
  const trocar = () => {
    const novo = PROXIMO[tema];
    try {
      window.localStorage.setItem(CHAVE, novo);
    } catch {
      // sem armazenamento: vale só até recarregar
    }
    setTema(novo);
    aplicar(novo);
    window.dispatchEvent(new Event(EVENTO));
  };
  const Icon = ICONE[tema];
  const dica = `${ROTULO[tema]} — clique para ${ROTULO[PROXIMO[tema]].toLowerCase()}`;
  return (
    <button type="button" className="pn-link pn-tema-btn" onClick={trocar} title={mini ? dica : `Clique para ${ROTULO[PROXIMO[tema]].toLowerCase()}`} aria-label={dica}>
      <span className="pn-link-ic">
        <Icon size={17} />
      </span>
      <span className="pn-link-label">{ROTULO[tema]}</span>
    </button>
  );
}
