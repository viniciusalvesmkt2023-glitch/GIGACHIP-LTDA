import "server-only";
import { auditLines, chargeState, type AuditCharge, type AuditLine, type AuditResult } from "@/lib/domain/auditoria";
import { todayInSaoPaulo } from "@/lib/domain/billing";
import { DISMISS_REASONS, isDismissReason } from "@/lib/domain/inadimplencia";
import { columnLetter, quoteTab } from "@/lib/domain/planilha";
import { asaas, type AsaasPayment, type AsaasSubscription } from "@/lib/integrations/asaas/client";
import { reaisToCents } from "@/lib/integrations/asaas/mapping";
import { sheets } from "@/lib/integrations/google/sheets";
import { ehRefTeste } from "@/lib/domain/teste-oferta";
import { sql } from "./db";
import { MIN_OVERDUE_DEFAULT_CENTS, MIN_OVERDUE_KEY } from "./inadimplencia";
import { lastSheetRead, readSheet, sheetEnabled } from "./planilha";
import type { Staff } from "./staff-auth";

/** Auditoria planilha × Asaas (D87): só lê os dois lados; nada é alterado nem bloqueado. */

const PARALLEL = 4;
const MAX_PAGES = 100; // 10 mil registros por lista
const PAYMENTS_WINDOW_DAYS = 120;

/** Lê a lista inteira. Passou do limite: erro (relatório incompleto diria que alguém não paga sem ser verdade). */
async function listAll<T>(resource: "customers" | "payments" | "subscriptions", filters: Record<string, string> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += PARALLEL) {
    // A primeira página vai sozinha: a maioria das listas pequenas acaba nela
    const batch = page === 0 ? [0] : Array.from({ length: PARALLEL }, (_, i) => page - PARALLEL + 1 + i);
    const res = await Promise.all(batch.map((p) => asaas.listPage<T>(resource, filters, p * 100)));
    for (const r of res) out.push(...r.data);
    if (!res.at(-1)!.hasMore) return out;
  }
  throw new Error("o Asaas tem registros demais para uma auditoria só");
}

type Color = { red?: number; green?: number; blue?: number } | null;
const isRed = (c: Color) => c !== null && (c.red ?? 0) >= 0.6 && (c.green ?? 0) <= 0.35 && (c.blue ?? 0) <= 0.35;

/** Números com o nome em vermelho na planilha e quantas linhas dela estão com problema. */
async function sheetMarks(): Promise<{ on: boolean; red: Set<string>; problems: number }> {
  const s = await readSheet();
  const red = new Set<string>();
  let problems = 0;
  for (const t of s.tabs) {
    problems += t.rows.filter((r) => r.kind === "inconsistente").length + t.invalid.length + t.duplicates.size;
    if (t.map.cliente === undefined || !t.rows.length) continue;
    const col = columnLetter(t.map.cliente);
    const colors = await sheets.columnColors(s.spreadsheetId, `${quoteTab(t.title)}!${col}1:${col}${Math.max(...t.rows.map((r) => r.rowNumber))}`);
    for (const r of t.rows) {
      const c = colors[r.rowNumber - 1];
      if (c && (isRed(c.text) || isRed(c.background))) red.add(r.msisdn);
    }
  }
  return { on: true, red, problems };
}

/** Quem paga no cartão (Mercado Pago — D94) não está no Asaas: as cobranças vêm do nosso banco. */
async function cardCustomers(since: string) {
  const rows = await sql()<{ customer_id: string; name: string; id: string | null; status: string | null; cents: number | null; due: string | null; paid: string | null; sub_status: string; sub_cents: number; order_id: string }[]>`
    select s.provider_customer_id as customer_id, c.full_name as name, s.status::text as sub_status, s.monthly_price_cents as sub_cents, o.id as order_id,
           p.id, p.status::text as status, p.amount_cents as cents, p.due_date::text as due, (p.paid_at at time zone 'America/Sao_Paulo')::date::text as paid
    from public.subscriptions s join public.orders o on o.id = s.order_id join public.customers c on c.id = o.customer_id
    left join public.payments p on p.order_id = o.id and p.due_date >= ${since}::date
    where s.provider = 'mercadopago' and o.payment_status in ('confirmed', 'received', 'refunded', 'chargeback')`;
  const STATE: Record<string, AuditCharge["state"]> = { confirmed: "paga", received: "paga", overdue: "vencida", pending: "pendente", refunded: "estornada", chargeback: "estornada" };
  return {
    customers: [...new Map(rows.map((r) => [r.customer_id, { id: r.customer_id, name: r.name }])).values()],
    charges: rows.flatMap<AuditCharge>((r) =>
      r.id && r.status && STATE[r.status] ? [{ id: r.id, customerId: r.customer_id, state: STATE[r.status], cents: r.cents!, due: r.due!, paidOn: r.paid, url: null }] : []),
    subscriptions: [...new Map(rows.filter((r) => r.sub_status !== "cancelled").map((r) => [r.order_id, { customerId: r.customer_id, cents: r.sub_cents }])).values()],
  };
}

export type AuditReport = AuditResult & { at: string; minCents: number; sheetReadAt: string | null; sheetProblems: number; warnings: string[] };

export async function runAudit(staff: Staff): Promise<AuditReport> {
  const today = todayInSaoPaulo();
  const since = new Date(Date.now() - PAYMENTS_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const warnings: string[] = [];
  const marks = (async () => {
    if (!(await sheetEnabled())) {
      warnings.push("A planilha não está ligada ao painel: usei só as linhas cadastradas aqui.");
      return { on: false, red: new Set<string>(), problems: 0 };
    }
    return sheetMarks();
  })().catch((e) => {
    console.error(`[auditoria] planilha: ${e instanceof Error ? e.message : String(e)}`);
    warnings.push("Não consegui abrir a planilha agora: usei a última leitura e não sei quais nomes estão em vermelho.");
    return { on: true, red: new Set<string>(), problems: 0 };
  });

  const [allCustomers, allOverdue, allRecent, subs, lines, dismissals, skip, [minRow], sheet, readAt, cartao] = await Promise.all([
    listAll<{ id: string; name: string; externalReference?: string | null }>("customers"),
    listAll<AsaasPayment>("payments", { status: "OVERDUE" }),
    listAll<AsaasPayment>("payments", { "dueDate[ge]": since }),
    listAll<AsaasSubscription>("subscriptions", { status: "ACTIVE" }),
    sql()<{ id: string; msisdn: string; name: string | null; sheet_row: number | null; status: string; price: number | null; activated: string | null; customer_id: string | null }[]>`
      select l.id, l.msisdn, coalesce(c.full_name, l.legacy_customer_name) as name, l.sheet_row, l.status::text,
             l.sale_price_cents as price, (l.activated_at at time zone 'America/Sao_Paulo')::date::text as activated,
             coalesce(l.asaas_customer_id, s.provider_customer_id) as customer_id
      from public.lines l
      left join public.orders o on o.id = l.order_id
      left join public.customers c on c.id = o.customer_id
      left join public.subscriptions s on s.order_id = l.order_id
      where l.status <> 'disponivel'`,
    sql()<{ id: string; reason: string }[]>`select provider_customer_id as id, reason from public.overdue_dismissals`,
    // Pedido do site que nunca foi pago (desistiu no PIX) não é dívida de linha
    sql()<{ id: string }[]>`
      select p.provider_payment_id as id from public.payments p join public.orders o on o.id = p.order_id
      where p.provider_payment_id is not null and o.status in ('rascunho', 'aguardando_pagamento', 'expirado', 'cancelado')`,
    sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${MIN_OVERDUE_KEY}`,
    marks,
    lastSheetRead(),
    cardCustomers(since),
  ]);
  // A taxa do teste (D96) não é mensalidade de linha
  const semTeste = <T extends { externalReference?: string | null }>(l: T[]) => l.filter((x) => !ehRefTeste(x.externalReference));
  const [customers, overdue, recent] = [semTeste(allCustomers), semTeste(allOverdue), semTeste(allRecent)];

  const min = Number(minRow?.value ?? MIN_OVERDUE_DEFAULT_CENTS);
  const minCents = Number.isFinite(min) && min >= 0 ? min : MIN_OVERDUE_DEFAULT_CENTS;
  const ignored = new Set(skip.map((s) => s.id));
  const charges: AuditCharge[] = [];
  for (const p of new Map([...overdue, ...recent].map((x) => [x.id, x])).values()) {
    const state = p.deleted ? null : chargeState(p.status);
    // O valor cheio decide se é cobrança de linha (o desconto não pode tirar uma linha do relatório)
    const full = Math.max(reaisToCents(p.value), reaisToCents(p.originalValue ?? 0));
    if (!state || ignored.has(p.id) || full < minCents) continue;
    charges.push({ id: p.id, customerId: p.customer, state, cents: reaisToCents(p.value), due: p.dueDate, paidOn: p.paymentDate ?? p.confirmedDate ?? null, url: p.invoiceUrl ?? null });
  }
  charges.push(...cartao.charges.filter((c) => c.cents >= minCents));
  // A planilha manda: linha que não está nela fica de fora (só se conta, para ninguém sumir sem aviso)
  const used = ["ativa", "suspensao_pendente", "cancelamento_pendente"];
  const inSheet = lines.filter((l) => !sheet.on || l.sheet_row !== null);
  const outside = lines.filter((l) => sheet.on && l.sheet_row === null && used.includes(l.status)).length;
  if (outside) {
    warnings.push(outside === 1
      ? "1 linha ativa no painel não está na planilha e ficou de fora desta conferência."
      : `${outside} linhas ativas no painel não estão na planilha e ficaram de fora desta conferência.`);
  }
  const auditInput: AuditLine[] = inSheet.map((l) => ({
    id: l.id, msisdn: l.msisdn, name: l.name, sheetRow: l.sheet_row, priceCents: l.price, activatedOn: l.activated, customerId: l.customer_id,
    inUse: used.includes(l.status),
    red: sheet.red.has(l.msisdn),
  }));
  const result = auditLines(
    {
      lines: auditInput,
      customers: [...customers.map((c) => ({ id: c.id, name: c.name ?? "" })), ...cartao.customers], // CPF e contatos que vêm do Asaas não seguem adiante
      charges,
      subscriptions: [...cartao.subscriptions, ...subs.filter((s) => (s.status ?? "ACTIVE") === "ACTIVE" && reaisToCents(s.value) >= minCents).map((s) => ({ customerId: s.customer, cents: reaisToCents(s.value) }))],
      dismissed: Object.fromEntries(dismissals.map((d) => [d.id, isDismissReason(d.reason) ? DISMISS_REASONS[d.reason] : d.reason])),
    },
    today,
  );
  await sql()`
    insert into public.audit_log (actor_id, action, entity, metadata)
    values (${staff.id}, 'auditoria_planilha_asaas', 'lines', ${sql().json({ em_uso: result.inUse, problemas: result.items.length })})`;
  return { ...result, at: new Date().toISOString(), minCents, sheetReadAt: readAt?.toISOString() ?? null, sheetProblems: sheet.problems, warnings };
}
