/**
 * Auditoria planilha × Asaas (D87) — regras puras.
 *
 * A Inadimplência parte das cobranças vencidas do Asaas. A auditoria faz o caminho contrário: parte de
 * cada LINHA EM USO DA PLANILHA e pergunta "alguém está pagando por ela?". Assim aparecem também as linhas
 * que ninguém cobra (sem cadastro no Asaas, assinatura apagada, duas linhas com uma cobrança só), e quem
 * só existe no Asaas (cobranças velhas que ninguém apagou) fica de fora.
 * Só lê e mostra: não bloqueia, não cobra e não muda nada na planilha nem no Asaas.
 */
import { parseDate, type CalendarDate } from "./billing";
import { daysBetween, daysLate, normalizeName, sameCustomerName } from "./inadimplencia";

/** Sem nenhum pagamento há mais que isto = a linha não está sendo paga (mensalidade + folga). */
export const SEM_PAGAMENTO_DIAS = 45;

export type AuditChargeState = "vencida" | "paga" | "pendente" | "estornada";
export type AuditCharge = {
  id: string; customerId: string; state: AuditChargeState; cents: number;
  due: string; // YYYY-MM-DD
  paidOn: string | null; url: string | null;
};
export type AuditLine = {
  id: string; msisdn: string; name: string | null; sheetRow: number | null;
  /** O chip está funcionando (não está bloqueada nem cancelada). */
  inUse: boolean;
  priceCents: number | null;
  activatedOn: string | null;
  /** Cliente do Asaas já ligado à linha (venda do site ou ligação feita na Inadimplência). */
  customerId: string | null;
  /** Nome em vermelho na planilha: o gestor costuma marcar assim a linha bloqueada. */
  red: boolean;
};
export type AuditInput = {
  lines: AuditLine[];
  customers: { id: string; name: string }[];
  charges: AuditCharge[];
  subscriptions: { customerId: string; cents: number }[];
  /** Clientes com baixa na Inadimplência (id → motivo). */
  dismissed: Record<string, string>;
};

export type AuditKind = "em_atraso" | "cobranca_antiga" | "sem_cadastro" | "sem_pagamento" | "cobra_a_menos";
export type AuditItem = {
  lineId: string; msisdn: string; name: string | null; sheetRow: number | null; priceCents: number | null;
  /** Mesmo valor = mesmo cliente no Asaas (para não somar a mesma dívida duas vezes). */
  customerKey: string;
  kind: AuditKind;
  /** Nome no Asaas quando a ligação foi só pelo nome e precisa ser conferida. */
  check: string | null;
  red: boolean;
  dismissed: string | null;
  overdueCents: number;
  daysLate: number;
  url: string | null;
  detail: string;
};
export type AuditResult = { inUse: number; ok: number; items: AuditItem[] };

export function chargeState(status: string): AuditChargeState | null {
  switch (status) {
    case "OVERDUE":
    case "DUNNING_REQUESTED":
      return "vencida";
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
    case "DUNNING_RECEIVED":
      return "paga";
    case "PENDING":
    case "AWAITING_RISK_ANALYSIS":
      return "pendente";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "estornada";
    default:
      return null;
  }
}

function groupBy<T>(list: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of list) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const reais = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
const dias = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

export function auditLines(input: AuditInput, today: CalendarDate): AuditResult {
  const nameOf = new Map(input.customers.map((c) => [c.id, c.name]));
  const byName = new Map<string, string[]>();
  for (const c of input.customers) {
    const n = normalizeName(c.name);
    byName.set(n, [...(byName.get(n) ?? []), c.id]);
  }
  const chargesOf = groupBy(input.charges, (c) => c.customerId);
  const subsOf = groupBy(input.subscriptions, (s) => s.customerId);

  // De quem é cada linha no Asaas: ligação já feita > nome igual > nome parecido
  const matched = input.lines.map((line) => {
    if (line.customerId) return { line, ids: [line.customerId], sure: true };
    if (!line.name) return { line, ids: [] as string[], sure: true };
    const same = byName.get(normalizeName(line.name)) ?? [];
    if (same.length) return { line, ids: same, sure: same.length === 1 };
    return { line, ids: input.customers.filter((c) => sameCustomerName(line.name!, c.name)).map((c) => c.id), sure: false };
  });
  const keyOf = (ids: string[]) => [...ids].sort().join("|");
  const groups = groupBy(matched.filter((m) => m.line.inUse && m.ids.length), (m) => keyOf(m.ids));

  const items: AuditItem[] = [];
  let inUse = 0;
  for (const { line, ids, sure } of matched) {
    if (!line.inUse) continue;
    inUse++;
    const charges = ids.flatMap((id) => chargesOf.get(id) ?? []);
    const subs = ids.flatMap((id) => subsOf.get(id) ?? []);
    const overdue = charges.filter((c) => c.state === "vencida").sort((a, b) => a.due.localeCompare(b.due));
    const pending = charges.filter((c) => c.state === "pendente").sort((a, b) => a.due.localeCompare(b.due));
    const paid = charges.filter((c) => c.state === "paga").map((c) => (c.paidOn && c.paidOn > c.due ? c.paidOn : c.due)).sort();
    const lastPaid = paid.at(-1) ?? null;
    const lastClosed = charges.filter((c) => c.state === "paga" || c.state === "estornada").sort((a, b) => a.due.localeCompare(b.due)).at(-1);
    const push = (kind: AuditKind, detail: string) =>
      items.push({
        lineId: line.id, msisdn: line.msisdn, name: line.name, sheetRow: line.sheetRow, priceCents: line.priceCents, customerKey: keyOf(ids), kind, detail,
        check: sure || !ids.length ? null : [...new Set(ids.map((id) => nameOf.get(id) ?? "?"))].slice(0, 3).join(" / "),
        red: line.red,
        dismissed: ids.map((id) => input.dismissed[id]).find(Boolean) ?? null,
        overdueCents: overdue.reduce((s, c) => s + c.cents, 0),
        daysLate: overdue.length ? daysLate(overdue[0].due, today) : 0,
        url: overdue[0]?.url ?? null,
      });

    if (overdue.length) {
      const total = overdue.reduce((s, c) => s + c.cents, 0);
      // Pagou uma mensalidade que venceu DEPOIS de todas as que estão em aberto: pode ser cobrança velha esquecida
      const paidDue = charges.filter((c) => c.state === "paga").map((c) => c.due).sort().at(-1);
      const antiga = paidDue !== undefined && paidDue > overdue.at(-1)!.due && daysBetween(parseDate(paidDue), today) <= SEM_PAGAMENTO_DIAS;
      if (antiga) push("cobranca_antiga", `Pagou a de ${br(paidDue)}, mas ficou em aberto ${overdue.length === 1 ? `a de ${br(overdue[0].due)}` : `${overdue.length} mais antigas, desde ${br(overdue[0].due)}`} (${reais(total)})`);
      else push("em_atraso", `${overdue.length === 1 ? "1 cobrança vencida" : `${overdue.length} cobranças vencidas`} (${reais(total)}), a mais antiga de ${br(overdue[0].due)}`);
      continue;
    }
    if (!ids.length) {
      push("sem_cadastro", line.name ? "Não achei esse nome no Asaas: pode ser que ninguém esteja cobrando" : "Linha em uso sem nome de cliente");
      continue;
    }
    const cobrando = pending.length > 0 || subs.length > 0;
    const futuro = pending[0] ? `Próxima cobrança: ${br(pending[0].due)}` : subs.length ? "Tem assinatura ativa, sem cobrança em aberto" : "Não há assinatura nem cobrança em aberto";
    if (lastClosed?.state === "estornada") {
      push("sem_pagamento", `Último pagamento foi estornado ou contestado (cobrança de ${br(lastClosed.due)}). ${futuro}`);
      continue;
    }
    const nova = line.activatedOn !== null && daysBetween(parseDate(line.activatedOn), today) <= SEM_PAGAMENTO_DIAS;
    const semPagar = lastPaid ? daysBetween(parseDate(lastPaid), today) : null;
    if ((semPagar === null || semPagar > SEM_PAGAMENTO_DIAS) && !(nova && cobrando)) {
      push("sem_pagamento", `${lastPaid ? `Último pagamento em ${br(lastPaid)} (há ${dias(semPagar!)})` : "Nenhum pagamento recente"}. ${futuro}`);
      continue;
    }
    // Mais linhas em uso do que cobranças no mês
    const group = groups.get(keyOf(ids)) ?? [];
    if (group.length > 1) {
      const month = charges.filter((c) => {
        const d = daysBetween(parseDate(c.due), today);
        return c.state !== "estornada" && d >= 0 && d <= 30;
      });
      const n = Math.max(subs.length, month.length);
      const cobrado = Math.max(subs.reduce((s, x) => s + x.cents, 0), month.reduce((s, x) => s + x.cents, 0));
      const prices = group.map((g) => g.line.priceCents);
      const esperado = prices.every((p) => p !== null) ? prices.reduce<number>((s, p) => s + p!, 0) : null;
      // Uma cobrança só com o valor das duas linhas somado está certa (folga de 10% para descontos)
      if (n < group.length && (esperado === null || cobrado < esperado * 0.9)) {
        push("cobra_a_menos", `${group.length} linhas em uso e ${n === 1 ? "1 cobrança" : `${n} cobranças`} por mês (${reais(cobrado)}${esperado === null ? "" : `; na planilha as linhas somam ${reais(esperado)}`})`);
      }
    }
  }

  items.sort((a, b) => b.daysLate - a.daysLate || (a.sheetRow ?? 1e9) - (b.sheetRow ?? 1e9));
  return { inUse, ok: inUse - items.length, items };
}
