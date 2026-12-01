"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, LoaderCircle } from "lucide-react";
import { closeAnsweredAction } from "./actions";

/** Ícone discreto: fecha de uma vez as conversas em que você mandou a última mensagem (HoraBoa, D49). */
export function CloseAnswered({ count, waiting }: { count: number; waiting: number }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [pending, start] = useTransition();
  const label = `Fechar ${count} ${count === 1 ? "conversa respondida" : "conversas respondidas"} por você`;
  return (
    <div className="wc-bulk">
      <button type="button" className={`wc-bulk-btn ${ask ? "on" : ""}`} onClick={() => setAsk((v) => !v)} aria-label={label} title={label} aria-expanded={ask}>
        <CheckCheck />
      </button>
      {ask && (
        <div className="wc-bulk-pop" role="dialog" aria-label="Fechar respondidas">
          <p>
            Fechar <b>{count}</b> {count === 1 ? "conversa" : "conversas"} em que você mandou a última mensagem?
            {waiting > 0 && ` ${waiting === 1 ? "A que espera" : `As ${waiting} que esperam`} resposta ${waiting === 1 ? "continua aberta" : "continuam abertas"}.`}
          </p>
          <div>
            <button
              type="button"
              className="wc-bulk-yes"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await closeAnsweredAction();
                  setAsk(false);
                  router.refresh();
                })
              }
            >
              {pending ? <LoaderCircle className="animate-spin" /> : null} Fechar {count}
            </button>
            <button type="button" className="wc-bulk-no" onClick={() => setAsk(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
