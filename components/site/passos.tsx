"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CelularApp, TELAS } from "./celular-app";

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

/**
 * "Poucos passos. Muitos gigas." (D88): o bloco escuro abre até ocupar a tela e fica preso
 * enquanto a pessoa rola; o celular do meio mostra cada passo do fluxo oficial acontecendo.
 * Tocar num passo rola até ele.
 */
export function SecaoPassos() {
  const secao = useRef<HTMLElement>(null);
  const [passo, setPasso] = useState(0);

  useEffect(() => {
    const el = secao.current;
    if (!el) return;
    let raf = 0;
    const medir = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const h = window.innerHeight;
      if (r.bottom < -h || r.top > h * 1.5) return;
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - h)));
      el.style.setProperty("--p", p.toFixed(4));
      el.style.setProperty("--abre", Math.min(1, Math.max(0, 1 - r.top / (h * 0.75))).toFixed(4));
      setPasso(Math.min(TELAS - 1, Math.floor(p * TELAS)));
    };
    const pedir = () => {
      if (!raf) raf = requestAnimationFrame(medir);
    };
    medir();
    window.addEventListener("scroll", pedir, { passive: true });
    window.addEventListener("resize", pedir);
    return () => {
      window.removeEventListener("scroll", pedir);
      window.removeEventListener("resize", pedir);
      cancelAnimationFrame(raf);
    };
  }, []);

  const irPara = (i: number) => {
    const el = secao.current;
    if (!el) return;
    const topo = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: topo + ((i + 0.5) / TELAS) * (el.offsetHeight - window.innerHeight), behavior: "smooth" });
  };

  return (
    <section ref={secao} id="como-funciona" className="px-passos" aria-labelledby="px-passos-t">
      <div className="px-passos-fixo">
        <div className="px-passos-fundo t-dark" aria-hidden="true">
          <span className="cx-linhas">
            {[0, 1, 2, 3, 4].map((n) => (
              <i key={n} style={{ "--n": n } as CSSProperties} />
            ))}
          </span>
          <span className="px-ondas">
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="container-site px-passos-grade t-dark-texto">
          <h2 id="px-passos-t" className="section-title">
            Poucos passos.
            <br />
            <span className="gc-text-gradient">Muitos gigas.</span>
          </h2>
          <div className="px-passos-fone">
            <CelularApp tela={passo} />
          </div>
          <ol className="px-lista">
            {passos.map((p, i) => (
              <li
                key={p.titulo}
                className={i === passo ? "is-on" : i < passo ? "ja-foi" : ""}
                style={{ "--i": i } as CSSProperties}
              >
                <button type="button" onClick={() => irPara(i)} aria-current={i === passo ? "step" : undefined}>
                  <em aria-hidden="true">{i + 1}</em>
                  <span>
                    <strong>{p.titulo}</strong>
                    <span className="px-lista-abre">
                      <span>{p.texto}</span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
