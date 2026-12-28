"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FileSignature, QrCode, Smartphone, Wifi } from "lucide-react";
import { CelularApp, TELAS } from "./celular-app";
import "./passos.css";

/** Passos do fluxo oficial (D28). */
const passos = [
  { titulo: "Escolha seu plano", texto: "200GB, 300GB ou 400GB. Escolha o que combina com você." },
  { titulo: "Cadastre-se e pague", texto: "Preencha seus dados e pague com PIX." },
  {
    titulo: "Envie os dados do chip",
    texto: "eSIM: digite *#06# e envie o print. Chip físico: envie a foto do verso da embalagem.",
  },
  { titulo: "Assine o contrato", texto: "Tudo pelo e-mail, com seu documento e uma selfie." },
  { titulo: "Pronto. Linha ativada!", texto: "Você recebe seu número por e-mail. É só aproveitar." },
];

const ICONES = [Wifi, QrCode, Smartphone, FileSignature];
/** Trilha entre os quadrados, no desenho de 1180 × 610 (a última chega no celular). */
const TRILHAS = [
  "M210 145H290Q318 145 318 173V322",
  "M424 430H500Q528 430 528 402V254",
  "M634 145H710Q738 145 738 173V322",
  "M844 430H902",
];
const PASSO_MS = 1300;

/**
 * "Poucos passos. Muitos gigas." (D88): uma trilha de luz liga os quadrados do fluxo oficial até
 * chegar no celular com a linha ativada. Anda sozinha em uns 6 segundos quando aparece na tela,
 * sem prender a rolagem; tocar num quadrado mostra aquele passo.
 */
export function SecaoPassos() {
  const quadro = useRef<HTMLDivElement>(null);
  const [passo, setPasso] = useState(0);
  const [anda, setAnda] = useState(false);

  useEffect(() => {
    const el = quadro.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        io.disconnect();
        // quem pede menos movimento já vê a trilha completa
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPasso(TELAS - 1);
        else setAnda(true);
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!anda || passo >= TELAS - 1) return;
    const t = setTimeout(() => setPasso((p) => p + 1), PASSO_MS);
    return () => clearTimeout(t);
  }, [anda, passo]);

  const fim = passo === TELAS - 1;
  const ultimo = passos[TELAS - 1]!;
  return (
    <section className="tr" aria-labelledby="px-passos-t">
      <div className="container-site">
        <h2 id="px-passos-t" className="section-title">
          Poucos passos. <span className="gc-text-gradient">Muitos gigas.</span>
        </h2>
        <div ref={quadro} className="tr-quadro">
          <svg viewBox="0 0 1180 610" className="tr-linhas" aria-hidden="true">
            {TRILHAS.map((d, i) => (
              <g key={d} className={passo > i ? "is-on" : ""}>
                <path d={d} className="is-base" />
                <path d={d} className="is-luz" pathLength={1} />
              </g>
            ))}
          </svg>
          <ol>
            {passos.slice(0, -1).map((p, i) => {
              const Icone = ICONES[i]!;
              return (
                <li
                  key={p.titulo}
                  className={`${i <= passo ? "is-aceso" : ""} ${i === passo ? "is-on" : ""}`}
                  style={{ "--i": i } as CSSProperties}
                >
                  <button
                    type="button"
                    aria-current={i === passo ? "step" : undefined}
                    onClick={() => {
                      setAnda(false);
                      setPasso(i);
                    }}
                  >
                    <span className="tr-ico">
                      <Icone size={26} />
                    </span>
                    <span>
                      <strong>
                        {i + 1}. {p.titulo}
                      </strong>
                      <small>{p.texto}</small>
                    </span>
                  </button>
                </li>
              );
            })}
            <li className={`tr-fim ${fim ? "is-aceso is-on" : ""}`}>
              <div className="tr-fone">
                <CelularApp tela={passo} />
              </div>
              <p>
                <strong>{ultimo.titulo}</strong>
                <small>{ultimo.texto}</small>
              </p>
            </li>
          </ol>
        </div>
      </div>
    </section>
  );
}
