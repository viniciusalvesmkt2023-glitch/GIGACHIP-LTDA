"use client";

import Link from "@/app/painel/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ban, CircleDollarSign, ExternalLink, FileSignature, LoaderCircle, MoreVertical, RotateCcw, Undo2, X, Zap } from "lucide-react";
import { closeOrderAction, reopenOrderAction, resolvePendenciaAction, type MenuState } from "./actions";

/**
 * Menu "⋮" do pedido (D59): abrir, avançar etapa (conforme a situação), marcar como cancelado ou
 * reembolsado (com motivo e confirmação). Usado na lista e no detalhe.
 */
export type OrderMenuProps = {
  orderId: string;
  code: string;
  status: string;
  contractSigned: boolean;
  canClose: boolean;
  canCancel: boolean;
  canRefund: boolean;
  canAdvance: boolean;
  onDetail?: boolean;
  /** Pedido cancelado por engano que ainda pode voltar (D67). Só no detalhe, para dono/administrador. */
  reopen?: ReopenProps | null;
};

export type ReopenProps = {
  voltaPara: string;
  cobranca: null | { billingType: "pix" | "card"; valorCents: number; proximoVencimento: string };
  cartao: boolean;
};

type Dialogo = null | "cancelado" | "cancelado_reembolso" | "pendencia" | "reabrir";

export function OrderMenu(p: OrderMenuProps) {
  const [open, setOpen] = useState(false);
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const fora = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const href = `/painel/pedidos/${p.orderId}`;
  const avancar =
    !p.canAdvance
      ? null
      : ["pronto_para_ativacao", "em_ativacao"].includes(p.status)
        ? { label: "Ativar linha", Icon: Zap, href: `${href}#ativar` }
        : p.status === "em_andamento" && !p.contractSigned
          ? { label: "Assinou fora? Avançar etapa", Icon: FileSignature, href: `${href}#contrato` }
          : p.status === "pendencia"
            ? { label: "Resolver pendência", Icon: Undo2, action: "pendencia" as const }
            : null;
  const temFechar = p.canClose && (p.canCancel || p.canRefund);

  return (
    <div className={`om ${p.onDetail ? "om-detail" : ""}`} ref={box}>
      <button
        type="button"
        className="om-btn"
        aria-label={`Opções do pedido ${p.code}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <MoreVertical size={18} />
      </button>
      {open && (
        <div className="om-pop" role="menu">
          {!p.onDetail && (
            <Link href={href} role="menuitem" onClick={() => setOpen(false)}>
              <ExternalLink size={15} /> Abrir pedido
            </Link>
          )}
          {avancar &&
            ("href" in avancar && avancar.href ? (
              <Link href={avancar.href} role="menuitem" onClick={() => setOpen(false)}>
                <avancar.Icon size={15} /> {avancar.label}
              </Link>
            ) : (
              <button type="button" role="menuitem" onClick={() => (setOpen(false), setDialogo("pendencia"))}>
                <avancar.Icon size={15} /> {avancar.label}
              </button>
            ))}
          {p.reopen && (
            <button type="button" role="menuitem" onClick={() => (setOpen(false), setDialogo("reabrir"))}>
              <RotateCcw size={15} /> Desfazer cancelamento
            </button>
          )}
          {temFechar && <hr />}
          {p.canClose && p.canCancel && (
            <button type="button" role="menuitem" className="is-danger" onClick={() => (setOpen(false), setDialogo("cancelado"))}>
              <Ban size={15} /> Marcar como cancelado
            </button>
          )}
          {p.canClose && p.canRefund && (
            <button type="button" role="menuitem" className="is-danger" onClick={() => (setOpen(false), setDialogo("cancelado_reembolso"))}>
              <CircleDollarSign size={15} /> Marcar como reembolsado
            </button>
          )}
          {!avancar && !temFechar && !p.reopen && p.onDetail && <span className="om-none">Nenhuma ação para este pedido.</span>}
        </div>
      )}
      {/* A janela vai para o <body>: o menu da lista fica num lugar "transformado" que prenderia ela */}
      {dialogo === "reabrir" && p.reopen
        ? createPortal(<Reabrir reopen={p.reopen} orderId={p.orderId} code={p.code} onClose={() => setDialogo(null)} />, document.body)
        : dialogo && dialogo !== "reabrir"
          ? createPortal(<Confirmar tipo={dialogo} orderId={p.orderId} code={p.code} onClose={() => setDialogo(null)} />, document.body)
          : null}
    </div>
  );
}

const TEXTO = {
  cancelado: {
    titulo: "Marcar como cancelado",
    corpo: "Use quando o cliente cancelou o plano. A cobrança mensal é cancelada no Asaas ou no Mercado Pago (não cobra mais), a linha vai para \"Cancelar na Vivo\" na tela Linhas e a Watch TV é cancelada.",
    botao: "Sim, cancelar o pedido",
  },
  cancelado_reembolso: {
    titulo: "Marcar como reembolsado",
    corpo: "Use quando o cliente pediu reembolso. Faz o mesmo que o cancelamento (para de cobrar, linha para cancelar na Vivo). A devolução do dinheiro você faz no Asaas (Pix) ou no Mercado Pago (cartão).",
    botao: "Sim, marcar como reembolsado",
  },
  pendencia: {
    titulo: "Resolver pendência",
    corpo: "O pedido volta para \"em andamento\" e o sistema confere as etapas de novo (se estiver tudo certo, vai para \"Pronto para ativar\").",
    botao: "Resolver pendência",
  },
} as const;

function Confirmar({ tipo, orderId, code, onClose }: { tipo: Exclude<Dialogo, null | "reabrir">; orderId: string; code: string; onClose: () => void }) {
  const action = tipo === "pendencia" ? resolvePendenciaAction : closeOrderAction;
  const [s, a, pending] = useActionState<MenuState, FormData>(action, {});
  const router = useRouter();
  const t = TEXTO[tipo];
  const fechar = () => {
    onClose();
    if (s.ok) router.refresh();
  };
  return (
    <div className="om-modal" role="dialog" aria-modal="true" aria-label={t.titulo} onClick={(e) => e.target === e.currentTarget && !pending && fechar()}>
      <form action={a} className="om-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="om-x" aria-label="Fechar" onClick={fechar}>
          <X size={16} />
        </button>
        <h3>
          {t.titulo} · Pedido {code}
        </h3>
        {s.ok ? (
          <>
            <p className="om-ok">✓ {s.message}</p>
            <button type="button" className="om-primary" onClick={fechar}>
              Fechar
            </button>
          </>
        ) : (
          <>
            <p>{t.corpo}</p>
            <input type="hidden" name="orderId" value={orderId} />
            {tipo !== "pendencia" && <input type="hidden" name="to" value={tipo} />}
            {tipo !== "pendencia" && (
              <label>
                Motivo (fica no histórico)
                <textarea name="motivo" required minLength={3} rows={3} placeholder="Ex.: cliente pediu para cancelar pelo WhatsApp em 08/12" autoFocus />
              </label>
            )}
            {s.message && <p className="om-err">{s.message}</p>}
            <div className="om-actions">
              <button type="button" onClick={onClose} disabled={pending}>
                Voltar
              </button>
              <button type="submit" className={tipo === "pendencia" ? "om-primary" : "om-danger"} disabled={pending}>
                {pending ? <LoaderCircle size={16} className="animate-spin" /> : null} {t.botao}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** "Desfazer cancelamento" (D67): volta o pedido e, se quiser, refaz a cobrança mensal no Asaas. */
function Reabrir({ reopen, orderId, code, onClose }: { reopen: ReopenProps; orderId: string; code: string; onClose: () => void }) {
  const [s, a, pending] = useActionState<MenuState, FormData>(reopenOrderAction, {});
  const router = useRouter();
  const fechar = () => {
    onClose();
    if (s.ok) router.refresh();
  };
  const c = reopen.cobranca;
  return (
    <div className="om-modal" role="dialog" aria-modal="true" aria-label="Desfazer cancelamento" onClick={(e) => e.target === e.currentTarget && !pending && fechar()}>
      <form action={a} className="om-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="om-x" aria-label="Fechar" onClick={fechar}>
          <X size={16} />
        </button>
        <h3>Desfazer cancelamento · Pedido {code}</h3>
        {s.ok ? (
          <>
            <p className="om-ok">✓ {s.message}</p>
            <button type="button" className="om-primary" onClick={fechar}>
              Fechar
            </button>
          </>
        ) : (
          <>
            <p>
              Use quando o pedido foi cancelado por engano (ex.: “Liberar para venda” no número errado). Ele volta para{" "}
              <b>{reopen.voltaPara === "pronto_para_ativacao" ? "Pronto para ativar" : reopen.voltaPara === "em_andamento" ? "em andamento" : "pendência"}</b>
              {reopen.voltaPara === "pronto_para_ativacao" ? " e aí você usa “Ativar linha” com o número certo." : "."}
            </p>
            <input type="hidden" name="orderId" value={orderId} />
            {c && (
              <label className="lm-check om-refazer">
                <input type="checkbox" name="refazerCobranca" value="sim" defaultChecked />
                <span>
                  Refazer a cobrança mensal no Asaas: {reais(c.valorCents)}/mês no {c.billingType === "pix" ? "Pix" : "cartão"}, próximo vencimento{" "}
                  {dataBr(c.proximoVencimento)}.
                  {c.billingType === "card" && <small> No cartão, o cliente recebe o link da fatura e cadastra o cartão de novo.</small>}
                </span>
              </label>
            )}
            {reopen.cartao && (
              <p>
                A cobrança era no cartão e <b>não volta sozinha</b>: depois de reabrir, peça para o cliente cadastrar o cartão de novo na
                Área do Cliente.
              </p>
            )}
            <label>
              Motivo (fica no histórico)
              <textarea name="motivo" required minLength={3} rows={2} placeholder="Ex.: liberei o número errado sem querer" autoFocus />
            </label>
            {s.message && <p className="om-err">{s.message}</p>}
            <div className="om-actions">
              <button type="button" onClick={onClose} disabled={pending}>
                Voltar
              </button>
              <button type="submit" className="om-primary" disabled={pending}>
                {pending ? <LoaderCircle size={16} className="animate-spin" /> : <RotateCcw size={16} />} Desfazer cancelamento
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
