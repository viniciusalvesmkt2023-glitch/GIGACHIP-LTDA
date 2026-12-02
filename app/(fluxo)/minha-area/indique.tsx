"use client";

import { useState } from "react";
import { Check, Copy, Gift, Share2 } from "lucide-react";

/** Card "Indique e ganhe" da Área do Cliente (D54): link pessoal, copiar e mandar no WhatsApp. */
export function Indique({
  link, shareUrl, ativadas, economizado, amigos,
}: {
  link: string;
  shareUrl: string;
  ativadas: number;
  economizado: string | null;
  amigos: { nome: string; ativada: boolean }[];
}) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="cl-indique">
      <p className="cl-indique-title">
        <Gift size={18} /> Indique e ganhe 20%
      </p>
      <p className="cl-indique-text">
        A cada amigo que <b>ativar a linha</b> pelo seu link, você ganha <b>20% de desconto</b> na sua mensalidade.
      </p>
      <div className="cl-indique-link">
        <span>{link.replace(/^https?:\/\//, "")}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard?.writeText(link).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            });
          }}
          aria-label="Copiar meu link"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copiado!" : "Copiar"}
        </button>
      </div>
      <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="cl-indique-share">
        <Share2 size={17} /> Mandar no WhatsApp
      </a>
      {amigos.length > 0 && (
        <ul className="cl-indique-amigos">
          {amigos.map((a, i) => (
            <li key={i}>
              {a.nome} <span className={a.ativada ? "ok" : ""}>{a.ativada ? "Linha ativa · você ganhou 20%" : "Em andamento"}</span>
            </li>
          ))}
        </ul>
      )}
      {ativadas > 0 && (
        <p className="cl-indique-total">
          {ativadas === 1 ? "1 indicação ativada" : `${ativadas} indicações ativadas`}
          {economizado ? ` · ${economizado} de desconto até agora` : ""}
        </p>
      )}
    </section>
  );
}
