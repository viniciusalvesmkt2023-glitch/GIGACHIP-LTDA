"use client";

import Link from "@/app/painel/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, FileSpreadsheet, LoaderCircle, MoreVertical, Pencil, RotateCcw, X } from "lucide-react";
import { releaseLineAction, type LineMenuState } from "./actions";

/**
 * Menu "⋮" da linha (D61): editar, abrir o pedido, ver na planilha e "Liberar para venda"
 * (o número volta a Disponível no painel e a linha da planilha fica pronta para a próxima ativação).
 */
export function LineMenu(p: {
  lineId: string;
  numero: string;
  cliente: string | null;
  orderId: string | null;
  orderCode: string | null;
  orderOpen: boolean;
  sheetUrl: string | null;
  sheetOn: boolean;
  canEdit: boolean;
  canRelease: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [dialogo, setDialogo] = useState(false);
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

  return (
    <div className="om" ref={box}>
      <button type="button" className="om-btn" aria-label={`Opções da linha ${p.numero}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreVertical size={18} />
      </button>
      {open && (
        <div className="om-pop" role="menu">
          {p.canEdit && (
            <Link href={`/painel/linhas/${p.lineId}`} role="menuitem" onClick={() => setOpen(false)}>
              <Pencil size={15} /> Editar linha
            </Link>
          )}
          {p.orderId && (
            <Link href={`/painel/pedidos/${p.orderId}`} role="menuitem" onClick={() => setOpen(false)}>
              <ExternalLink size={15} /> Abrir pedido {p.orderCode}
            </Link>
          )}
          {p.sheetUrl && (
            <a href={p.sheetUrl} target="_blank" rel="noopener noreferrer" role="menuitem" onClick={() => setOpen(false)}>
              <FileSpreadsheet size={15} /> Ver na planilha
            </a>
          )}
          {p.canRelease && (
            <>
              <hr />
              <button type="button" role="menuitem" className="is-warn" onClick={() => (setOpen(false), setDialogo(true))}>
                <RotateCcw size={15} /> Liberar para venda
              </button>
            </>
          )}
        </div>
      )}
      {dialogo && createPortal(<Liberar {...p} onClose={() => setDialogo(false)} />, document.body)}
    </div>
  );
}

function Liberar(p: Parameters<typeof LineMenu>[0] & { onClose: () => void }) {
  const [s, a, pending] = useActionState<LineMenuState, FormData>(releaseLineAction, {});
  const router = useRouter();
  const fechar = () => {
    p.onClose();
    if (s.ok) router.refresh();
  };
  return (
    <div className="om-modal" role="dialog" aria-modal="true" aria-label="Liberar para venda" onClick={(e) => e.target === e.currentTarget && !pending && fechar()}>
      <form action={a} className="om-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="om-x" aria-label="Fechar" onClick={fechar}>
          <X size={16} />
        </button>
        <h3>Liberar para venda · {p.numero}</h3>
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
              Use quando {p.cliente ? <b>{p.cliente}</b> : "o cliente"} não vai mais usar este número e ele vai ser vendido para outra pessoa.
            </p>
            <ul className="lm-list">
              <li>O número volta para <b>Disponível</b> e aparece no “Ativar linha” dos pedidos.</li>
              {p.sheetOn && (
                <li>
                  Na planilha: Cliente vira <b>Disponível</b>, e ICCID, Smart-Dados, Ativação, Venda, Valor e Vencimento ficam em branco, com a
                  formatação dos outros números disponíveis. Login, Número, Plano PJ e Forma de pagamento não mudam.
                </li>
              )}
            </ul>
            {p.orderOpen && p.orderCode && (
              <div className="lm-perigo">
                <p>
                  <b>Atenção:</b> este número está ligado ao pedido <b>{p.orderCode}</b>, que ainda está ativo. Liberar <b>cancela o pedido</b> e a
                  cobrança mensal no Asaas.
                </p>
                {p.orderId && (
                  <p>
                    <b>Ativou no número errado?</b> Não use este botão:{" "}
                    <Link href={`/painel/pedidos/${p.orderId}#linha`} onClick={p.onClose}>
                      abra o pedido e use “Trocar número”
                    </Link>
                    .
                  </p>
                )}
                <label className="lm-check">
                  <input type="checkbox" name="cancelarPedido" value="sim" required />
                  <span>O cliente cancelou de verdade: pode cancelar o pedido e parar a cobrança.</span>
                </label>
              </div>
            )}
            <input type="hidden" name="lineId" value={p.lineId} />
            <label>
              Motivo (fica no histórico)
              <textarea name="motivo" required minLength={3} rows={2} placeholder="Ex.: cliente parou de pagar; número vendido para outro cliente" autoFocus />
            </label>
            {s.message && <p className="om-err">{s.message}</p>}
            <div className="om-actions">
              <button type="button" onClick={p.onClose} disabled={pending}>
                Voltar
              </button>
              <button type="submit" className="om-primary" disabled={pending}>
                {pending ? <LoaderCircle size={16} className="animate-spin" /> : <RotateCcw size={16} />} Liberar número
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
