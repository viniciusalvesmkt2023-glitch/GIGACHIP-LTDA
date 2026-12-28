"use client";

/* eslint-disable @next/next/no-img-element -- capas do YouTube */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Play } from "lucide-react";
import { youtubeEmbed, youtubeThumb, type Depoimento } from "@/lib/domain/depoimentos";
import "./depoimentos-palco.css";

const AUTO_MS = 5000;
const PAUSA_MS = 9000;

/**
 * Depoimentos da página inicial (D88): os celulares formam um palco em 3D, o do meio de frente e
 * os outros de lado. Tocar num do lado traz para o meio; tocar no do meio assiste. Mesmas regras
 * do D74: só a capa carrega com a página, o nome do cliente não aparece e a passagem automática
 * para com o mouse em cima, depois de mexer, com vídeo tocando e para quem pede menos movimento.
 */
export function DepoimentosPalco({ lista }: { lista: Depoimento[] }) {
  const n = lista.length;
  const [atual, setAtual] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [visivel, setVisivel] = useState(false);
  const [emCima, setEmCima] = useState(false);
  const [mexeu, setMexeu] = useState(false);
  const palco = useRef<HTMLDivElement>(null);
  const toque = useRef<number | null>(null);
  const arrastou = useRef(false);

  const ir = (i: number, pessoa = true) => {
    setTocando(false);
    setAtual(((i % n) + n) % n);
    if (pessoa) setMexeu(true);
  };

  useEffect(() => {
    const el = palco.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisivel(!!e?.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (n < 2 || !visivel || emCima || tocando) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(
      () => {
        setMexeu(false);
        setAtual((a) => (a + 1) % n);
      },
      mexeu ? PAUSA_MS : AUTO_MS,
    );
    return () => clearTimeout(t);
  }, [n, visivel, emCima, tocando, mexeu, atual]);

  const frase = lista[atual]?.frase;
  return (
    <section className="dp" aria-labelledby="dp-t">
      <div className="dp-luz" aria-hidden="true">
        {lista.map((d, i) => (
          <img key={d.video} src={youtubeThumb(d.video)} alt="" loading="lazy" className={i === atual ? "is-on" : ""} />
        ))}
      </div>
      <div className="container-site dp-grade">
        <div className="dp-texto">
          <h2 id="dp-t" className="section-title">
            Quem já é Gigachip conta como foi.
          </h2>
          <p className="dp-sub">Clientes de verdade, gravando do próprio celular.</p>
          {frase && (
            <blockquote key={atual} className="dp-frase">
              “{frase}”
            </blockquote>
          )}
          <Link href="/#planos" className="dp-cta">
            Quero ser o próximo <ArrowRight size={19} />
          </Link>
        </div>

        <div className="dp-lado">
          <div
            ref={palco}
            className="dp-palco"
            onPointerEnter={(e) => e.pointerType === "mouse" && setEmCima(true)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setEmCima(false)}
            onPointerDown={(e) => {
              toque.current = e.clientX;
              arrastou.current = false;
            }}
            onPointerUp={(e) => {
              if (toque.current === null) return;
              const d = e.clientX - toque.current;
              toque.current = null;
              if (n > 1 && Math.abs(d) > 40) {
                arrastou.current = true;
                ir(atual + (d < 0 ? 1 : -1));
              }
            }}
            onPointerCancel={() => (toque.current = null)}
          >
            {lista.map((d, i) => {
              const meia = Math.floor((n - 1) / 2);
              const pos = ((i - atual + meia + n) % n) - meia;
              const frente = pos === 0;
              return (
                <div
                  key={d.video}
                  className={`dp-fone ${frente ? "is-frente" : ""} ${Math.abs(pos) > 2 ? "is-longe" : ""}`}
                  style={{ ["--o" as string]: pos, ["--a" as string]: Math.abs(pos), zIndex: 10 - Math.abs(pos) }}
                >
                  {frente && tocando ? (
                    <iframe
                      src={youtubeEmbed(d.video)}
                      title={`Depoimento ${i + 1}`}
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  ) : (
                    <button
                      type="button"
                      tabIndex={Math.abs(pos) > 2 ? -1 : 0}
                      onClick={() => {
                        if (arrastou.current) return void (arrastou.current = false);
                        if (frente) setTocando(true);
                        else ir(i);
                      }}
                      aria-label={frente ? `Assistir o depoimento ${i + 1}` : `Ver o depoimento ${i + 1}`}
                    >
                      <img src={youtubeThumb(d.video)} alt="" loading="lazy" decoding="async" draggable={false} />
                      <span className="dp-play" aria-hidden="true">
                        <Play size={30} fill="currentColor" />
                      </span>
                      <span className="dp-selo">
                        <BadgeCheck size={16} /> Cliente Gigachip
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {n > 1 && (
            <div className="dp-controles">
              <button type="button" onClick={() => ir(atual - 1)} aria-label="Depoimento anterior">
                <ChevronLeft size={22} />
              </button>
              <div>
                {lista.map((d, i) => (
                  <button
                    key={d.video}
                    type="button"
                    aria-label={`Depoimento ${i + 1}`}
                    aria-current={i === atual}
                    onClick={() => ir(i)}
                  >
                    <i />
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => ir(atual + 1)} aria-label="Próximo depoimento">
                <ChevronRight size={22} />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
