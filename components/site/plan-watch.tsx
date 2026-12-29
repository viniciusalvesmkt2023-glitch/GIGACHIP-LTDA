"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import { useState } from "react";
import { Check } from "lucide-react";
import { precoCartaoCents } from "@/lib/domain/preco-cartao";
import { WATCH_TV } from "@/lib/domain/watch-tv";
import { Botao } from "./botao";
import { WatchCanaisInfo } from "./watch-canais";

const reais = (cents: number) => {
  const r = Math.floor(cents / 100).toLocaleString("pt-BR");
  return `R$ ${r},${String(cents % 100).padStart(2, "0")}`;
};

/**
 * Parte de baixo do cartão de plano: caixinha "Adicionar Watch TV" (D44, sempre começa DESMARCADA)
 * + mensalidade + botão. Marcando, o preço soma na hora e o formulário já abre com a TV marcada.
 */
export function PlanWatchFoot({ slug, priceCents, porGb, acrescimoCartao }: { slug: string; priceCents: number; porGb: string; acrescimoCartao: number | null }) {
  const [tv, setTv] = useState(false);
  const total = priceCents + (tv ? WATCH_TV.precoCents : 0);
  // Os dois preços lado a lado, antes de comprar (D94)
  const noCartao = acrescimoCartao === null ? null : precoCartaoCents(priceCents, acrescimoCartao) + (tv ? precoCartaoCents(WATCH_TV.precoCents, acrescimoCartao) : 0);
  return (
    <>
      <label className={`gc-watch ${tv ? "is-on" : ""}`}>
        <input type="checkbox" checked={tv} onChange={(e) => setTv(e.target.checked)} />
        <span className="gc-watch-box" aria-hidden="true">
          <Check size={14} strokeWidth={4} />
        </span>
        <img src="/watch-tv.png" alt="" width={30} height={30} />
        <span className="gc-watch-text">
          Adicionar <b>{WATCH_TV.nome}</b> <b className="gc-watch-price">+ {reais(WATCH_TV.precoCents)}/mês</b>
          <small>Canais ao vivo, filmes e séries em até {WATCH_TV.telas} TVs · IPTV legalizado</small>
          <WatchCanaisInfo />
        </span>
      </label>

      <div className="gc-plan-foot">
        <p className="gc-plan-label">{noCartao === null ? "Mensalidade" : "Mensalidade no Pix"}</p>
        <div className="gc-plan-price">
          {reais(total)}
          <span>/mês</span>
        </div>
        {noCartao !== null && (
          <p className="gc-plan-cartao">
            ou <b>{reais(noCartao)}</b>/mês no cartão de crédito
          </p>
        )}
        {tv ? (
          <p className="gc-watch-conta">
            Combo com <b>{WATCH_TV.nome}</b> incluída
          </p>
        ) : (
          <p className="gc-plan-pergb">
            Sai a <b>R$ {porGb}</b> por GB
          </p>
        )}
        <Botao href={`/contratar/${slug}${tv ? "?tv=1" : ""}`} className="gc-plan-bt">
          {tv ? "Quero este combo" : "Quero este plano"}
        </Botao>
      </div>
    </>
  );
}
