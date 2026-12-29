"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard } from "lucide-react";
import { CartaoForm } from "../cartao-form";
import { trocarCartaoAction } from "./actions";

/** Trocar o cartão da mensalidade (ou cadastrar de novo, se a cobrança foi cancelada) — D94. */
export function TrocarCartao({ publicKey, cancelada, vencida, valor }: { publicKey: string; cancelada: boolean; vencida: boolean; valor: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [feito, setFeito] = useState<string | null>(null);
  if (feito) return <p className="cl-aviso is-amber">{feito}</p>;
  return (
    <div className="cl-cartao">
      {cancelada && <p className="ck-sub">A cobrança no cartão foi cancelada. Cadastre um cartão para a sua linha continuar ativa.</p>}
      {!aberto ? (
        <button type="button" className="ck-btn cl-pay-btn" onClick={() => setAberto(true)}>
          <CreditCard size={16} /> {cancelada ? "Cadastrar cartão" : "Trocar cartão"}
        </button>
      ) : (
        <>
          {cancelada && <p className="ck-sub">{vencida ? `${valor} serão cobrados hoje e depois todo mês.` : `${valor} serão cobrados no próximo vencimento e depois todo mês.`}</p>}
          <CartaoForm
            publicKey={publicKey}
            botao={cancelada ? "Cadastrar este cartão" : "Usar este cartão"}
            enviar={trocarCartaoAction}
            aoTerminar={(r) => {
              setFeito(r.message ?? "Pronto!");
              router.refresh();
            }}
          />
        </>
      )}
    </div>
  );
}
