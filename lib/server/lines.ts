import "server-only";
import { sameCustomerName } from "@/lib/domain/inadimplencia";
import { formatMsisdn, paymentMethodText, smartDadosText, type NewNumberRow } from "@/lib/domain/lines";
import { decryptField } from "./crypto";
import { sql, withActor } from "./db";
import { env } from "./env";
import type { Staff } from "./staff-auth";
import { shortOrderNumber } from "@/lib/domain/money";

/** Estoque de linhas e ativação (D26) — substitui a planilha de controle. */

const COST_KEY = "custo_linha_gestor_cents";
const DEFAULT_COST_CENTS = 3000;

export async function getLineCostCents(): Promise<number> {
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${COST_KEY}`;
  const n = Number(row?.value);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_COST_CENTS;
}

export async function setLineCostCents(staff: Staff, cents: number): Promise<void> {
  const before = await getLineCostCents();
  await sql()`
    insert into public.app_settings (key, value, updated_by, updated_at)
    values (${COST_KEY}, ${sql().json(cents)}, ${staff.id}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'alterar_valor_gestor', 'app_settings', ${COST_KEY}, ${sql().json({ de: before, para: cents })})`;
}

export type LineRow = {
  id: string;
  status: string;
  customer: string | null;
  vivoLogin: string | null;
  msisdn: string;
  iccid: string | null;
  smartDados: string | null;
  planoPj: string | null;
  activatedAt: Date | null;
  salePriceCents: number | null;
  costCents: number | null;
  dueDate: string | null;
  paymentMethod: string | null;
  orderId: string | null;
  orderCode: string | null;
  /** Pedido ainda em aberto (não cancelado/expirado) — "Liberar para venda" cancela antes. */
  orderOpen: boolean;
  sheetPending: boolean;
  sheetError: string | null;
  sheetSyncedAt: Date | null;
  updatedAt: Date | null;
  sheetRow: number | null;
  sheetGid: number | null;
  sheetTab: string | null;
};

export async function listLines(filter: { status?: string; q?: string }): Promise<LineRow[]> {
  const status = filter.status || null;
  const q = filter.q?.trim() ? `%${filter.q.trim()}%` : null;
  // "(87) 98106-4314" ou "98106 4314" também acham o número
  const dig = (filter.q ?? "").replace(/\D/g, "");
  const qd = dig.length >= 3 ? `%${dig}%` : null;
  const rows = await sql()<
    {
      id: string; status: string; customer: string | null; vivo_login: string | null; msisdn: string; iccid: string | null;
      smart_dados: string | null; plano_pj: string | null; activated_at: Date | null; sale_price_cents: number | null;
      cost_cents: number | null; due_date: string | null; payment_method: string | null; order_id: string | null; code: string | null;
      order_open: boolean; sheet_pending: boolean; sheet_error: string | null; sheet_row: number | null; sheet_gid: number | null; sheet_tab: string | null;
      sheet_synced_at: Date | null; updated_at: Date | null;
    }[]
  >`
    select l.id, l.status::text, coalesce(c.full_name, l.legacy_customer_name) as customer, l.vivo_login, l.msisdn, l.iccid,
           l.smart_dados, l.plano_pj, l.activated_at, l.sale_price_cents, l.cost_cents,
           coalesce(s.next_due_date, l.legacy_due_date)::text as due_date, l.payment_method, l.order_id, o.code,
           (o.id is not null and o.status not in ('cancelado', 'cancelado_reembolso', 'expirado')) as order_open,
           l.sheet_pending, l.sheet_error, l.sheet_row, l.sheet_gid, l.sheet_tab, l.sheet_synced_at, l.updated_at
    from public.lines l
    left join public.orders o on o.id = l.order_id
    left join public.customers c on c.id = o.customer_id
    left join public.subscriptions s on s.order_id = o.id
    where (${status}::text is null or l.status::text = ${status})
      and (${q}::text is null or l.msisdn ilike ${q} or l.iccid ilike ${q} or (${qd}::text is not null and l.msisdn like ${qd})
           or coalesce(c.full_name, l.legacy_customer_name, '') ilike ${q} or coalesce(o.code, '') ilike ${q})
    -- Mesma ordem da planilha do gestor; o que não está nela (ex.: cadastrado à mão) vem no fim
    order by l.sheet_tab nulls last, l.sheet_row nulls last, (l.status = 'disponivel') desc, l.activated_at desc nulls last, l.msisdn
    limit 500`;
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    customer: r.customer,
    vivoLogin: r.vivo_login,
    msisdn: r.msisdn,
    iccid: r.iccid,
    smartDados: r.smart_dados,
    planoPj: r.plano_pj,
    activatedAt: r.activated_at,
    salePriceCents: r.sale_price_cents,
    costCents: r.cost_cents,
    dueDate: r.due_date,
    paymentMethod: r.payment_method,
    orderId: r.order_id,
    orderCode: r.code ? shortOrderNumber(r.code) : null,
    orderOpen: r.order_open,
    sheetPending: r.sheet_pending,
    sheetError: r.sheet_error,
    sheetSyncedAt: r.sheet_synced_at,
    updatedAt: r.updated_at,
    sheetRow: r.sheet_row,
    sheetGid: r.sheet_gid,
    sheetTab: r.sheet_tab,
  }));
}

export async function lineCounts() {
  const rows = await sql()<{ status: string; n: number }[]>`select status::text, count(*)::int as n from public.lines group by status`;
  return Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
}

/** Totais do topo da tela Linhas: o que as linhas ativas vendem por mês e o custo do gestor. */
export async function lineTotals() {
  const [r] = await sql()<{ venda: number; custo: number; com_valor: number }[]>`
    select coalesce(sum(sale_price_cents), 0)::int as venda, coalesce(sum(cost_cents), 0)::int as custo,
           count(*) filter (where sale_price_cents is not null)::int as com_valor
    from public.lines where status in ('ativa', 'suspensa', 'suspensao_pendente', 'reativacao_pendente')`;
  return r!;
}

export async function addAvailableNumbers(staff: Staff, rows: NewNumberRow[]): Promise<{ added: number; duplicated: string[] }> {
  let added = 0;
  const duplicated: string[] = [];
  for (const r of rows) {
    const res = await sql()`
      insert into public.lines (msisdn, status, vivo_login, plano_pj)
      values (${r.msisdn}, 'disponivel', ${r.vivoLogin}, ${r.planoPj})
      on conflict (msisdn) do nothing
      returning id`;
    if (res.length) added++;
    else duplicated.push(r.msisdn);
  }
  await sql()`
    insert into public.audit_log (actor_id, action, entity, metadata)
    values (${staff.id}, 'adicionar_numeros_estoque', 'lines', ${sql().json({ adicionados: added, repetidos: duplicated.length })})`;
  return { added, duplicated };
}

export async function availableNumbers() {
  return sql()<{ id: string; msisdn: string; plano_pj: string | null; vivo_login: string | null }[]>`
    select id, msisdn, plano_pj, vivo_login from public.lines
    where status = 'disponivel' and order_id is null
    order by msisdn`;
}

/**
 * Linhas que já estão na planilha com o nome deste cliente, mas sem pedido ligado (a equipe ativou
 * na Vivo e preencheu a planilha à mão). Aparecem primeiro no "Ativar linha" para ligar o pedido.
 */
export async function sheetLinesForCustomer(customerName: string) {
  const rows = await sql()<{ id: string; msisdn: string; name: string; sheet_row: number | null }[]>`
    select id, msisdn, legacy_customer_name as name, sheet_row from public.lines
    where order_id is null and legacy_customer_name is not null and status not in ('disponivel', 'cancelada')`;
  return rows.filter((r) => sameCustomerName(r.name, customerName));
}

/** Valores que o sistema já sabe para preencher a ativação (o dono só confere e digita o ICCID). */
export async function activationDefaults(orderId: string) {
  const [o] = await sql()<
    {
      status: string; sim_type: string; full_name: string; plan: { dataBaseGb: number; dataBonusGb: number; name: string };
      monthly_price_cents: number; next_due_date: string | null; billing_type: string | null; iccid_enc: Uint8Array | null; eid_enc: Uint8Array | null; line_id: string | null;
    }[]
  >`
    select o.status::text, o.sim_type::text, c.full_name, o.plan_snapshot as plan, o.monthly_price_cents,
           s.next_due_date::text as next_due_date, s.billing_type::text as billing_type, d.iccid_encrypted as iccid_enc, d.eid_encrypted as eid_enc,
           (select id from public.lines where order_id = o.id) as line_id
    from public.orders o
    join public.customers c on c.id = o.customer_id
    left join public.subscriptions s on s.order_id = o.id
    left join public.device_info d on d.order_id = o.id
    where o.id = ${orderId}`;
  if (!o) return null;
  return {
    status: o.status,
    alreadyActivated: Boolean(o.line_id),
    customer: o.full_name,
    planName: o.plan.name,
    smartDados: smartDadosText(o.plan.dataBaseGb, o.plan.dataBonusGb),
    salePriceCents: o.monthly_price_cents,
    costCents: await getLineCostCents(),
    nextDueDate: o.next_due_date,
    paymentMethod: paymentMethodText(o.billing_type),
    simType: o.sim_type as "esim" | "physical",
    // Já vem preenchido com o que o cliente mandou (o dono confere): chip físico → ICCID da
    // embalagem; eSIM → EID do aparelho (é ele que vai na coluna "ICCID" da planilha no eSIM)
    iccidSuggestion:
      o.sim_type === "physical"
        ? o.iccid_enc ? decryptField(o.iccid_enc, env().FIELD_ENCRYPTION_KEY) : ""
        : o.eid_enc ? decryptField(o.eid_enc, env().FIELD_ENCRYPTION_KEY) : "",
  };
}

/** Coluna "ICCID" da planilha: ICCID do chip físico (18 a 22 números) ou EID do eSIM (32 números). */
export function isChipNumber(v: string): boolean {
  return /^(\d{18,22}|\d{32})$/.test(v.replace(/\s/g, ""));
}

export type ActivateInput = { lineId: string; iccid: string; smartDados: string; salePriceCents: number; costCents: number };

/** Ativação: vincula o número do estoque ao pedido e preenche as colunas da "planilha". */
export async function activateOrder(staff: Staff, orderId: string, input: ActivateInput): Promise<{ ok: boolean; message: string }> {
  const iccid = input.iccid.replace(/\s/g, "");
  if (!isChipNumber(iccid)) return { ok: false, message: "Número inválido: ICCID do chip (18 a 22 números) ou EID do eSIM (32 números)." };
  const defaults = await activationDefaults(orderId);
  if (!defaults) return { ok: false, message: "Pedido não encontrado." };

  return withActor({ type: "staff", id: staff.id, reason: "linha ativada na Vivo" }, async (tx) => {
    const [order] = await tx<{ status: string }[]>`select status::text from public.orders where id = ${orderId} for update`;
    if (!order || !["pronto_para_ativacao", "em_ativacao"].includes(order.status)) {
      return { ok: false, message: "O pedido não está pronto para ativação." };
    }
    const [line] = await tx<{ id: string; status: string; name: string | null }[]>`
      select id, status::text, legacy_customer_name as name from public.lines
      where id = ${input.lineId} and order_id is null and status <> 'cancelada' for update`;
    // Número do estoque, ou linha já preenchida na planilha com o nome deste cliente
    const ok = line && (line.status === "disponivel" || (line.name && sameCustomerName(line.name, defaults.customer)));
    if (!line || !ok) return { ok: false, message: "Esse número não está mais disponível. Escolha outro." };

    // Só os campos da VENDA são preenchidos. O que já veio cadastrado com o número
    // (login Vivo, número, plano PJ, forma de pagamento) nunca é alterado aqui.
    await tx`
      update public.lines
      set order_id = ${orderId}, status = 'ativa', legacy_customer_name = null, iccid = ${iccid}, smart_dados = ${input.smartDados},
          sale_price_cents = ${input.salePriceCents}, cost_cents = ${input.costCents},
          payment_method = coalesce(payment_method, ${defaults.paymentMethod}),
          activated_by = ${staff.id}, activated_at = now(), sheet_pending = true, sheet_error = null
      where id = ${line.id}`;
    await tx`update public.orders set status = 'ativado', assigned_to = ${staff.id} where id = ${orderId}`;
    await tx`
      insert into public.notifications (order_id, customer_id, channel, template, dedupe_key)
      select o.id, o.customer_id, 'email', 'linha_ativada', ${`linha_ativada:${orderId}:${line.id}`}
      from public.orders o where o.id = ${orderId}
      on conflict (dedupe_key) do nothing`;
    return { ok: true, message: "Linha ativada! O cliente será avisado." };
  });
}

/**
 * "Trocar número" (D67): ativou no número errado. Passa a venda (pedido, ICCID, valores, datas)
 * para o número certo e devolve o errado ao estoque — o pedido continua ativo e a cobrança do
 * Asaas não muda. Na planilha, o número errado vira Disponível e o certo recebe o cliente.
 */
export async function swapOrderLine(
  staff: Staff,
  orderId: string,
  newLineId: string,
  opts: { motivo: string; avisarCliente: boolean; sheetOn: boolean },
): Promise<{ ok: boolean; message: string }> {
  const reason = opts.motivo.trim();
  if (reason.length < 3) return { ok: false, message: "Escreva o motivo (ex.: ativei no número errado)." };
  const defaults = await activationDefaults(orderId);
  if (!defaults) return { ok: false, message: "Pedido não encontrado." };
  return withActor({ type: "staff", id: staff.id, reason: `número trocado: ${reason}` }, async (tx) => {
    const [order] = await tx<{ status: string; code: string }[]>`select status::text, code from public.orders where id = ${orderId} for update`;
    if (order?.status !== "ativado") return { ok: false, message: "Só dá para trocar o número de pedido ativado." };
    const [old] = await tx<{ id: string; status: string; msisdn: string }[]>`
      select id, status::text, msisdn from public.lines where order_id = ${orderId} for update`;
    if (!old) return { ok: false, message: "Este pedido não tem número ligado. Use “Ativar linha”." };
    if (old.id === newLineId) return { ok: false, message: "Esse já é o número do pedido." };
    const [nova] = await tx<{ id: string; status: string; name: string | null; msisdn: string }[]>`
      select id, status::text, legacy_customer_name as name, msisdn from public.lines
      where id = ${newLineId} and order_id is null and status <> 'cancelada' for update`;
    const ok = nova && (nova.status === "disponivel" || (nova.name && sameCustomerName(nova.name, defaults.customer)));
    if (!nova || !ok) return { ok: false, message: "Esse número não está mais disponível. Escolha outro." };

    // 1) tira a venda do número errado (guardando os dados para passar ao certo)
    const [v] = await tx<{
      iccid: string | null; smart_dados: string | null; sale_price_cents: number | null; cost_cents: number | null;
      activated_at: Date | null; activated_by: string | null; payment_method: string | null; asaas_customer_id: string | null;
      legacy_due_date: string | null; esim_qr_path: string | null;
    }[]>`
      select iccid, smart_dados, sale_price_cents, cost_cents, activated_at, activated_by, payment_method, asaas_customer_id,
             legacy_due_date::text as legacy_due_date, esim_qr_path
      from public.lines where id = ${old.id}`;
    await tx`
      update public.lines
      set status = 'disponivel', order_id = null, legacy_customer_name = null, iccid = null, smart_dados = null,
          activated_at = null, sale_price_cents = null, cost_cents = null, legacy_due_date = null, asaas_customer_id = null,
          activated_by = null, suspended_at = null, reactivated_at = null, suspension_requested_at = null, reactivation_requested_at = null,
          cancellation_requested_at = null, cancellation_reason = null, cancelled_by = null, cancelled_at = null, vivo_protocol = null, esim_qr_path = null,
          sheet_pending = ${opts.sheetOn}, sheet_overwrite = false, sheet_error = null
      where id = ${old.id}`;
    // 2) passa para o número certo (login, plano PJ e o que veio com o número não mudam)
    await tx`
      update public.lines
      set order_id = ${orderId}, status = ${old.status}::public.line_status, legacy_customer_name = null,
          iccid = ${v!.iccid}, smart_dados = ${v!.smart_dados}, sale_price_cents = ${v!.sale_price_cents}, cost_cents = ${v!.cost_cents},
          activated_at = ${v!.activated_at}, activated_by = ${v!.activated_by}, payment_method = coalesce(payment_method, ${v!.payment_method}),
          asaas_customer_id = ${v!.asaas_customer_id}, legacy_due_date = ${v!.legacy_due_date}::date, esim_qr_path = ${v!.esim_qr_path},
          sheet_pending = ${opts.sheetOn}, sheet_overwrite = false, sheet_error = null
      where id = ${nova.id}`;
    if (opts.avisarCliente) {
      await tx`
        insert into public.notifications (order_id, customer_id, channel, template, dedupe_key)
        select o.id, o.customer_id, 'email', 'linha_ativada', ${`linha_ativada:${orderId}:${nova.id}`}
        from public.orders o where o.id = ${orderId}
        on conflict (dedupe_key) do nothing`;
    }
    await tx`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, 'trocar_numero', 'orders', ${orderId},
              ${tx.json({ motivo: reason, linha_antiga: old.id, linha_nova: nova.id, cliente_avisado: opts.avisarCliente })})`;
    return {
      ok: true,
      message: [
        `Número trocado: o pedido agora está no ${formatMsisdn(nova.msisdn)} e o ${formatMsisdn(old.msisdn)} voltou para Disponível.`,
        opts.sheetOn ? "A planilha está sendo arrumada." : null,
        opts.avisarCliente ? "O cliente vai receber um e-mail com o número certo." : null,
      ].filter(Boolean).join(" "),
    };
  });
}

/** Linha ligada a um pedido (card "Linha" no pedido). */
export async function lineForOrder(orderId: string) {
  const [l] = await sql()<{
    id: string; msisdn: string; iccid: string | null; status: string; activated_at: Date | null;
    sheet_pending: boolean; sheet_error: string | null; sheet_synced_at: Date | null; updated_at: Date | null;
  }[]>`
    select id, msisdn, iccid, status::text, activated_at, sheet_pending, sheet_error, sheet_synced_at, updated_at
    from public.lines where order_id = ${orderId}`;
  return l ?? null;
}

export async function linesCsv(): Promise<string> {
  const { csvCell, formatMsisdn } = await import("@/lib/domain/lines");
  const rows = await listLines({});
  const money = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
  const date = (d: Date | string | null) => {
    if (!d) return "";
    const iso = typeof d === "string" ? d : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
    const [y, m, day] = iso.slice(0, 10).split("-");
    return `${day}/${m}/${y}`;
  };
  const header = ["Linha na planilha", "Cliente Ativos", "Loguin Vivo Gestão", "Número", "ICCID Atual", "Smart-Dados", "Plano PJ", "Ativação", "Venda Final", "Valor", "Vencimento", "Forma de Pagamento", "Situação", "Pedido"];
  const lines = rows.map((r) =>
    [
      r.sheetRow,
      r.status === "disponivel" ? "Disponível" : r.customer,
      r.vivoLogin,
      formatMsisdn(r.msisdn).replace(/\D/g, ""),
      r.iccid,
      r.smartDados,
      r.planoPj,
      date(r.activatedAt),
      money(r.salePriceCents),
      money(r.costCents),
      date(r.dueDate),
      r.paymentMethod,
      r.status,
      r.orderCode,
    ].map(csvCell).join(";"),
  );
  // BOM para o Excel abrir acentos corretamente
  return "﻿" + [header.map(csvCell).join(";"), ...lines].join("\r\n");
}

// ------------------------------------------------------------------ editar linha (painel)

export type LineDetail = {
  id: string;
  msisdn: string;
  status: string;
  orderId: string | null;
  orderCode: string | null;
  customer: string | null;
  vivoLogin: string | null;
  planoPj: string | null;
  paymentMethod: string | null;
  iccid: string | null;
  smartDados: string | null;
  activatedOn: string | null; // YYYY-MM-DD (São Paulo)
  salePriceCents: number | null;
  costCents: number | null;
  dueDate: string | null; // YYYY-MM-DD
  notes: string | null;
  sheetRow: number | null;
  sheetPending: boolean;
  sheetError: string | null;
  sheetSyncedAt: Date | null;
  updatedAt: Date | null;
};

export async function getLine(id: string): Promise<LineDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [r] = await sql()<{
    id: string; msisdn: string; status: string; order_id: string | null; code: string | null; customer: string | null;
    vivo_login: string | null; plano_pj: string | null; payment_method: string | null; iccid: string | null; smart_dados: string | null;
    activated_on: string | null; sale_price_cents: number | null; cost_cents: number | null; due: string | null; notes: string | null;
    sheet_row: number | null; sheet_pending: boolean; sheet_error: string | null; sheet_synced_at: Date | null; updated_at: Date | null;
  }[]>`
    select l.id, l.msisdn, l.status::text, l.order_id, o.code, coalesce(c.full_name, l.legacy_customer_name) as customer,
           l.vivo_login, l.plano_pj, l.payment_method, l.iccid, l.smart_dados,
           (l.activated_at at time zone 'America/Sao_Paulo')::date::text as activated_on,
           l.sale_price_cents, l.cost_cents, coalesce(s.next_due_date, l.legacy_due_date)::text as due, l.notes, l.sheet_row,
           l.sheet_pending, l.sheet_error, l.sheet_synced_at, l.updated_at
    from public.lines l
    left join public.orders o on o.id = l.order_id
    left join public.customers c on c.id = o.customer_id
    left join public.subscriptions s on s.order_id = o.id
    where l.id = ${id}`;
  if (!r) return null;
  return {
    id: r.id, msisdn: r.msisdn, status: r.status, orderId: r.order_id, orderCode: r.code ? shortOrderNumber(r.code) : null, customer: r.customer,
    vivoLogin: r.vivo_login, planoPj: r.plano_pj, paymentMethod: r.payment_method, iccid: r.iccid, smartDados: r.smart_dados,
    activatedOn: r.activated_on, salePriceCents: r.sale_price_cents, costCents: r.cost_cents, dueDate: r.due, notes: r.notes,
    sheetRow: r.sheet_row, sheetPending: r.sheet_pending, sheetError: r.sheet_error,
    sheetSyncedAt: r.sheet_synced_at, updatedAt: r.updated_at,
  };
}

export type LineEdit = {
  customer: string | null; // só linhas antigas (sem pedido): o nome do cliente do site vem do cadastro
  iccid: string | null;
  smartDados: string | null;
  activatedOn: string | null;
  salePriceCents: number | null;
  costCents: number | null;
  dueDate: string | null; // só linhas antigas: nas do site o vencimento vem da assinatura do Asaas
  notes: string | null;
};

/**
 * Correção feita pela equipe. Com a planilha ligada, a correção também vai para a planilha
 * (Cliente, ICCID, Smart-Dados, Ativação, Venda final, Valor, Vencimento), passando por cima do
 * que estiver lá. Login, Número, Plano PJ e Forma de pagamento são do gestor (só na planilha).
 */
export async function updateLine(staff: Staff, id: string, e: LineEdit, writeToSheet: boolean): Promise<{ ok: boolean; message: string }> {
  const cur = await getLine(id);
  if (!cur) return { ok: false, message: "Linha não encontrada." };
  if (cur.status === "disponivel") return { ok: false, message: "Número disponível: para vender, use “Ativar linha” no pedido." };
  if (e.iccid && !isChipNumber(e.iccid)) return { ok: false, message: "Número inválido: ICCID (18 a 22 números) ou EID do eSIM (32 números)." };
  const legacy = !cur.orderId;
  if (legacy && !e.customer?.trim()) return { ok: false, message: "Informe o nome do cliente." };

  const changed: string[] = [];
  const diff = (name: string, a: unknown, b: unknown) => { if ((a ?? null) !== (b ?? null)) changed.push(name); };
  if (legacy) diff("cliente", cur.customer, e.customer?.trim());
  diff("iccid", cur.iccid, e.iccid);
  diff("smart_dados", cur.smartDados, e.smartDados);
  diff("ativacao", cur.activatedOn, e.activatedOn);
  diff("venda_final", cur.salePriceCents, e.salePriceCents);
  diff("valor_gestor", cur.costCents, e.costCents);
  if (legacy) diff("vencimento", cur.dueDate, e.dueDate);
  diff("observacoes", cur.notes, e.notes);
  if (!changed.length) return { ok: true, message: "Nada mudou." };
  const sheetFields = changed.filter((c) => c !== "observacoes");

  await withActor({ type: "staff", id: staff.id, reason: "linha corrigida no painel" }, async (tx) => {
    await tx`
      update public.lines
      set legacy_customer_name = case when order_id is null then ${e.customer?.trim() ?? null} else legacy_customer_name end,
          legacy_due_date = case when order_id is null then ${e.dueDate}::date else legacy_due_date end,
          iccid = ${e.iccid}, smart_dados = ${e.smartDados},
          activated_at = ${e.activatedOn ? `${e.activatedOn} 12:00:00-03` : null},
          sale_price_cents = ${e.salePriceCents}, cost_cents = ${e.costCents}, notes = ${e.notes},
          sheet_pending = sheet_pending or ${writeToSheet && sheetFields.length > 0},
          sheet_overwrite = sheet_overwrite or ${writeToSheet && sheetFields.length > 0},
          sheet_error = case when ${writeToSheet && sheetFields.length > 0} then null else sheet_error end
      where id = ${id}`;
    // Só os nomes dos campos (sem valores: ICCID não vai para o histórico)
    await tx`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, 'editar_linha', 'lines', ${id}, ${tx.json({ campos: changed })})`;
  });
  return {
    ok: true,
    message: writeToSheet && sheetFields.length ? "Salvo. A planilha do gestor está sendo atualizada." : "Salvo.",
  };
}

// ------------------------------------------------------------------ liberar para venda (D61)

const CLOSED_ORDER = ["cancelado", "cancelado_reembolso", "expirado"];

/** O que a janela "Liberar para venda" precisa mostrar antes de confirmar. */
export async function releaseInfo(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [r] = await sql()<{ status: string; order_id: string | null; order_status: string | null; code: string | null }[]>`
    select l.status::text, l.order_id, o.status::text as order_status, o.code
    from public.lines l left join public.orders o on o.id = l.order_id where l.id = ${id}`;
  return r ?? null;
}

/**
 * "Liberar para venda" (D61): o cliente deixou de pagar (ou cancelou) e o número vai ser vendido
 * para outra pessoa. A linha volta a "Disponível" no painel e, com a planilha ligada, a linha da
 * planilha fica no jeito para a próxima ativação: Cliente = "Disponível", colunas da venda
 * (ICCID, Smart-Dados, Ativação, Venda final, Valor, Vencimento) apagadas e a formatação igual à
 * dos outros números disponíveis. Login, Número, Plano PJ e Forma de pagamento não mudam.
 * Se o número ainda estiver num pedido em aberto, o pedido é cancelado antes (para de cobrar).
 */
export async function releaseLine(
  staff: Staff,
  id: string,
  motivo: string,
  writeToSheet: boolean,
  cancelarPedido = false,
): Promise<{ ok: boolean; message: string }> {
  const reason = motivo.trim();
  if (reason.length < 3) return { ok: false, message: "Escreva o motivo (ex.: cliente parou de pagar desde outubro)." };
  const info = await releaseInfo(id);
  if (!info) return { ok: false, message: "Linha não encontrada." };
  if (info.status === "disponivel") return { ok: false, message: "Este número já está disponível para venda." };

  let pedidoCancelado = false;
  if (info.order_id && info.order_status && !CLOSED_ORDER.includes(info.order_status)) {
    // Pedido de cliente ainda ativo: só cancela se a pessoa confirmar que o cliente cancelou (D67).
    // Ativou no número errado? O certo é "Trocar número" no pedido.
    if (!cancelarPedido) {
      return {
        ok: false,
        message: `Este número está ligado ao pedido ${info.code ? shortOrderNumber(info.code) : ""}, que ainda está ativo. Ativou no número errado? Abra o pedido e use “Trocar número”. Se o cliente cancelou mesmo, marque a caixa de confirmação.`,
      };
    }
    const { closeOrder } = await import("./pedido-acoes");
    const r = await closeOrder(staff, info.order_id, "cancelado", `número liberado para venda: ${reason}`);
    if (!r.ok) return r;
    pedidoCancelado = true;
  }

  await withActor({ type: "staff", id: staff.id, reason: `número liberado para venda: ${reason}` }, async (tx) => {
    await tx`
      update public.lines
      set status = 'disponivel', order_id = null, legacy_customer_name = null, iccid = null, smart_dados = null,
          activated_at = null, sale_price_cents = null, cost_cents = null, legacy_due_date = null, asaas_customer_id = null,
          activated_by = null, suspended_at = null, reactivated_at = null, suspension_requested_at = null, reactivation_requested_at = null,
          cancellation_requested_at = null, cancellation_reason = null, cancelled_by = null, cancelled_at = null, vivo_protocol = null, esim_qr_path = null,
          sheet_pending = ${writeToSheet}, sheet_overwrite = false, sheet_error = null
      where id = ${id}`;
    // Sem o nome do cliente nem dados do chip no registro: só o pedido (se tinha) e o motivo
    await tx`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, 'liberar_linha', 'lines', ${id},
              ${tx.json({ motivo: reason, pedido: info.code, pedido_cancelado: pedidoCancelado })})`;
  });
  return {
    ok: true,
    message: [
      pedidoCancelado ? `O pedido ${shortOrderNumber(info.code!)} foi cancelado (não cobra mais).` : null,
      "O número voltou para Disponível e já aparece no “Ativar linha”.",
      writeToSheet ? "A planilha está sendo arrumada (Disponível e colunas da venda limpas)." : null,
    ].filter(Boolean).join(" "),
  };
}
