"use client";

/* eslint-disable @next/next/no-img-element -- logo pequena e estática */
import type { MouseEvent } from "react";
import { Mail, MessageCircle } from "lucide-react";
import { FAQ } from "@/lib/faq";
import { CONTACT_EMAIL } from "@/lib/site";
import "./faq.css";

/**
 * Dúvidas em forma de conversa (D88): a pessoa toca na pergunta e a resposta chega como mensagem.
 * No computador a resposta aparece no painel ao lado; no celular, embaixo da pergunta.
 * É só <details>: funciona sem JavaScript, uma por vez.
 */
export function FaqConversa({ whatsapp }: { whatsapp: string | null }) {
  const tocar = (e: MouseEvent<HTMLElement>) => {
    const item = e.currentTarget.parentElement as HTMLDetailsElement;
    // no computador o painel nunca fica vazio: tocar na pergunta aberta não fecha
    if (item.open && window.matchMedia("(min-width: 1000px)").matches) e.preventDefault();
  };
  return (
    <div className="fq">
      <div className="fq-lista">
        {FAQ.slice(0, 7).map((p, i) => (
          <details key={p.q} name="faq" open={i === 0}>
            <summary onClick={tocar}>
              {p.q}
              <i aria-hidden="true" />
            </summary>
            <div className="fq-conversa">
              <p className="fq-ela" aria-hidden="true">
                {p.q}
              </p>
              <span className="fq-digitando" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <p className="fq-nos">{p.a}</p>
            </div>
          </details>
        ))}
      </div>
      <div className="fq-painel">
        <div className="fq-topo">
          <span>
            <img src="/logo-g.png" alt="" width={30} height={23} />
          </span>
          <p>
            <strong>Gigachip</strong>
            Dúvidas de quem vai contratar
          </p>
        </div>
        <div className="fq-pe">
          <p>
            <strong>Sua dúvida é outra?</strong>
            Fale com uma pessoa da equipe.
          </p>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={20} /> Chamar no WhatsApp
            </a>
          )}
          <a href={`mailto:${CONTACT_EMAIL}`} className="is-email" aria-label={`Mandar e-mail para ${CONTACT_EMAIL}`}>
            <Mail size={20} />
          </a>
        </div>
      </div>
    </div>
  );
}
