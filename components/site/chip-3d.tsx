/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import { IconeApp, type NomeIcone } from "./icones-apps";
import "./chip-3d.css";

/**
 * Chip da rede Vivo em 3D no centro do topo (D88). É roxo e com a marca da Vivo de propósito: a Gigachip
 * é parceira, não operadora, então o chip não leva a logo dela. Camadas empilhadas dão a espessura, ele balança
 * sozinho e acompanha de leve o mouse (--mx/--my do Inclina). Em volta, apps que todo mundo usa.
 */
const CORTE =
  "M34 3h146a34 34 0 0 1 24 10l63 63a34 34 0 0 1 10 24v233a34 34 0 0 1-34 34H34A34 34 0 0 1 0 333V37A34 34 0 0 1 34 3Z";
const CAMADAS = 11;

const APPS: [NomeIcone, string][] = [
  ["netflix", "#e50914"],
  ["youtube", "#ff0033"],
  ["tiktok", "#0b0f17"],
  ["instagram", "radial-gradient(circle at 25% 105%, #ffd35c 8%, #f7702f 32%, #d6257d 58%, #7b3fe4 95%)"],
  ["spotify", "#1db954"],
  ["whatsapp", "linear-gradient(#5ff27a, #1fbf57)"],
];

export function Chip3D() {
  return (
    <div className="ch" data-inclina aria-hidden="true">
      <i className="ch-onda" />
      <i className="ch-onda" />
      <i className="ch-onda" />
      <div className="ch-mouse">
        <div className="ch-chip">
          {Array.from({ length: CAMADAS }, (_, k) => (
            <svg key={k} viewBox="-2 0 282 370" style={{ transform: `translateZ(${k * 2.8 - 28}px)` }}>
              <path d={CORTE} fill={k === 0 ? "#660099" : "#3a0061"} />
            </svg>
          ))}
          <svg viewBox="-2 0 282 370" style={{ transform: "translateZ(3px)" }}>
            <defs>
              <linearGradient id="ch-roxo" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#c063f2" />
                <stop offset="0.45" stopColor="#8a1fc4" />
                <stop offset="1" stopColor="#4d0080" />
              </linearGradient>
              <linearGradient id="ch-ouro" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#fff0b8" />
                <stop offset="0.45" stopColor="#f0b43a" />
                <stop offset="0.7" stopColor="#ffe39a" />
                <stop offset="1" stopColor="#d9962a" />
              </linearGradient>
            </defs>
            <path d={CORTE} fill="url(#ch-roxo)" stroke="#e3b8fb" strokeWidth="2.5" />
            <rect x="58" y="148" width="162" height="128" rx="26" fill="url(#ch-ouro)" />
            <path
              d="M58 191h50M58 233h50M170 191h50M170 233h50M108 148v128M170 148v128M108 212h62"
              fill="none"
              stroke="#8a5d0c"
              strokeWidth="3"
            />
            <text x="139" y="326" textAnchor="middle" fill="#fff" fontSize="25" fontWeight="600">
              Rede Vivo
            </text>
          </svg>
          <img src="/vivo-logo.png" alt="" width={96} height={30} />
        </div>
      </div>
      {APPS.map(([nome, cor], i) => (
        <span key={nome} className={`ch-app a${i}`} style={{ background: cor }}>
          <IconeApp nome={nome} size={34} />
        </span>
      ))}
    </div>
  );
}
