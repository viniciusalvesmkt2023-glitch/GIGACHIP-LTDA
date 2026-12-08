"use client";

import { useActionState } from "react";
import type { FormState } from "../actions";

/** "N computador(es) lembrado(s) · Esquecer" — volta a pedir o código do 2FA (D65). */
export function ForgetDevices({
  action,
  staffId,
  count,
}: {
  action: (p: FormState, fd: FormData) => Promise<FormState>;
  staffId: string;
  count: number;
}) {
  const [s, a, pending] = useActionState(action, {});
  if (s.ok) return <small className="eq-pcs">{s.message}</small>;
  return (
    <form action={a} className="eq-pcs">
      <input type="hidden" name="staffId" value={staffId} />
      <small title="Computadores que não pedem o código do 2FA por 30 dias (a senha continua sendo pedida)">
        {count} {count === 1 ? "computador lembrado" : "computadores lembrados"}
      </small>
      <button
        type="submit"
        disabled={pending}
        onClick={(e) => {
          if (!window.confirm("Esquecer os computadores desta pessoa? Na próxima entrada o código do 2FA volta a ser pedido.")) e.preventDefault();
        }}
      >
        {pending ? "…" : "Esquecer"}
      </button>
      {s.message && <small>{s.message}</small>}
    </form>
  );
}
