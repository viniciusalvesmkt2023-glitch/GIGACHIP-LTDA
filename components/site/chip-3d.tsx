/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import type { CSSProperties } from "react";
import { IconeApp, type NomeIcone } from "./icones-apps";
import "./chip-3d.css";

/**
 * Chip em 3D no centro do topo (D88), no azul do site e com a marca da Vivo. Não leva a logo da
 * Gigachip de propósito: ela é parceira, não operadora.
 * A cada troca da frase ("do filme.", "da live."...) a luz sai do contato dourado, corre pelo circuito
 * e acende o app daquela frase; em "do mês." acende todos.
 */
export type AppDoChip = "netflix" | "instagram" | "twitch" | "youtube" | "todos";

type Ponto = {
  nome: NomeIcone;
  cor: string; // fundo do ícone
  luz: string; // cor da luz que chega nele
  x: number;
  y: number;
  fio: string; // do chip até o app
  trilha: string; // do contato dourado até a borda do chip
};

const PONTOS: Ponto[] = [
  { nome: "netflix", cor: "#e50914", luz: "#ff3b45", x: 46, y: 82, fio: "M170 160H118Q104 160 104 146V96Q104 82 90 82H84", trilha: "M58 169H26V122H0" },
  { nome: "whatsapp", cor: "linear-gradient(#5ff27a, #1fbf57)", luz: "#2fd566", x: 36, y: 250, fio: "M170 250H74", trilha: "M58 212H0" },
  { nome: "youtube", cor: "#ff0033", luz: "#ff3b5f", x: 46, y: 418, fio: "M170 340H118Q104 340 104 354V404Q104 418 90 418H84", trilha: "M58 255H26V302H0" },
  {
    nome: "instagram",
    cor: "radial-gradient(circle at 25% 105%, #ffd35c 8%, #f7702f 32%, #d6257d 58%, #7b3fe4 95%)",
    luz: "#e8439a",
    x: 514,
    y: 82,
    fio: "M390 172H442Q456 172 456 158V96Q456 82 470 82H476",
    trilha: "M220 169H252V134H278",
  },
  { nome: "spotify", cor: "#1db954", luz: "#2fd566", x: 524, y: 250, fio: "M390 250H486", trilha: "M220 212H278" },
  { nome: "twitch", cor: "#9146ff", luz: "#a366ff", x: 514, y: 418, fio: "M390 340H442Q456 340 456 354V404Q456 418 470 418H476", trilha: "M220 255H252V302H278" },
];

/** Fios curtos que só completam o desenho do circuito. */
const ENFEITES: [string, number, number][] = [
  ["M170 192H92", 86, 192],
  ["M170 308H92", 86, 308],
  ["M390 204H468", 474, 204],
  ["M390 308H468", 474, 308],
];
const BORDAS = 10;

export function Chip3D({ ativo, passo }: { ativo: AppDoChip; passo: number }) {
  const acesos = PONTOS.filter((p) => ativo === "todos" || p.nome === ativo);
  const lado = ativo === "todos" ? "" : acesos[0]!.x < 280 ? "vai-esq" : "vai-dir";
  const cor = (p: Ponto) => ({ "--luz": p.luz }) as CSSProperties;
  return (
    <div className="ch" data-inclina aria-hidden="true">
      <span className="ch-brilho" />
      <svg className="ch-fios" viewBox="0 0 560 490">
        {ENFEITES.map(([d, x, y]) => (
          <g key={d} className="ch-enfeite">
            <path d={d} />
            <circle cx={x} cy={y} r="5" />
          </g>
        ))}
        {PONTOS.map((p) => (
          <g key={p.nome}>
            <path d={p.fio} className="ch-fio" />
            <path d={p.fio} className="ch-dados" />
          </g>
        ))}
        {acesos.map((p) => (
          <g key={`${passo}-${p.nome}`} style={cor(p)}>
            <path d={p.fio} pathLength="100" className="ch-raio" />
            <path d={p.fio} pathLength="100" className="ch-raio is-miolo" />
          </g>
        ))}
      </svg>

      {PONTOS.map((p) => {
        const on = acesos.includes(p);
        return (
          <span key={p.nome} className="ch-app" style={{ left: p.x, top: p.y, ...cor(p) }}>
            {on && <i key={passo} className="ch-anel" />}
            <b key={on ? passo : "apagado"} className={on ? (ativo === "todos" ? "is-on is-todos" : "is-on") : ""} style={{ background: p.cor }}>
              <IconeApp nome={p.nome} size={38} />
            </b>
          </span>
        );
      })}

      <span className="ch-sombra" />
      <div className="ch-flutua">
        <div className="ch-mouse">
          <div className={`ch-chip ${lado}`}>
            {Array.from({ length: BORDAS }, (_, k) => (
              <i key={k} className="ch-borda" style={{ transform: `translateZ(${k * 3 - 15}px)` }} />
            ))}
            <div className="ch-face">
              <svg viewBox="0 0 278 370">
                <defs>
                  <linearGradient id="ch-ouro" x1="0" y1="0" x2="1" y2="1">
                    <stop stopColor="#fff0b8" />
                    <stop offset="0.45" stopColor="#f0b43a" />
                    <stop offset="0.7" stopColor="#ffe39a" />
                    <stop offset="1" stopColor="#d9962a" />
                  </linearGradient>
                </defs>
                {PONTOS.map((p) => (
                  <path key={p.nome} d={p.trilha} className="ch-trilha" />
                ))}
                {acesos.map((p) => (
                  <path key={`${passo}-${p.nome}`} d={p.trilha} pathLength="100" className="ch-trilha-luz" />
                ))}
                <rect x="58" y="148" width="162" height="128" rx="26" fill="url(#ch-ouro)" />
                <path
                  d="M58 191h50M58 233h50M170 191h50M170 233h50M108 148v128M170 148v128M108 212h62"
                  fill="none"
                  stroke="#8a5d0c"
                  strokeWidth="3"
                />
                <rect key={passo} x="58" y="148" width="162" height="128" rx="26" className="ch-flash" />
                <text x="139" y="333" textAnchor="middle" fill="#fff" fontSize="25" fontWeight="600">
                  Rede Vivo
                </text>
              </svg>
              <img src="/vivo-logo.png" alt="" width={96} height={30} />
              <span className="ch-reflexo" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
