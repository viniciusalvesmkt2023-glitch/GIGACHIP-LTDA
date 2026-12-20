import "server-only";
import { decryptField } from "./crypto";
import { sql } from "./db";
import { env } from "./env";
import type { Staff } from "./staff-auth";

/** Consultas do painel. Toda função recebe a equipe logada; dados sensíveis só via `revealSensitive` (auditado). */

export const STATUS_LABEL: Record<string, string> = {
  rascunho: "Rascunho",
  aguardando_pagamento: "Aguardando pagamento",
  em_andamento: "Em andamento",
  pronto_para_ativacao: "Pronto para ativação",
  em_ativacao: "Em ativação",
  ativado: "Ativado",
  pendencia: "Pendência",
  expirado: "Expirado",
  cancelado: "Cancelado",
  cancelado_reembolso: "Cancelado (reembolso)",
};

export async function dashboardCounts(staff: Staff) {
  void staff; // exige chamador autenticado (requireStaff)
  const rows = await sql()<{ status: string; n: number }[]>`
    select status::text, count(*)::int as n from public.orders group by status`;
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
  const [extra] = await sql()<{
    identity_review: number; revenue_cents: number; paid: number;
    revenue_month_cents: number; activated_month: number; new_orders_today: number;
  }[]>`
    select
      (select count(*)::int from public.orders where identity_status = 'in_review') as identity_review,
      (select coalesce(sum(amount_cents), 0)::int from public.payments where status in ('confirmed', 'received')) as revenue_cents,
      (select count(*)::int from public.payments where status in ('confirmed', 'received')) as paid,
      -- mês e dia no horário de São Paulo
      (select coalesce(sum(amount_cents), 0)::int from public.payments
        where status in ('confirmed', 'received')
          and paid_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as revenue_month_cents,
      (select count(*)::int from public.orders
        where activated_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as activated_month,
      (select count(*)::int from public.orders
        where created_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo') as new_orders_today`;
  return { byStatus, ...extra };
}

export type OrderListItem = {
  id: string;
  code: string;
  status: string;
  customerName: string;
  planName: string;
  simType: string;
  identityStatus: string;
  contractStatus: string;
  deviceStatus: string;
  createdAt: Date;
  /** Desde quando está nesta etapa (pronto, pago, ativado ou criado). */
  since: Date;
  watchTvStatus: string | null;
  /** Mensalidade (linha + Watch TV, se não cancelada). */
  monthlyCents: number;
};

/**
 * Abas da tela Pedidos (D69 — regra em `lib/domain/order-views.ts`, aqui em SQL).
 * abertos / esperando (+5 dias com o cliente) / aguardando (Pix há +24 h) / arquivo / ativados (+7 dias).
 */
export const ORDER_VIEWS = ["abertos", "esperando", "aguardando", "arquivo"] as const;
export type OrderView = (typeof ORDER_VIEWS)[number];

const ORDERS_WITH_BUCKET = `
  select o.*, case
    when o.status in ('expirado', 'cancelado', 'cancelado_reembolso', 'rascunho') then 'arquivo'
    when o.status = 'aguardando_pagamento' then
      case when o.created_at < now() - interval '24 hours' then 'aguardando' else 'abertos' end
    when o.status = 'pronto_para_ativacao' then
      case when coalesce(o.ready_at, o.created_at) < now() - interval '5 days' then 'esperando' else 'abertos' end
    when o.status = 'em_andamento' then
      case when coalesce(o.paid_at, o.created_at) < now() - interval '5 days' then 'esperando' else 'abertos' end
    when o.status = 'ativado' then
      case when coalesce(o.activated_at, o.created_at) < now() - interval '7 days' then 'ativados' else 'abertos' end
    else 'abertos' end as bucket
  from public.orders o`;

export async function listOrders(staff: Staff, filter: { status?: string; q?: string; identityReview?: boolean; view?: OrderView | null }) {
  void staff;
  const status = filter.status && STATUS_LABEL[filter.status] ? filter.status : null;
  const view = filter.view ?? null;
  const q = filter.q?.trim() || null;
  // "8" ou "#8" → só o pedido de número 8 (fim do código GC-AAAA-00008)
  const numero = q && /^#?\d{1,7}$/.test(q) ? String(Number(q.replace("#", ""))) : null;
  const db = sql();
  const rows = await db<
    {
      id: string; code: string; status: string; full_name: string; plan_name: string; sim_type: string;
      identity_status: string; contract_status: string; device_status: string; created_at: Date;
      watch_tv_status: string | null; monthly_price_cents: number; watch_tv_cents: number | null;
      since: Date;
    }[]
  >`
    select o.id, o.code, o.status::text, c.full_name, o.plan_snapshot->>'name' as plan_name, o.sim_type::text,
           o.identity_status::text, o.contract_status::text, o.device_status::text, o.created_at, o.watch_tv_status,
           o.monthly_price_cents, o.watch_tv_cents,
           case o.status::text when 'pronto_para_ativacao' then coalesce(o.ready_at, o.created_at)
                               when 'em_andamento' then coalesce(o.paid_at, o.created_at)
                               when 'ativado' then coalesce(o.activated_at, o.created_at)
                               else o.created_at end as since
    from (${db.unsafe(ORDERS_WITH_BUCKET)}) o join public.customers c on c.id = o.customer_id
    where (${status}::text is null or o.status::text = ${status})
      and (${view}::text is null or o.bucket = ${view})
      and (${filter.identityReview ?? false} = false or o.identity_status = 'in_review')
      and (${q}::text is null
           or (${numero}::text is not null and ltrim(split_part(o.code, '-', 3), '0') = ${numero})
           or (${numero}::text is null and (o.code ilike ${"%" + (q ?? "") + "%"} or c.full_name ilike ${"%" + (q ?? "") + "%"}
               or c.email::text ilike ${"%" + (q ?? "") + "%"})))
    -- primeiro o que precisa do dono, depois o que está com o cliente, por último os ativados
    order by case o.status::text when 'pronto_para_ativacao' then 0 when 'pendencia' then 1 when 'em_ativacao' then 2
                                 when 'em_andamento' then 3 when 'aguardando_pagamento' then 4 else 5 end,
             o.created_at desc
    limit 200`;
  return rows.map<OrderListItem>((r) => ({
    id: r.id,
    code: r.code,
    status: r.status,
    customerName: r.full_name,
    planName: r.plan_name,
    simType: r.sim_type,
    identityStatus: r.identity_status,
    contractStatus: r.contract_status,
    deviceStatus: r.device_status,
    createdAt: r.created_at,
    since: r.since,
    watchTvStatus: r.watch_tv_status,
    monthlyCents: r.monthly_price_cents + (r.watch_tv_status && r.watch_tv_status !== "cancelado" ? (r.watch_tv_cents ?? 0) : 0),
  }));
}

export async function getOrderDetail(staff: Staff, orderId: string) {
  void staff;
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  // Pedido e histórico ao mesmo tempo
  const [[o], events] = await Promise.all([
    sql()<
    {
      id: string; code: string; status: string; payment_status: string; identity_status: string;
      contract_status: string; device_status: string; problem_reason: string | null; sim_type: string;
      plan_name: string; monthly_price_cents: number; created_at: Date; paid_at: Date | null; ready_at: Date | null;
      watch_tv_cents: number | null; watch_tv_status: "pendente" | "ativo" | "cancelado" | null;
      watch_tv_activated_at: Date | null; watch_tv_cancelled_at: Date | null;
      full_name: string; email: string; phone_e164: string; birth_date: string; cpf_last_digits: string;
      imei_last4: string | null; checksum_warnings: string[] | null; has_device: boolean; has_print: boolean; device_source: string | null;
    }[]
  >`
    select o.id, o.code, o.status::text, o.payment_status::text, o.identity_status::text, o.contract_status::text,
           o.device_status::text, o.problem_reason, o.sim_type::text, o.plan_snapshot->>'name' as plan_name,
           o.monthly_price_cents, o.created_at, o.paid_at, o.ready_at,
           o.watch_tv_cents, o.watch_tv_status, o.watch_tv_activated_at, o.watch_tv_cancelled_at,
           c.full_name, c.email::text as email, c.phone_e164, c.birth_date::text as birth_date, c.cpf_last_digits,
           d.imei_last4, d.checksum_warnings, (d.id is not null) as has_device, d.source as device_source,
           exists (select 1 from public.device_screenshots ds where ds.order_id = o.id) as has_print
    from public.orders o
    join public.customers c on c.id = o.customer_id
    left join public.device_info d on d.order_id = o.id
    where o.id = ${orderId}`,
    sql()<{ field: string; from_value: string | null; to_value: string | null; actor_type: string; reason: string | null; created_at: Date }[]>`
      select field, from_value, to_value, actor_type::text, reason, created_at
      from public.order_events where order_id = ${orderId} order by id desc limit 50`,
  ]);
  if (!o) return null;
  return { ...o, cpfMasked: `***.***.***-${o.cpf_last_digits}`, events };
}

export type SensitiveField = "cpf" | "imei" | "eid" | "iccid";

/** Mostra um dado sensível completo — sempre registrado na auditoria. */
export async function revealSensitive(staff: Staff, orderId: string, field: SensitiveField, ip: string | null): Promise<string | null> {
  const key = env().FIELD_ENCRYPTION_KEY;
  const [row] = await sql()<{ cpf: Uint8Array; imei: Uint8Array | null; eid: Uint8Array | null; iccid: Uint8Array | null }[]>`
    select c.cpf_encrypted as cpf, d.imei_encrypted as imei, d.eid_encrypted as eid, d.iccid_encrypted as iccid
    from public.orders o join public.customers c on c.id = o.customer_id
    left join public.device_info d on d.order_id = o.id
    where o.id = ${orderId}`;
  const blob = row?.[field];
  if (!blob) return null;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata, ip)
    values (${staff.id}, ${"revelar_" + field}, 'orders', ${orderId}, '{}'::jsonb, ${ip})`;
  return decryptField(blob, key);
}

/**
 * Números do aparelho/chip já abertos no detalhe do pedido (D60): IMEI e EID (eSIM) ou ICCID (chip).
 * Só para quem pode ver (dono, administrador, ativador); cada abertura fica na auditoria.
 */
export async function deviceNumbers(staff: Staff, orderId: string, ip: string | null): Promise<{ imei: string | null; eid: string | null; iccid: string | null } | null> {
  const key = env().FIELD_ENCRYPTION_KEY;
  const [row] = await sql()<{ imei: Uint8Array | null; eid: Uint8Array | null; iccid: Uint8Array | null }[]>`
    select d.imei_encrypted as imei, d.eid_encrypted as eid, d.iccid_encrypted as iccid
    from public.device_info d where d.order_id = ${orderId}`;
  if (!row) return null;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata, ip)
    values (${staff.id}, 'ver_dados_aparelho', 'orders', ${orderId}, '{}'::jsonb, ${ip})`;
  return {
    imei: row.imei ? decryptField(row.imei, key) : null,
    eid: row.eid ? decryptField(row.eid, key) : null,
    iccid: row.iccid ? decryptField(row.iccid, key) : null,
  };
}

/**
 * Vendas por dia (ou por hora, se for um dia só) no horário de São Paulo, para o gráfico da
 * Visão geral. Receita = pagamentos confirmados no período (1ª mensalidade + renovações);
 * vendas = pedidos novos pagos (1ª mensalidade).
 */
export async function salesSeries(staff: Staff, de: string, ate: string, agrupar: "hora" | "dia") {
  void staff; // exige chamador autenticado (requireStaff)
  return vendasPorPeriodo(de, ate, agrupar);
}

/**
 * Mesma série de `salesSeries`, sem exigir a equipe logada: só números, sem dado de cliente.
 * Usada também pelo widget de métricas (/api/metricas, protegido por token).
 */
export async function vendasPorPeriodo(de: string, ate: string, agrupar: "hora" | "dia") {
  const passo = agrupar === "hora" ? "1 hour" : "1 day";
  const rows = await sql()<{ bucket: string; receita_cents: number; vendas: number; renov_cents: number; renovacoes: number }[]>`
    with janela as (
      select (${de}::date)::timestamp as ini, (${ate}::date + 1)::timestamp as fim
    ), baldes as (
      select generate_series(ini, fim - ${passo}::interval, ${passo}::interval) as b from janela
    ), pagos as (
      select date_trunc(${agrupar === "hora" ? "hour" : "day"}, paid_at at time zone 'America/Sao_Paulo') as b,
             amount_cents, is_first_payment
      from public.payments, janela
      where status in ('confirmed', 'received')
        and paid_at >= janela.ini at time zone 'America/Sao_Paulo'
        and paid_at < janela.fim at time zone 'America/Sao_Paulo'
    )
    select to_char(baldes.b, 'YYYY-MM-DD"T"HH24') as bucket,
           coalesce(sum(pagos.amount_cents), 0)::int as receita_cents,
           count(*) filter (where pagos.is_first_payment)::int as vendas,
           coalesce(sum(pagos.amount_cents) filter (where not pagos.is_first_payment), 0)::int as renov_cents,
           count(*) filter (where pagos.is_first_payment = false)::int as renovacoes
    from baldes left join pagos on pagos.b = baldes.b
    group by baldes.b order by baldes.b`;
  return rows.map((r) => ({ bucket: r.bucket, receitaCents: r.receita_cents, vendas: r.vendas, renovCents: r.renov_cents, renovacoes: r.renovacoes }));
}

/** Quantos pedidos em cada status (filtros da lista de pedidos). */
export async function orderStatusCounts(staff: Staff): Promise<Record<string, number>> {
  void staff;
  const db = sql();
  const rows = await db<{ status: string; bucket: string; n: number }[]>`
    select o.status::text, o.bucket, count(*)::int as n from (${db.unsafe(ORDERS_WITH_BUCKET)}) o group by 1, 2`;
  const c: Record<string, number> = { total: 0 };
  const add = (k: string, n: number) => (c[k] = (c[k] ?? 0) + n);
  for (const r of rows) {
    add("total", r.n);
    add(r.bucket === "ativados" ? "ativado_antigo" : r.bucket, r.n);
    // Abas por status: "Prontos para ativar" e "Cliente concluindo" só com os recentes (os parados ficam em "esperando")
    if (r.status === "aguardando_pagamento") continue;
    if (["pronto_para_ativacao", "em_andamento"].includes(r.status) && r.bucket !== "abertos") continue;
    add(r.status, r.n);
  }
  return c;
}

/** Mensalidades do pedido (1ª = venda nova; as seguintes = renovações) — D77. */
export async function orderPayments(orderId: string) {
  const rows = await sql()<{ id: string; due_date: string; amount_cents: number; status: string; paid_at: Date | null; first: boolean }[]>`
    select id, due_date::text, amount_cents, status::text, paid_at, is_first_payment as first
    from public.payments where order_id = ${orderId} and status <> 'cancelled'
    order by due_date, created_at`;
  return rows.map((p, i) => ({ id: p.id, numero: i + 1, dueDate: p.due_date, valor: p.amount_cents, status: p.status, paidAt: p.paid_at, primeira: p.first }));
}
