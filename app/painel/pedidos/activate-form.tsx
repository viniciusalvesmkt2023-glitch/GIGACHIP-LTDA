"use client";

import { useActionState, useState } from "react";
import { CalendarClock, Check, Hash, Info, LoaderCircle, Search, Smartphone, User, X, Zap } from "lucide-react";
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
        <div className="af-f">
          <b>Número ativado na Vivo</b>
          <NumberPicker numbers={numbers} />
        </div>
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

const digitos = (v: string) => v.replace(/\D/g, "");
/** Só o número (sem o aviso "— já na planilha com ... (linha 12)"). */
const soNumero = (label: string) => label.split(" — ")[0]!;

/** Busca do número: digite parte do número (ex.: 4314 ou 87 98106) e clique para escolher. */
export function NumberPicker({ numbers }: { numbers: { id: string; label: string }[] }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<{ id: string; label: string } | null>(null);
  const d = digitos(q);
  const lista = d ? numbers.filter((n) => digitos(soNumero(n.label)).includes(d)) : numbers;

  if (!numbers.length) return <p className="af-np-vazio">Nenhum número disponível — cadastre em Linhas.</p>;

  if (sel) {
    return (
      <div className="af-np-sel">
        <input type="hidden" name="lineId" value={sel.id} />
        <Check size={16} />
        <strong>{sel.label}</strong>
        <button type="button" onClick={() => { setSel(null); setQ(""); }}>Trocar</button>
      </div>
    );
  }

  return (
    <div className="af-np" style={{ position: "relative" }}>
      <span className="af-np-busca">
        <Search size={15} />
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (lista.length === 1) setSel(lista[0]!);
            }
          }}
          placeholder="Digite o número (ex.: 98106 4314)"
          aria-label="Buscar número do estoque"
        />
        {q && (
          <button type="button" aria-label="Limpar busca" onClick={() => setQ("")}>
            <X size={14} />
          </button>
        )}
      </span>
      {/* impede enviar sem escolher */}
      <input className="af-np-req" name="lineId" required value="" onChange={() => {}} onInvalid={(e) => e.currentTarget.setCustomValidity("Escolha na lista o número que você ativou.")} tabIndex={-1} aria-hidden="true" />
      <ul className="af-np-lista" role="listbox" aria-label="Números disponíveis">
        {lista.length === 0 && <li className="af-np-nada">Nenhum número com “{q}” no estoque.</li>}
        {lista.map((n) => (
          <li key={n.id}>
            <button type="button" role="option" aria-selected="false" onClick={() => setSel(n)}>
              {marcar(n.label, d)}
            </button>
          </li>
        ))}
      </ul>
      <small>
        {d ? `${lista.length} de ${numbers.length}` : numbers.length} {numbers.length === 1 ? "número disponível" : "números disponíveis"} no estoque
        {lista.length === 1 && d ? " · aperte Enter para escolher" : ""}
      </small>
    </div>
  );
}

/** Destaca, no número formatado, os dígitos que bateram com a busca. */
function marcar(label: string, d: string) {
  const num = soNumero(label);
  if (!d) return label;
  const pos: number[] = [];
  for (let i = 0; i < num.length; i++) if (/\d/.test(num[i]!)) pos.push(i);
  const ini = digitos(num).indexOf(d);
  if (ini < 0) return label;
  const a = pos[ini]!;
  const b = pos[ini + d.length - 1]! + 1;
  return (
    <>
      {label.slice(0, a)}
      <mark>{label.slice(a, b)}</mark>
      {label.slice(b)}
    </>
  );
}
