"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

/**
 * Botões de período da Visão geral (D57). Marca o botão na hora do clique e apaga levemente a tela
 * enquanto os números novos chegam do servidor (antes parecia que o clique não fazia nada).
 */
export function PeriodTabs({ atual, presets }: { atual: string; presets: readonly { chave: string; label: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [escolhido, setEscolhido] = useState(atual);
  // Quando a página termina de carregar outro período, acompanha o que veio do servidor
  const [visto, setVisto] = useState(atual);
  if (visto !== atual) {
    setVisto(atual);
    setEscolhido(atual);
  }
  useEffect(() => {
    const el = document.querySelector(".vg");
    el?.classList.toggle("is-loading", pending);
    return () => el?.classList.remove("is-loading");
  }, [pending]);
  return (
    <>
      {presets.map((pr) => (
        <a
          key={pr.chave}
          href={`/painel?periodo=${pr.chave}`}
          className={`sc-chip ${escolhido === pr.chave ? "is-on" : ""} ${pending && escolhido === pr.chave ? "is-busy" : ""}`}
          aria-busy={pending && escolhido === pr.chave}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            setEscolhido(pr.chave);
            start(() => router.push(`/painel?periodo=${pr.chave}`, { scroll: false }));
          }}
        >
          {pr.label}
        </a>
      ))}
    </>
  );
}
