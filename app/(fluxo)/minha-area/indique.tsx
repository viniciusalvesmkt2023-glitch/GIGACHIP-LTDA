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

const RESGATE: Record<string, string> = { pedido: "pedido", aplicado: "aplicado", pago: "Pix enviado", cancelado: "cancelado" };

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

  return (
    <section className="cl-indique" id="indique">
      <p className="cl-indique-title">
        <Gift size={18} /> Indique e ganhe R$ 50
      </p>
      <p className="cl-indique-text">
        A cada amigo que <b>ativar a linha</b> pelo seu link, você ganha <b>R$ 50</b> — liberados 7 dias depois da ativação. Use
        como <b>desconto na mensalidade</b> ou receba por <b>Pix</b>.{" "}
        <Link href="/indique" className="cl-indique-mais">
          Como funciona
        </Link>
      </p>

      <div className="cl-indique-saldo">
        <span>
          <Wallet size={16} /> Seu saldo
        </span>
        <strong>{saldo}</strong>
        {aguardando && <small>+ {aguardando} a liberar</small>}
      </div>

      {s.message && <p className={`cl-indique-msg ${s.ok ? "is-ok" : "is-err"}`}>{s.message}</p>}

      {saldoCents > 0 && !s.ok && (
        <div className="cl-indique-resgate">
          {modo === "" ? (
            <>
              <form action={acao}>
                <input type="hidden" name="tipo" value="desconto" />
                <button type="submit" className="cl-indique-btn" disabled={pending}>
                  {pending ? <LoaderCircle size={16} className="animate-spin" /> : <BadgePercent size={16} />} Usar {saldo} de desconto na
                  mensalidade
                </button>
              </form>
              <button type="button" className="cl-indique-btn is-alt" onClick={() => setModo("pix")} disabled={pending}>
                <Wallet size={16} /> Receber {saldo} por Pix
              </button>
            </>
          ) : (
            <form action={acao} className="cl-indique-pix">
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
              <div className="cl-indique-pix-acts">
                <button type="submit" className="cl-indique-btn" disabled={pending}>
                  {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />} Pedir Pix de {saldo}
                </button>
                <button type="button" className="cl-indique-voltar" onClick={() => setModo("")} disabled={pending}>
                  Voltar
                </button>
              </div>
            </form>
          )}
        </div>
      )}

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
        <>
          <p className="cl-indique-sub">Suas indicações</p>
          <ul className="cl-indique-amigos">
            {amigos.map((a, i) => (
              <li key={i}>
                {a.nome}{" "}
                <span className={a.situacao === "liberado" ? "ok" : a.situacao === "cancelado" ? "off" : ""}>
                  {SITUACAO[a.situacao]}
                  {a.liberaEm ? ` em ${a.liberaEm}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {resgates.length > 0 && (
        <>
          <p className="cl-indique-sub">O que você já usou</p>
          <ul className="cl-indique-amigos">
            {resgates.map((r, i) => (
              <li key={i}>
                {r.kind === "pix" ? `Pix ${r.chave ?? ""}` : "Desconto na mensalidade"} · {r.quando}
                <span className={r.status === "aplicado" || r.status === "pago" ? "ok" : r.status === "cancelado" ? "off" : ""}>
                  {r.valor} · {RESGATE[r.status] ?? r.status}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
