"use client";

import { useActionState, useState } from "react";
import { ArrowLeftRight, LoaderCircle } from "lucide-react";
import { swapLineAction, type MenuState } from "./actions";
import { NumberPicker } from "./activate-form";

/**
 * "Trocar número" (D67): ativou no número errado. A venda passa para o número certo, o errado
 * volta para Disponível (no painel e na planilha). O pedido e a cobrança continuam como estão.
 */
export function TrocarNumero({ orderId, numeroAtual, numbers }: { orderId: string; numeroAtual: string; numbers: { id: string; label: string }[] }) {
  const [aberto, setAberto] = useState(false);
  const [s, a, pending] = useActionState<MenuState, FormData>(swapLineAction, {});

  if (s.ok) return <p className="tn-box tn-msg is-ok">✓ {s.message}</p>;
  if (!aberto) {
    return (
      <div className="tn-box">
        <button type="button" className="tn-open" onClick={() => setAberto(true)}>
          <ArrowLeftRight size={15} /> Ativou no número errado? Trocar número
        </button>
      </div>
    );
  }
  return (
    <form action={a} className="tn-box tn-form">
      <input type="hidden" name="orderId" value={orderId} />
      <p>
        A venda sai do <b>{numeroAtual}</b> (ele volta para Disponível) e vai para o número que você escolher. O pedido e a cobrança mensal
        continuam iguais.
      </p>
      <NumberPicker numbers={numbers} />
      <label>
        Motivo (fica no histórico)
        <textarea name="motivo" required minLength={3} rows={2} placeholder="Ex.: ativei na Vivo no número errado" />
      </label>
      <label className="lm-check">
        <input type="checkbox" name="avisar" value="sim" defaultChecked />
        <span>Mandar e-mail para o cliente com o número certo</span>
      </label>
      {s.message && <p className="tn-msg is-err">{s.message}</p>}
      <div className="tn-acts">
        <button type="submit" className="tn-ok" disabled={pending}>
          {pending ? <LoaderCircle size={15} className="animate-spin" /> : <ArrowLeftRight size={15} />} Trocar número
        </button>
        <button type="button" className="tn-no" onClick={() => setAberto(false)} disabled={pending}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
