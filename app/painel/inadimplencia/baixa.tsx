"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createPortal } from "react-dom";
import { Archive, LoaderCircle, Undo2, X } from "lucide-react";
import { DISMISS_REASONS } from "@/lib/domain/inadimplencia";
import { dismissOverdueAction, undoDismissalAction, type BaixaState } from "./actions";

/** Botão "Dar baixa" (D62): tira o cliente da Inadimplência, com motivo. */
export function DarBaixa({ customerId, name, total, hasLines, canRelease }: {
  customerId: string; name: string; total: string; hasLines: boolean; canRelease: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="in-baixa-btn" onClick={() => setOpen(true)}>
        <Archive size={15} /> Dar baixa
      </button>
      {open && createPortal(<Janela {...{ customerId, name, total, hasLines, canRelease }} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function Janela({ customerId, name, total, hasLines, canRelease, onClose }: {
  customerId: string; name: string; total: string; hasLines: boolean; canRelease: boolean; onClose: () => void;
}) {
  const [s, a, pending] = useActionState<BaixaState, FormData>(dismissOverdueAction, {});
  const [reason, setReason] = useState("");
  const router = useRouter();
  const fechar = () => {
    onClose();
    if (s.ok) router.refresh();
  };
  return (
    <div className="om-modal" role="dialog" aria-modal="true" aria-label={`Dar baixa · ${name}`} onClick={(e) => e.target === e.currentTarget && !pending && fechar()}>
      <form action={a} className="om-card in-baixa" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="om-x" aria-label="Fechar" onClick={fechar}>
          <X size={16} />
        </button>
        <h3>Dar baixa · {name}</h3>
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
              O cliente sai da Inadimplência ({total} em atraso), dos contadores e das mensagens de cobrança no WhatsApp. Cobranças novas dele
              também ficam de fora. <b>Nada muda no Asaas</b>, e dá para desfazer depois em “Baixados”.
            </p>
            <input type="hidden" name="customerId" value={customerId} />
            <fieldset className="in-baixa-motivos">
              <legend>Motivo</legend>
              {Object.entries(DISMISS_REASONS).map(([k, label]) => (
                <label key={k} className={reason === k ? "is-on" : ""}>
                  <input type="radio" name="reason" value={k} required checked={reason === k} onChange={() => setReason(k)} /> {label}
                </label>
              ))}
            </fieldset>
            <label>
              {reason === "outro" ? "Qual motivo?" : "Observação (opcional)"}
              <textarea name="note" rows={2} maxLength={300} required={reason === "outro"} placeholder="Ex.: pediu cancelamento pelo WhatsApp em 05/12" />
            </label>
            {canRelease && (
              <label className="in-baixa-check">
                <input type="checkbox" name="liberar" value="1" defaultChecked={hasLines && (reason === "cancelou" || reason === "numero_vendido")} key={reason} />
                <span>
                  Liberar o número dele para venda
                  <small>
                    {hasLines
                      ? "Volta para Disponível em Linhas e a planilha fica pronta para a próxima ativação (se for venda do site, o pedido é cancelado)."
                      : "Não achei número ligado a este cliente; se precisar, libere em Linhas → ⋮."}
                  </small>
                </span>
              </label>
            )}
            {reason === "cancelou" && <p className="in-baixa-dica">Lembre de cancelar a assinatura dele no Asaas para não gerar novas cobranças.</p>}
            {s.message && <p className="om-err">{s.message}</p>}
            <div className="om-actions">
              <button type="button" onClick={onClose} disabled={pending}>
                Voltar
              </button>
              <button type="submit" className="om-primary" disabled={pending}>
                {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Archive size={16} />} Dar baixa
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}

export function DesfazerBaixa({ customerId, name }: { customerId: string; name: string }) {
  const [s, a, pending] = useActionState<BaixaState, FormData>(undoDismissalAction, {});
  return (
    <form action={a} onSubmit={(e) => { if (!window.confirm(`Voltar ${name} para a lista de inadimplentes?`)) e.preventDefault(); }}>
      <input type="hidden" name="customerId" value={customerId} />
      <button className="in-undo" disabled={pending}>
        {pending ? <LoaderCircle size={14} className="animate-spin" /> : <Undo2 size={14} />} Desfazer
      </button>
      {s.message && !s.ok && <small className="text-danger">{s.message}</small>}
    </form>
  );
}
