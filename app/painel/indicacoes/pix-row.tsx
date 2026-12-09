"use client";

import { useActionState, useState } from "react";
import { Check, Copy, LoaderCircle, X } from "lucide-react";
import { pixIndicacaoAction, type PixState } from "./actions";

/** Um Pix para pagar: copiar a chave, "Paguei" ou cancelar (com confirmação). */
export function PixRow({ id, nome, valor, quando, tipo, chave }: { id: string; nome: string; valor: string; quando: string; tipo: string; chave: string }) {
  const [s, a, pending] = useActionState<PixState, FormData>(pixIndicacaoAction, {});
  const [copiado, setCopiado] = useState(false);
  const [cancelar, setCancelar] = useState(false);
  if (s.ok) return <li className="ix-pix is-done">✓ {nome} · {valor} — {s.message}</li>;
  return (
    <li className="ix-pix">
      <div className="ix-pix-who">
        <strong>{nome}</strong>
        <small>pediu em {quando}</small>
      </div>
      <strong className="ix-pix-val">{valor}</strong>
      <div className="ix-pix-key">
        <small>{tipo}</small>
        <code>{chave}</code>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard?.writeText(chave).then(() => {
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1500);
            })
          }
        >
          {copiado ? <Check size={14} /> : <Copy size={14} />} {copiado ? "Copiada" : "Copiar"}
        </button>
      </div>
      <form action={a} className="ix-pix-acts">
        <input type="hidden" name="id" value={id} />
        {cancelar ? (
          <>
            <span>Cancelar e devolver o valor para o saldo dele?</span>
            <button name="acao" value="cancelar" className="ix-btn is-danger" disabled={pending}>
              Sim, cancelar
            </button>
            <button type="button" className="ix-btn is-ghost" onClick={() => setCancelar(false)} disabled={pending}>
              Não
            </button>
          </>
        ) : (
          <>
            <button name="acao" value="pago" className="ix-btn" disabled={pending}>
              {pending ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />} Paguei
            </button>
            <button type="button" className="ix-btn is-ghost" onClick={() => setCancelar(true)} disabled={pending} aria-label="Cancelar pedido de Pix">
              <X size={14} />
            </button>
          </>
        )}
      </form>
      {s.message && <p className="ix-pix-err">{s.message}</p>}
    </li>
  );
}
