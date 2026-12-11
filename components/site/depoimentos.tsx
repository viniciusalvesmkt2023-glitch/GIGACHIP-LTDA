"use client";

import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { youtubeEmbed, youtubeThumb, type Depoimento } from "@/lib/domain/depoimentos";
import "./depoimentos.css";

/**
 * Depoimentos em vídeo (D74): cartões em pé (9:16) numa faixa que arrasta para o lado.
 * Só a capa carrega com a página; o YouTube entra quando o visitante toca em "assistir".
 * Tocar em outro vídeo para o anterior.
 */
export function DepoimentosVideo({ lista }: { lista: Depoimento[] }) {
  const [tocando, setTocando] = useState<string | null>(null);
  const faixa = useRef<HTMLDivElement>(null);
  const passo = (d: -1 | 1) => {
    const el = faixa.current;
    if (!el) return;
    const card = el.querySelector<HTMLElement>(".dv-card");
    el.scrollBy({ left: d * ((card?.offsetWidth ?? 240) + 16), behavior: "smooth" });
  };

  return (
    <section id="depoimentos" className="section dv-section scroll-mt-24" aria-labelledby="dv-titulo">
      <div className="container-site">
        <div className="text-center">
          <p className="section-eyebrow">QUEM JÁ É GIGACHIP</p>
          <h2 id="dv-titulo" className="section-title">
            Clientes de verdade,
            <br />
            <span className="gc-text-gradient">contando como foi.</span>
          </h2>
          <p className="section-description">Toque no vídeo para assistir.</p>
        </div>

        <div className="dv-wrap">
          {lista.length > 3 && (
            <button type="button" className="dv-nav dv-prev" onClick={() => passo(-1)} aria-label="Vídeos anteriores">
              <ChevronLeft size={22} />
            </button>
          )}
          <div ref={faixa} className={`dv-faixa${lista.length <= 3 ? " is-poucos" : ""}`}>
            {lista.map((d) => (
              <figure key={d.video} className="dv-card">
                <div className="dv-video">
                  {tocando === d.video ? (
                    <iframe
                      src={youtubeEmbed(d.video)}
                      title={`Depoimento de ${d.nome}`}
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  ) : (
                    <button type="button" className="dv-capa" onClick={() => setTocando(d.video)} aria-label={`Assistir o depoimento de ${d.nome}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={youtubeThumb(d.video)} alt="" loading="lazy" decoding="async" />
                      <span className="dv-play" aria-hidden="true">
                        <Play size={26} fill="currentColor" />
                      </span>
                    </button>
                  )}
                </div>
                <figcaption>
                  <strong>{d.nome}</strong>
                  {d.frase && <span>“{d.frase}”</span>}
                </figcaption>
              </figure>
            ))}
          </div>
          {lista.length > 3 && (
            <button type="button" className="dv-nav dv-next" onClick={() => passo(1)} aria-label="Próximos vídeos">
              <ChevronRight size={22} />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
