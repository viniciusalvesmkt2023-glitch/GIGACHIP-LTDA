"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Cpu, QrCode } from "lucide-react";
import { CelularGuia, detectarSistema, type Sistema } from "@/app/(fluxo)/ativacao/esim-guia";
import { PASSOS_ESIM, VersoChip } from "@/app/(fluxo)/ativacao/registro";
import "@/app/(fluxo)/fluxo.css";
import "./teste-como-enviar.css";

const semAssinatura = () => () => {};

/**
 * "Como enviar o ID do celular ou a foto do chip" na página do teste grátis (D78): o mesmo passo a
 * passo da ativação. No eSIM o celular animado passa sozinho pelos 4 passos (para quem pede menos
 * movimento, só ao tocar).
 */
export function TesteComoEnviar() {
  const [aba, setAba] = useState<"esim" | "chip">("esim");
  const detectado = useSyncExternalStore(semAssinatura, detectarSistema, () => "android" as Sistema);
  const [os, setOs] = useState<Sistema | null>(null);
  const sistema = os ?? detectado;
  const [passo, setPasso] = useState(1);
  const [parado, setParado] = useState(false);

  useEffect(() => {
    if (aba !== "esim" || parado || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setPasso((p) => (p % PASSOS_ESIM.length) + 1), 3600);
    return () => window.clearInterval(t);
  }, [aba, parado]);

  return (
    <div className="tce">
      <div className="tce-abas" role="tablist" aria-label="Tipo de chip">
        <button type="button" role="tab" aria-selected={aba === "esim"} className={aba === "esim" ? "is-on" : ""} onClick={() => setAba("esim")}>
          <QrCode size={17} /> eSIM: print do *#06#
        </button>
        <button type="button" role="tab" aria-selected={aba === "chip"} className={aba === "chip" ? "is-on" : ""} onClick={() => setAba("chip")}>
          <Cpu size={17} /> Chip físico: foto do verso
        </button>
      </div>

      {aba === "esim" ? (
        <div className="tce-box">
          <div className="tce-fone">
            <CelularGuia key={`${sistema}-${passo}`} passo={passo} os={sistema} />
          </div>
          <div>
            <div className="eg-os" role="radiogroup" aria-label="Qual é o seu celular?">
              <span>Seu celular:</span>
              {(["ios", "android"] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={sistema === s} className={sistema === s ? "is-on" : ""} onClick={() => setOs(s)}>
                  {s === "ios" ? "iPhone" : "Android"}
                </button>
              ))}
            </div>
            <ol className="tce-passos">
              {PASSOS_ESIM.map((p, i) => (
                <li key={p.titulo} className={passo === i + 1 ? "is-on" : ""}>
                  <button
                    type="button"
                    onClick={() => {
                      setParado(true);
                      setPasso(i + 1);
                    }}
                  >
                    <span className="tce-n">{i + 1}</span>
                    <span>
                      <b>{p.titulo}</b>
                      {passo === i + 1 && <small>{p.texto(sistema)}</small>}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <p className="tce-dica">Esse print mostra o EID e o IMEI do celular, que a Vivo usa para criar o seu eSIM.</p>
          </div>
        </div>
      ) : (
        <div className="tce-box">
          <div className="tce-fone">
            <VersoChip />
          </div>
          <ol className="tce-passos is-chip">
            <li className="is-on">
              <span className="tce-n">1</span>
              <span>
                <b>Pegue o chip Vivo novo, ainda lacrado</b>
                <small>Ele precisa estar na embalagem.</small>
              </span>
            </li>
            <li className="is-on">
              <span className="tce-n">2</span>
              <span>
                <b>Vire a embalagem</b>
                <small>No verso tem um código de barras e um número que começa com 8955.</small>
              </span>
            </li>
            <li className="is-on">
              <span className="tce-n">3</span>
              <span>
                <b>Tire uma foto nítida do verso</b>
                <small>Com boa luz e sem reflexo, e envie no pedido do teste.</small>
              </span>
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
