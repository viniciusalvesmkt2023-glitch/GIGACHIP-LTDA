"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Play, Quote } from "lucide-react";
import { youtubeEmbed, youtubeThumb, type Depoimento } from "@/lib/domain/depoimentos";
import "./depoimentos.css";

/**
 * Depoimentos em vídeo (D74). Computador: textos e botão de contratar à esquerda, vídeos à
 * direita. Celular: um embaixo do outro. Quando os vídeos não cabem, aparecem setas e pontinhos
 * para passar para o lado. Só a capa carrega com a página; o YouTube entra quando o visitante
 * toca. O nome do cliente não aparece no site — só a frase, se o dono escreveu uma.
 */
export function DepoimentosVideo({ lista }: { lista: Depoimento[] }) {
  const [tocando, setTocando] = useState<string | null>(null);
  const [atual, setAtual] = useState(0);
  const [rola, setRola] = useState({ pode: false, inicio: true, fim: false });
  const faixa = useRef<HTMLDivElement>(null);

  const largura = () => {
    const card = faixa.current?.querySelector<HTMLElement>(".dv-card");
    return (card?.offsetWidth ?? 220) + 18;
  };
  const medir = () => {
    const el = faixa.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setRola({ pode: max > 4, inicio: el.scrollLeft <= 4, fim: el.scrollLeft >= max - 4 });
    setAtual(Math.min(lista.length - 1, Math.round(el.scrollLeft / largura())));
  };
  useEffect(() => {
    medir();
    const el = faixa.current;
    if (!el) return;
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista.length]);

  const irPara = (i: number) => faixa.current?.scrollTo({ left: i * largura(), behavior: "smooth" });
  const passo = (d: -1 | 1) => faixa.current?.scrollBy({ left: d * largura(), behavior: "smooth" });

  return (
    <section id="depoimentos" className="dv-section scroll-mt-24" aria-labelledby="dv-titulo">
      <div className="dv-glow dv-glow-a" aria-hidden="true" />
      <div className="dv-glow dv-glow-b" aria-hidden="true" />
      <div className="container-site dv-grid">
        <div className="dv-texto">
          <span className="dv-pill">
            <Play size={12} fill="currentColor" /> Depoimentos reais
          </span>
          <h2 id="dv-titulo" className="dv-title">
            Quem já é Gigachip <span className="dv-grad">conta como foi.</span>
          </h2>
          <p className="dv-sub">
            Clientes de verdade, gravando do próprio celular. Linha na rede Vivo, sem fidelidade e com ativação 100% online.
          </p>
          <div className="dv-cta">
            <Link href="/#planos" className="dv-btn">
              Quero contratar <ArrowRight size={18} />
            </Link>
            <p>Sem fidelidade · Sem consulta SPC/Serasa</p>
          </div>
        </div>

        <div className="dv-videos">
          <div
            ref={faixa}
            onScroll={medir}
            className={`dv-faixa${rola.pode ? " is-rola" : ""}${rola.fim ? " is-fim" : ""}${rola.inicio ? " is-inicio" : ""}`}
          >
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
                            <Play size={22} fill="currentColor" />
                          </span>
                          <span className="dv-info">
                            <span className="dv-badge">
                              <BadgeCheck size={13} /> Cliente Gigachip
                            </span>
                            {d.frase && (
                              <span className="dv-frase">
                                <Quote size={13} aria-hidden="true" /> {d.frase}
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

          {rola.pode && (
            <div className="dv-controles">
              <button type="button" className="dv-nav" onClick={() => passo(-1)} disabled={rola.inicio} aria-label="Vídeos anteriores">
                <ChevronLeft size={20} />
              </button>
              <div className="dv-dots" role="tablist" aria-label="Escolher vídeo">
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
              <button type="button" className="dv-nav" onClick={() => passo(1)} disabled={rola.fim} aria-label="Próximos vídeos">
                <ChevronRight size={20} />
              </button>
            </div>
          )}
        </div>

        <div className="dv-cta dv-cta-baixo">
          <Link href="/#planos" className="dv-btn">
            Quero contratar <ArrowRight size={18} />
          </Link>
          <p>Sem fidelidade · Sem consulta SPC/Serasa</p>
        </div>
      </div>
    </section>
  );
}
