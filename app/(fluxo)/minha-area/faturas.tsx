"use client";

/* eslint-disable @next/next/no-img-element -- QR Code em base64 gerado pelo Asaas */
import { useState, useTransition } from "react";
import { Check, Copy, ExternalLink, LoaderCircle, QrCode, ScanLine } from "lucide-react";
import { formatBRL } from "@/lib/domain/money";
import type { Fatura } from "@/lib/server/customer-area";
import { pixDaFaturaAction, type PixState } from "./actions";

const data = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

function situacao(f: Fatura, hoje: string): { label: string; tone: string; aberta: boolean } {
  if (f.status === "confirmed" || f.status === "received") return { label: "Paga", tone: "green", aberta: false };
  if (f.status === "refunded") return { label: "Estornada", tone: "gray", aberta: false };
  if (f.status === "chargeback") return { label: "Contestada", tone: "gray", aberta: false };
  if (f.status === "overdue" || f.dueDate < hoje) return { label: "Vencida", tone: "red", aberta: true };
  return { label: "Em aberto", tone: "amber", aberta: true };
}

function Pagar({ f, cartao }: { f: Fatura; cartao: boolean }) {
  const [pix, setPix] = useState<PixState | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [pending, start] = useTransition();

  if (cartao) {
    return f.invoiceUrl ? (
      <a href={f.invoiceUrl} target="_blank" rel="noopener noreferrer" className="ck-btn cl-pay-btn">
        Pagar com cartão <ExternalLink size={16} />
      </a>
    ) : (
      <p className="ck-sub">{f.status === "overdue" ? "O cartão não foi aprovado. Troque o cartão aqui embaixo ou fale com a gente para pagar por Pix." : "A cobrança sai sozinha no seu cartão."}</p>
    );
  }
  if (!pix?.ok) {
    return (
      <div className="cl-pay">
        <button type="button" className="ck-btn cl-pay-btn" disabled={pending} onClick={() => start(async () => setPix(await pixDaFaturaAction(f.id)))}>
          {pending ? <><LoaderCircle size={16} className="animate-spin" /> Gerando PIX...</> : <><QrCode size={16} /> Pagar com PIX</>}
        </button>
        {pix?.message && <p className="ck-error">{pix.message}</p>}
        {(pix?.invoiceUrl ?? f.invoiceUrl) && pix && (
          <a href={pix.invoiceUrl ?? f.invoiceUrl ?? "#"} target="_blank" rel="noopener noreferrer" className="ac-link">
            Outras formas de pagar
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="cl-pix">
      <div className="cl-pix-qr">
        <img src={`data:image/png;base64,${pix.image}`} alt="QR Code do PIX" width={170} height={170} />
        <span>
          <ScanLine size={13} /> Escaneie no app do banco
        </span>
      </div>
      <div className="cl-pix-side">
        <span className="pg-copy-label">Pix copia e cola</span>
        <code>{pix.payload}</code>
        <button
          type="button"
          className={`ck-btn pg-copy-btn ${copiado ? "is-copied" : ""}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(pix.payload ?? "");
            } catch {
              /* o código continua visível */
            }
            setCopiado(true);
            window.setTimeout(() => setCopiado(false), 2500);
          }}
        >
          {copiado ? <Check size={16} /> : <Copy size={16} />} {copiado ? "Código copiado!" : "Copiar código PIX"}
        </button>
        <p className="cl-pix-note">Depois de pagar, a fatura aparece como paga em alguns minutos.</p>
        {pix.invoiceUrl && (
          <a href={pix.invoiceUrl} target="_blank" rel="noopener noreferrer" className="ac-link">
            Outras formas de pagar (boleto)
          </a>
        )}
      </div>
    </div>
  );
}

export function Faturas({ faturas, hoje, cartao, proximo }: { faturas: Fatura[]; hoje: string; cartao: boolean; proximo: string | null }) {
  const lista = faturas.map((f) => ({ f, s: situacao(f, hoje) }));
  const abertas = lista.filter((x) => x.s.aberta);
  const fechadas = lista.filter((x) => !x.s.aberta);
  return (
    <>
      {!faturas.length ? null : abertas.length === 0 ? (
        <div className="cl-emdia">
          <span className="cl-emdia-ic">
            <Check size={22} strokeWidth={3} />
          </span>
          <span>
            <b>Tudo em dia!</b>
            <small>{proximo ? `A próxima fatura vence em ${proximo}.` : "Nenhuma fatura em aberto."}</small>
          </span>
        </div>
      ) : (
        abertas.map(({ f, s }) => (
          <div key={f.id} className={`cl-fdestaque is-${s.tone}`}>
            <div className="cl-fdestaque-top">
              <span className={`cl-tag is-${s.tone}`}>{s.label}</span>
              <small>{f.first ? "1ª mensalidade" : "Mensalidade"}</small>
            </div>
            <strong className="cl-fdestaque-valor">{formatBRL(f.amountCents)}</strong>
            <p className="cl-fdestaque-venc">
              {s.label === "Vencida" ? "Venceu em" : "Vence em"} <b>{data(f.dueDate)}</b>
            </p>
            <Pagar f={f} cartao={cartao} />
          </div>
        ))
      )}

      {fechadas.length > 0 && (
        <>
          <p className="cl-hist-title">Histórico</p>
          <ul className="cl-hist">
            {fechadas.map(({ f, s }) => (
              <li key={f.id}>
                <span>
                  <b>{formatBRL(f.amountCents)}</b>
                  <small>
                    {f.first ? "1ª mensalidade" : "Mensalidade"} · {data(f.dueDate)}
                  </small>
                </span>
                <span className={`cl-tag is-${s.tone}`}>{s.label}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!faturas.length && <p className="ck-sub">Nenhuma fatura ainda.</p>}
    </>
  );
}
