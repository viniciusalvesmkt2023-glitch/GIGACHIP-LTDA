"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Play, Quote } from "lucide-react";
import { youtubeEmbed, youtubeThumb, type Depoimento } from "@/lib/domain/depoimentos";
import "./depoimentos.css";

/**
 * Depoimentos em vídeo (D74): cartões em pé (9:16) com borda em degradê, levemente inclinados,
 * numa faixa que arrasta para o lado (pontinhos no celular, setas no computador com 4+ vídeos).
 * Só a capa carrega com a página; o YouTube entra quando o visitante toca. O nome do cliente
 * não aparece no site — só a frase, se o dono escreveu uma.
 */
export function DepoimentosVideo({ lista }: { lista: Depoimento[] }) {
  const [tocando, setTocando] = useState<string | null>(null);
  const [atual, setAtual] = useState(0);
  const faixa = useRef<HTMLDivElement>(null);

  const largura = () => {
    const card = faixa.current?.querySelector<HTMLElement>(".dv-card");
    return (card?.offsetWidth ?? 260) + 24;
  };
  const irPara = (i: number) => faixa.current?.scrollTo({ left: i * largura(), behavior: "smooth" });
  const passo = (d: -1 | 1) => faixa.current?.scrollBy({ left: d * largura(), behavior: "smooth" });
  const aoRolar = () => {
    const el = faixa.current;
    if (el) setAtual(Math.min(lista.length - 1, Math.round(el.scrollLeft / largura())));
  };

  return (
    <section id="depoimentos" className="dv-section scroll-mt-24" aria-labelledby="dv-titulo">
      <div className="dv-glow dv-glow-a" aria-hidden="true" />
      <div className="dv-glow dv-glow-b" aria-hidden="true" />
      <div className="container-site">
        <div className="dv-head">
          <span className="dv-pill">
            <Play size={12} fill="currentColor" /> Depoimentos reais
          </span>
          <h2 id="dv-titulo" className="dv-title">
            Quem já é Gigachip
            <br />
            <span className="dv-grad">conta como foi.</span>
          </h2>
          <p className="dv-sub">Clientes de verdade, gravando do próprio celular. Toque no vídeo para assistir.</p>
        </div>

        <div className="dv-wrap">
          {lista.length > 3 && (
            <button type="button" className="dv-nav dv-prev" onClick={() => passo(-1)} aria-label="Vídeos anteriores">
              <ChevronLeft size={22} />
            </button>
          )}
          <div ref={faixa} onScroll={aoRolar} className={`dv-faixa${lista.length <= 3 ? " is-poucos" : ""}`}>
            {lista.map((d, i) => {
              const play = tocando === d.video;
              return (
                <div key={d.video} className={`dv-card${play ? " is-play" : ""}`}>
                  <div className="dv-ring">
                    <div className="dv-video">
                      {play ? (
                        <iframe
                          src={youtubeEmbed(d.video)}
                          title={`Depoimento ${i + 1}`}
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          allowFullScreen
                        />
                      ) : (
                        <button type="button" className="dv-capa" onClick={() => setTocando(d.video)} aria-label={`Assistir o depoimento ${i + 1}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={youtubeThumb(d.video)} alt="" loading="lazy" decoding="async" />
                          <span className="dv-play" aria-hidden="true">
                            <Play size={26} fill="currentColor" />
                          </span>
                          <span className="dv-info">
                            <span className="dv-badge">
                              <BadgeCheck size={14} /> Cliente Gigachip
                            </span>
                            {d.frase && (
                              <span className="dv-frase">
                                <Quote size={14} aria-hidden="true" /> {d.frase}
                              </span>
                            )}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {lista.length > 3 && (
            <button type="button" className="dv-nav dv-next" onClick={() => passo(1)} aria-label="Próximos vídeos">
              <ChevronRight size={22} />
            </button>
          )}
        </div>

        {lista.length > 1 && (
          <div className={`dv-dots${lista.length <= 3 ? " is-poucos" : ""}`} role="tablist" aria-label="Escolher vídeo">
            {lista.map((d, i) => (
              <button
                key={d.video}
                type="button"
                role="tab"
                aria-selected={i === atual}
                aria-label={`Vídeo ${i + 1}`}
                className={i === atual ? "is-on" : ""}
                onClick={() => irPara(i)}
              />
            ))}
          </div>
        )}

        <div className="dv-cta">
          <Link href="/#planos" className="dv-btn">
            Quero ser o próximo <ArrowRight size={18} />
          </Link>
          <p>Sem fidelidade · Sem consulta SPC/Serasa · 100% online</p>
        </div>
      </div>
    </section>
  );
}
