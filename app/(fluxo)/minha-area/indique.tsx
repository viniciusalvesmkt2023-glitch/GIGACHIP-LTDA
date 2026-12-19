"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { BadgePercent, Check, Copy, Gift, LoaderCircle, Share2, Wallet } from "lucide-react";
import { PIX_KEY_LABEL, PIX_KEY_TYPES } from "@/lib/domain/indicacao";
import { resgatarIndicacaoAction, type ResgateState } from "./actions";

type Amigo = { nome: string; situacao: "andamento" | "aguardando" | "liberado" | "cancelado"; liberaEm: string | null };
type Resgate = { kind: "desconto" | "pix"; valor: string; status: string; quando: string; chave: string | null };

const SITUACAO: Record<Amigo["situacao"], string> = {
  andamento: "Comprou · esperando ativar",
  aguardando: "Ativou · R$ 50 a liberar",
  liberado: "R$ 50 liberados",
  cancelado: "Cancelou · não vale",
};

const RESGATE: Record<string, string> = { pedido: "a caminho", aplicado: "aplicado", pago: "Pix enviado", cancelado: "cancelado" };

/**
 * Card "Indique e ganhe R$ 50" da Área do Cliente (D72): link pessoal, amigos que compraram, saldo
 * e a escolha de como receber — desconto na mensalidade ou Pix.
 */
export function Indique({
  link, shareUrl, saldo, saldoCents, aguardando, amigos, resgates,
}: {
  link: string;
  shareUrl: string;
  saldo: string;
  saldoCents: number;
  aguardando: string | null;
  amigos: Amigo[];
  resgates: Resgate[];
}) {
  const [copied, setCopied] = useState(false);
  const [modo, setModo] = useState<"" | "pix">("");
  const [s, acao, pending] = useActionState<ResgateState, FormData>(resgatarIndicacaoAction, {});

  const ativaram = amigos.filter((a) => a.situacao === "aguardando" || a.situacao === "liberado").length;

  return (
    <section className="ca-ind" id="indique" aria-labelledby="ca-ind-titulo">
      <div className="ca-ind-topo">
        <div className="ca-ind-texto">
          <span className="ca-ind-pill">
            <Gift size={14} /> Indique e ganhe
          </span>
          <h2 id="ca-ind-titulo" className="ca-ind-title">
            Ganhe <span>R$ 50</span> por amigo
          </h2>
          <p className="ca-ind-sub">
            Cada amigo que ativar a linha pelo seu link vale R$ 50 para você, liberados 7 dias depois da ativação.{" "}
            <Link href="/indique">Como funciona</Link>
          </p>

          <p className="ca-ind-rot">Seu link de indicação</p>
          <div className="ca-ind-link">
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
          <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="ca-ind-whats">
            <Share2 size={18} /> Mandar meu link no WhatsApp
          </a>
          <ul className="ca-ind-nums">
            <li>
              <b>{amigos.length}</b> {amigos.length === 1 ? "amigo indicado" : "amigos indicados"}
            </li>
            <li>
              <b>{ativaram}</b> {ativaram === 1 ? "ativou" : "ativaram"}
            </li>
          </ul>
        </div>

        <div className="ca-ind-saldo">
          <p className="ca-ind-saldo-rot">
            <Wallet size={16} /> Seu saldo
          </p>
          <strong className="ca-ind-saldo-val">{saldo}</strong>
          {aguardando ? <p className="ca-ind-saldo-mais">+ {aguardando} a liberar</p> : null}

          {s.message && <p className={`ca-ind-msg ${s.ok ? "is-ok" : "is-err"}`}>{s.message}</p>}

          {saldoCents > 0 && !s.ok ? (
            modo === "" ? (
              <div className="ca-ind-acoes">
                <form action={acao}>
                  <input type="hidden" name="tipo" value="desconto" />
                  <button type="submit" className="ca-ind-btn" disabled={pending}>
                    {pending ? <LoaderCircle size={16} className="animate-spin" /> : <BadgePercent size={16} />} Usar de desconto na
                    mensalidade
                  </button>
                </form>
                <button type="button" className="ca-ind-btn is-alt" onClick={() => setModo("pix")} disabled={pending}>
                  <Wallet size={16} /> Receber por Pix
                </button>
              </div>
            ) : (
              <form action={acao} className="ca-ind-pix">
                <input type="hidden" name="tipo" value="pix" />
                <label>
                  Tipo da chave
                  <select name="chaveTipo" defaultValue="cpf">
                    {PIX_KEY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {PIX_KEY_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Sua chave Pix
                  <input name="chave" required autoComplete="off" maxLength={120} placeholder="Digite a chave" />
                </label>
                <p>A chave precisa estar no seu nome. O Pix cai em até 2 dias úteis.</p>
                <button type="submit" className="ca-ind-btn" disabled={pending}>
                  {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />} Pedir Pix de {saldo}
                </button>
                <button type="button" className="ca-ind-voltar" onClick={() => setModo("")} disabled={pending}>
                  Voltar
                </button>
              </form>
            )
          ) : saldoCents <= 0 && !s.ok ? (
            <p className="ca-ind-vazio">Mande seu link para um amigo e comece a juntar saldo.</p>
          ) : null}
        </div>
      </div>

      {(amigos.length > 0 || resgates.length > 0) && (
        <div className="ca-ind-listas">
          {amigos.length > 0 && (
            <div>
              <p className="ca-ind-lista-tit">Suas indicações</p>
              <ul className="ca-ind-lista">
                {amigos.map((a, i) => (
                  <li key={i}>
                    <span className="ca-ind-av">{a.nome.slice(0, 1).toUpperCase()}</span>
                    <span className="ca-ind-nome">{a.nome}</span>
                    <span className={`ca-ind-st ${a.situacao === "liberado" ? "ok" : a.situacao === "cancelado" ? "off" : "esp"}`}>
                      {SITUACAO[a.situacao]}
                      {a.liberaEm ? ` em ${a.liberaEm}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {resgates.length > 0 && (
            <div>
              <p className="ca-ind-lista-tit">O que você já usou</p>
              <ul className="ca-ind-lista">
                {resgates.map((r, i) => (
                  <li key={i}>
                    <span className="ca-ind-av is-res">{r.kind === "pix" ? <Wallet size={14} /> : <BadgePercent size={14} />}</span>
                    <span className="ca-ind-nome">
                      {r.kind === "pix" ? `Pix ${r.chave ?? ""}` : "Desconto na mensalidade"}
                      <small>{r.quando}</small>
                    </span>
                    <span className={`ca-ind-st ${r.status === "aplicado" || r.status === "pago" ? "ok" : r.status === "cancelado" ? "off" : "esp"}`}>
                      {r.valor} · {RESGATE[r.status] ?? r.status}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
