"use client";

import { useActionState } from "react";
import { CalendarClock, Hash, Info, LoaderCircle, Smartphone, User, Zap } from "lucide-react";
import type { FormState } from "../actions";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

/**
 * "Ativar linha" do detalhe do pedido (D60): mesmo envio de antes (número do estoque, ICCID/EID,
 * Smart-Dados, venda, gestor), com visual em passos: escolher o número → conferir o chip → confirmar.
 */
export function ActivateForm({
  action, orderId, numbers, defaults,
}: {
  action: Action;
  orderId: string;
  numbers: { id: string; label: string }[];
  defaults: { iccid: string; smartDados: string; salePrice: string; cost: string; nextDue: string; customer: string; simType?: "esim" | "physical" };
}) {
  const [s, a, pending] = useActionState(action, {});
  const esim = defaults.simType === "esim";
  if (s.ok) return <p className="af-ok">✓ {s.message}</p>;
  return (
    <form action={a} className="af">
      <input type="hidden" name="orderId" value={orderId} />
      {s.message && <p className="af-err">{s.message}</p>}

      <div className="af-who">
        <span><User size={14} /> {defaults.customer}</span>
        <span><Smartphone size={14} /> {esim ? "eSIM" : "Chip físico"}</span>
        <span><CalendarClock size={14} /> próximo vencimento {defaults.nextDue}</span>
      </div>

      <div className="af-step">
        <span className="af-n">1</span>
        <label className="af-f">
          <b>Número ativado na Vivo</b>
          <select name="lineId" required defaultValue="">
            <option value="" disabled>
              {numbers.length ? "Escolha o número que você ativou" : "Nenhum número disponível — cadastre em Linhas"}
            </option>
            {numbers.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <small>{numbers.length} {numbers.length === 1 ? "número disponível" : "números disponíveis"} no estoque</small>
        </label>
      </div>

      <div className="af-step">
        <span className="af-n">2</span>
        <label className="af-f">
          <b>{esim ? "EID do eSIM" : "ICCID do chip"}</b>
          <span className="af-mono">
            <Hash size={15} />
            <input name="iccid" required inputMode="numeric" maxLength={40} defaultValue={defaults.iccid} placeholder={esim ? "32 números do EID" : "18 a 22 números do ICCID"} />
          </span>
          <small>
            {defaults.iccid
              ? "Preenchido com o que o cliente enviou: confira com o da Vivo."
              : esim
                ? "EID: 32 números, começa com 89 (vai na coluna ICCID da planilha)."
                : "ICCID: 18 a 22 números, começa com 89."}
          </small>
        </label>
      </div>

      <div className="af-step">
        <span className="af-n">3</span>
        <div className="af-f">
          <b>Confira os valores</b>
          <div className="af-grid">
            <label>
              <small>Smart-Dados</small>
              <input name="smartDados" required defaultValue={defaults.smartDados} />
            </label>
            <label>
              <small>Venda final</small>
              <span className="af-money">
                <i>R$</i>
                <input name="salePrice" required defaultValue={defaults.salePrice} inputMode="decimal" />
              </span>
            </label>
            <label>
              <small>Valor do gestor</small>
              <span className="af-money">
                <i>R$</i>
                <input name="cost" required defaultValue={defaults.cost} inputMode="decimal" />
              </span>
            </label>
          </div>
        </div>
      </div>

      <p className="af-info">
        <Info size={14} /> Login Vivo, número, plano PJ e forma de pagamento já cadastrados no número não mudam. A data de ativação é hoje.
      </p>
      <button className="af-go" disabled={pending}>
        {pending ? <LoaderCircle size={18} className="animate-spin" /> : <Zap size={18} />}
        {pending ? "Ativando..." : "Confirmar ativação"}
      </button>
    </form>
  );
}
