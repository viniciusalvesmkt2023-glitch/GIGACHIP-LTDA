"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import { useRef, useState } from "react";
import { Clapperboard, Crown, MessageCircle, PhoneCall, ShieldCheck, Smartphone, Video } from "lucide-react";
import type { PublicPlan } from "@/lib/server/catalog";
import { Conta } from "./efeitos-home";
import { PlanWatchFoot } from "./plan-watch";
import "./planos-chip.css";

const USOS = [
  { Icone: MessageCircle, nome: "Redes e mensagens" },
  { Icone: Video, nome: "Vídeo todo dia" },
  { Icone: Clapperboard, nome: "Séries, jogos e lives" },
];
const CORES = ["claro", "azul", "noite"];

/** O contato dourado do chip. */
function Contato() {
  return (
    <svg viewBox="0 0 76 60" className="sim-ouro" aria-hidden="true">
      <defs>
        <linearGradient id="sim-ouro" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff0b8" />
          <stop offset="0.45" stopColor="#e9b949" />
          <stop offset="1" stopColor="#b57f1c" />
        </linearGradient>
      </defs>
      <rect width="76" height="60" rx="13" fill="url(#sim-ouro)" />
      <path
        d="M0 20h22a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H0M76 20H54a6 6 0 0 0-6 6v8a6 6 0 0 0 6 6h22M28 26V0M48 26V0M28 34v26M48 34v26"
        fill="none"
        stroke="#7a5410"
        strokeOpacity="0.55"
        strokeWidth="1.8"
      />
    </svg>
  );
}

/**
 * Planos da página inicial em formato de chip (D88): claro, azul e escuro. Números e preços vêm do
 * cadastro. "Qual é o seu uso?" só aponta um dos planos; quem escolhe é o cliente.
 */
export function PlanosChip({ plans }: { plans: PublicPlan[] }) {
  const [uso, setUso] = useState<number | null>(null);
  const grade = useRef<HTMLDivElement>(null);
  const meio = Math.floor(plans.length / 2);
  const maior = Math.max(1, ...plans.map((p) => p.dataTotalGb));
  const escolher = (i: number) => {
    setUso(uso === i ? null : i);
    // no celular os chips ficam um embaixo do outro: leva até o indicado
    if (uso !== i && window.matchMedia("(max-width: 1023px)").matches)
      grade.current?.children[i]?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  return (
    <>
      {plans.length === USOS.length && (
        <div className="sim-uso" role="group" aria-label="Qual é o seu uso?">
          <span>Qual é o seu uso?</span>
          <div>
            {USOS.map(({ Icone, nome }, i) => (
              <button key={nome} type="button" aria-pressed={uso === i} onClick={() => escolher(i)}>
                <Icone size={17} /> {nome}
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={grade} className={`sim-grade ${uso !== null ? "tem-dica" : ""}`}>
        {plans.map((p, i) => {
          const dica = uso === i;
          const destaque = uso === null && plans.length >= 3 && i === meio;
          const esim = p.simTypesAllowed.includes("esim");
          const fisico = p.simTypesAllowed.some((t) => t !== "esim");
          return (
            <article
              key={p.id}
              className={`sim is-${CORES[i % CORES.length]} ${i === meio ? "is-meio" : ""} ${dica ? "is-dica" : ""}`}
            >
              <div className="sim-inclina">
                {(dica || destaque) && (
                  <span className="sim-selo">
                    <Crown size={14} fill="currentColor" aria-hidden="true" />
                    {dica ? "Combina com você" : "Mais escolhido"}
                  </span>
                )}
                <div className="sim-corpo">
                  <div className="sim-topo">
                    <Contato />
                    <img src="/vivo-logo.png" alt="Rede Vivo" width={96} height={30} />
                  </div>
                  <h3 className="sim-gb">
                    <span className="sr-only">Plano Gigachip {p.dataTotalGb} GB</span>
                    <span aria-hidden="true">
                      <Conta ate={p.dataTotalGb} />
                      <small>GB</small>
                    </span>
                  </h3>
                  <p className="sim-dia">por mês, cerca de {Math.round(p.dataTotalGb / 30)} GB por dia</p>
                  <div className="sim-barra" style={{ width: `${(p.dataTotalGb / maior) * 100}%` }} aria-hidden="true">
                    <i style={{ flex: p.dataBaseGb }} />
                    {p.dataBonusGb > 0 && <i className="is-bonus" style={{ flex: p.dataBonusGb }} />}
                  </div>
                  <p className="sim-soma">
                    <b>{p.dataBaseGb} GB</b>
                    {p.dataBonusGb > 0 && (
                      <>
                        {" "}+ <b className="is-bonus">{p.dataBonusGb} GB de bônus</b>
                      </>
                    )}
                  </p>
                  <ul>
                    <li>
                      <PhoneCall size={18} /> Ligações ilimitadas
                    </li>
                    <li>
                      <ShieldCheck size={18} /> Sem fidelidade e sem multa
                    </li>
                    <li>
                      <Smartphone size={18} /> {esim && fisico ? "eSIM ou chip físico" : esim ? "eSIM" : "Chip físico"}
                    </li>
                  </ul>
                  <PlanWatchFoot
                    slug={p.slug}
                    priceCents={p.monthlyPriceCents}
                    porGb={(p.monthlyPriceCents / 100 / p.dataTotalGb).toFixed(2).replace(".", ",")}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function PlanosChipEspera() {
  return (
    <div className="sim-grade" aria-hidden="true">
      {CORES.map((c) => (
        <div key={c} className={`sim is-${c}`}>
          <div className="sim-corpo h-[640px] animate-pulse" />
        </div>
      ))}
    </div>
  );
}
