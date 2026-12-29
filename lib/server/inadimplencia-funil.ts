import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  canSendNow, daysOverdue, fillBody, firstName, MESSAGES, OVERDUE_DISCOUNT, overdueStepDue, sendComponents, stepByKey,
  type FunnelMessage, type VarName,
} from "@/lib/domain/funis";
import { formatMsisdn } from "@/lib/domain/lines";
import { formatBRL } from "@/lib/domain/money";
import { asaas } from "@/lib/integrations/asaas/client";
import { centsToReais } from "@/lib/integrations/asaas/mapping";
import { ehCobrancaMp } from "@/lib/integrations/mercadopago/mapping";
import { sql } from "./db";
import { env } from "./env";
import { MIN_OVERDUE_KEY } from "./inadimplencia";
import { customerRepliedSince, sendFunnelMessage } from "./whatsapp";

/**
 * Funil 6 · Inadimplência (D55): avisos por FATURA vencida (tela Inadimplência), só para clientes do
 * site (celular e aceite de WhatsApp no cadastro) e só cobranças de linha (valor mínimo configurado).
 * Cada aviso sai no seu dia de atraso (1, 3 e 5); o de 5 dias dá 20% (1 vez a cada 12 meses).
 */

const hash = (t: string) => createHash("sha256").update(t).digest("hex");
const todaySp = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const endOfTodaySp = () => new Date(`${todaySp()}T23:59:59-03:00`);
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

type Row = {
  ref: string;
  provider_customer_id: string;
  value_cents: number;
  due_date: string;
  customer_id: string;
  full_name: string;
  phone_e164: string;
  opt_in: boolean;
  msisdn: string | null;
};

async function minCents(): Promise<number> {
  const [r] = await sql()<{ v: number | null }[]>`select (value #>> '{}')::int as v from public.app_settings where key = ${MIN_OVERDUE_KEY}`;
  return r?.v ?? 10000;
}

async function recordOverdue(ref: string, step: string, customerId: string, status: "enviada" | "pulada" | "falhou", reason: string | null, extra: { messageId?: string; linkHash?: string; discountUntil?: Date } = {}) {
  await sql()`
    insert into public.wa_overdue_sends (ref, step_key, customer_id, status, reason, message_id, link_token_hash, discount_until)
    values (${ref}, ${step}, ${customerId}, ${status}, ${reason}, ${extra.messageId ?? null}, ${extra.linkHash ?? null}, ${extra.discountUntil ?? null})
    on conflict (ref, step_key) do nothing`;
}

async function send(step: string, ref: string, r: Row, m: FunnelMessage, values: Partial<Record<VarName, string>>, discountUntil?: Date) {
  const token = m.link ? randomBytes(32).toString("base64url") : null;
  const text = fillBody(m.body, values);
  const res = await sendFunnelMessage({
    customerId: r.customer_id,
    phone: r.phone_e164,
    step,
    templateName: m.name,
    text,
    components: sendComponents(m, values, token),
    fallbackText: token ? `${text}\n\n👉 ${m.link!.text}: ${env().APP_URL.replace(/\/$/, "")}/f/${token}` : text,
    dedupeKey: `inad:${step}:${ref}`,
  });
  if (res.waitTemplate) return "espera";
  if (res.skipped) await recordOverdue(ref, step, r.customer_id, "pulada", res.skipped);
  else if (res.ok) await recordOverdue(ref, step, r.customer_id, "enviada", null, { messageId: res.messageId, linkHash: token ? hash(token) : undefined, discountUntil });
  else await recordOverdue(ref, step, r.customer_id, "falhou", res.message.slice(0, 300), { messageId: res.messageId });
  return res.ok ? "enviada" : "outra";
}

const values = (r: Row, extra: Partial<Record<VarName, string>> = {}): Partial<Record<VarName, string>> => ({
  nome: firstName(r.full_name),
  valor: formatBRL(r.value_cents),
  vencimento: dm(r.due_date),
  numero: r.msisdn ? formatMsisdn(r.msisdn) : "",
  ...extra,
});

/** Rotina (a cada minuto, junto com os outros funis). */
export async function runOverdueFunnel(enabled: { key: string; enabled_at: Date }[]): Promise<{ enviadas: number; puladas: number }> {
  const out = { enviadas: 0, puladas: 0 };
  const on = new Map(enabled.filter((e) => e.key.startsWith("inad_")).map((e) => [e.key, e.enabled_at]));
  if (on.size === 0) return out;
  await revertOverdueDiscounts().catch(() => 0);
  const now = new Date();
  const today = todaySp();
  const min = await minCents();
  const base = (status: "em_aberto" | "pago") => sql()<(Row & { paid_at: Date | null })[]>`
    select op.provider_payment_id as ref, op.provider_customer_id, op.value_cents, op.due_date::text as due_date, op.paid_at,
           c.id as customer_id, c.full_name, c.phone_e164, c.whatsapp_opt_in_at is not null as opt_in,
           (select l.msisdn from public.lines l join public.orders o2 on o2.id = l.order_id
            where o2.customer_id = c.id and l.status <> 'cancelada' order by l.activated_at desc nulls last limit 1) as msisdn
    from public.overdue_payments op
    join lateral (select o.customer_id from public.subscriptions s join public.orders o on o.id = s.order_id
                  where s.provider_customer_id = op.provider_customer_id order by o.created_at desc limit 1) sc on true
    join public.customers c on c.id = sc.customer_id
    where op.status = ${status} and op.value_cents >= ${min}
      and (${status}::text <> 'pago' or op.paid_at > now() - interval '2 days')
    limit 200`;

  // 6.1 · 6.3 · 6.4 — no dia certo de atraso
  if (canSendNow(stepByKey("inad_1d")!, now)) {
    for (const r of await base("em_aberto")) {
      const days = daysOverdue(r.due_date, today);
      for (const [key, d] of [["inad_1d", 1], ["inad_3d", 3], ["inad_5d", 5]] as const) {
        const since = on.get(key);
        if (!since || !overdueStepDue(d, days)) continue;
        // O desconto troca o valor da fatura no Asaas: no cartão (D94) não dá
        if (key === "inad_5d" && ehCobrancaMp(r.ref)) continue;
        const [done] = await sql()`select 1 from public.wa_overdue_sends where ref = ${r.ref} and step_key = ${key}`;
        if (done) continue;
        if (!r.opt_in) {
          await recordOverdue(r.ref, key, r.customer_id, "pulada", "sem aceite de WhatsApp no cadastro");
          out.puladas++;
          continue;
        }
        if (key !== "inad_1d" && (await customerRepliedSince(r.phone_e164, new Date(`${r.due_date}T12:00:00-03:00`)))) {
          await recordOverdue(r.ref, key, r.customer_id, "pulada", "cliente respondeu (atendimento na Conversas)");
          out.puladas++;
          continue;
        }
        if (key === "inad_5d") {
          const [used] = await sql()`
            select 1 from public.wa_overdue_sends
            where customer_id = ${r.customer_id} and step_key = 'inad_5d' and discount_applied_at > now() - make_interval(days => ${OVERDUE_DISCOUNT.onceEveryDays})`;
          if (used) {
            await recordOverdue(r.ref, key, r.customer_id, "pulada", "já usou o desconto de 20% nos últimos 12 meses");
            out.puladas++;
            continue;
          }
          const off = Math.round((r.value_cents * OVERDUE_DISCOUNT.percent) / 100);
          const st = await send(key, r.ref, r, MESSAGES.faturaUltimaChance, values(r, { valor_desconto: formatBRL(r.value_cents - off) }), endOfTodaySp());
          if (st === "enviada") out.enviadas++;
          continue;
        }
        const st = await send(key, r.ref, r, key === "inad_1d" ? MESSAGES.faturaAtrasada : MESSAGES.fatura3dias, values(r));
        if (st === "enviada") out.enviadas++;
      }
    }
  }

  // 6.2 — linha bloqueada (quando o dono clica "Bloqueei na Vivo")
  const blockedSince = on.get("inad_bloqueada");
  if (blockedSince && canSendNow(stepByKey("inad_bloqueada")!, now)) {
    const blocks = await sql()<(Row & { block_id: string })[]>`
      select b.id as block_id, 'block:' || b.id as ref, op.provider_customer_id, op.value_cents, op.due_date::text as due_date,
             c.id as customer_id, c.full_name, c.phone_e164, c.whatsapp_opt_in_at is not null as opt_in,
             (select l.msisdn from public.lines l where l.id = b.line_id) as msisdn
      from public.line_blocks b
      join lateral (select * from public.overdue_payments p where p.provider_customer_id = b.provider_customer_id and p.status = 'em_aberto'
                    order by p.due_date limit 1) op on true
      join lateral (select o.customer_id from public.subscriptions s join public.orders o on o.id = s.order_id
                    where s.provider_customer_id = b.provider_customer_id order by o.created_at desc limit 1) sc on true
      join public.customers c on c.id = sc.customer_id
      where b.unblocked_at is null and b.blocked_at >= ${blockedSince} and b.blocked_at > now() - interval '2 days'
        and not exists (select 1 from public.wa_overdue_sends s where s.ref = 'block:' || b.id and s.step_key = 'inad_bloqueada')
      limit 20`;
    for (const r of blocks) {
      if (!r.opt_in) {
        await recordOverdue(r.ref, "inad_bloqueada", r.customer_id, "pulada", "sem aceite de WhatsApp no cadastro");
        out.puladas++;
        continue;
      }
      if ((await send("inad_bloqueada", r.ref, r, MESSAGES.linhaBloqueada, values(r))) === "enviada") out.enviadas++;
    }
  }

  // 6.5 — pagou estando bloqueado
  const paidSince = on.get("inad_pago");
  if (paidSince) {
    for (const r of await base("pago")) {
      if (!r.paid_at || r.paid_at < paidSince) continue;
      const [done] = await sql()`select 1 from public.wa_overdue_sends where ref = ${r.ref} and step_key = 'inad_pago'`;
      if (done) continue;
      const [blocked] = await sql()`
        select 1 from public.line_blocks b where b.provider_customer_id = ${r.provider_customer_id}
          and b.blocked_at <= ${r.paid_at} and (b.unblocked_at is null or b.unblocked_at >= ${r.paid_at})`;
      if (!blocked) continue; // não estava bloqueado: não precisa de aviso (economia)
      if (!r.opt_in) {
        await recordOverdue(r.ref, "inad_pago", r.customer_id, "pulada", "sem aceite de WhatsApp no cadastro");
        continue;
      }
      if ((await send("inad_pago", r.ref, r, MESSAGES.pagamentoRecebido, values(r))) === "enviada") out.enviadas++;
    }
  }
  return out;
}

/** Botão das mensagens de atraso: abre a fatura no Asaas (aplicando os 20% se ainda valer hoje). */
export async function resolveOverdueLink(tokenHash: string): Promise<string | null> {
  const [s] = await sql()<{ ref: string; step_key: string; discount_until: Date | null; discount_applied_at: Date | null }[]>`
    update public.wa_overdue_sends set clicks = clicks + 1, clicked_at = coalesce(clicked_at, now())
    where link_token_hash = ${tokenHash}
    returning ref, step_key, discount_until, discount_applied_at`;
  if (!s) return null;
  let paymentId = s.ref;
  if (s.ref.startsWith("block:")) {
    const [p] = await sql()<{ id: string }[]>`
      select p.provider_payment_id as id from public.line_blocks b join public.overdue_payments p on p.provider_customer_id = b.provider_customer_id
      where b.id = ${s.ref.slice(6)} and p.status = 'em_aberto' order by p.due_date limit 1`;
    if (!p) return "/minha-area";
    paymentId = p.id;
  }
  if (s.step_key === "inad_5d" && !s.discount_applied_at && s.discount_until && s.discount_until > new Date()) {
    await applyOverdueDiscount(s.ref).catch((e) => console.error(`[inadimplência] desconto: ${e instanceof Error ? e.message : String(e)}`));
  }
  const [p] = await sql()<{ invoice_url: string | null }[]>`select invoice_url from public.overdue_payments where provider_payment_id = ${paymentId}`;
  return p?.invoice_url ?? "/minha-area";
}

async function applyOverdueDiscount(paymentId: string) {
  const api = await asaas.getPayment(paymentId);
  if (!["OVERDUE", "PENDING"].includes(api.status)) return;
  const original = Math.round(api.value * 100);
  const novo = Math.max(100, original - Math.round((original * OVERDUE_DISCOUNT.percent) / 100));
  await asaas.updatePaymentValue(paymentId, { value: centsToReais(novo), dueDate: api.dueDate, billingType: api.billingType });
  await sql().begin(async (tx) => {
    await tx`update public.overdue_payments set value_cents = ${novo} where provider_payment_id = ${paymentId}`;
    await tx`update public.payments set amount_cents = ${novo} where provider_payment_id = ${paymentId}`;
    await tx`
      update public.wa_overdue_sends set discount_applied_at = now(), original_cents = ${original}, discounted_cents = ${novo}
      where ref = ${paymentId} and step_key = 'inad_5d'`;
  });
}

/** Fim do dia sem pagar: o valor da fatura volta ao normal (a mensagem dizia "só hoje"). */
async function revertOverdueDiscounts(): Promise<number> {
  const rows = await sql()<{ ref: string; original: number }[]>`
    select s.ref, s.original_cents as original from public.wa_overdue_sends s
    join public.overdue_payments p on p.provider_payment_id = s.ref
    where s.step_key = 'inad_5d' and s.discount_applied_at is not null and s.discount_reverted_at is null
      and s.discount_until < now() and p.status = 'em_aberto' and s.original_cents is not null
    limit 5`;
  let n = 0;
  for (const r of rows) {
    const api = await asaas.getPayment(r.ref);
    if (!["OVERDUE", "PENDING"].includes(api.status)) continue;
    await asaas.updatePaymentValue(r.ref, { value: centsToReais(r.original), dueDate: api.dueDate, billingType: api.billingType });
    await sql().begin(async (tx) => {
      await tx`update public.overdue_payments set value_cents = ${r.original} where provider_payment_id = ${r.ref}`;
      await tx`update public.payments set amount_cents = ${r.original} where provider_payment_id = ${r.ref}`;
      await tx`update public.wa_overdue_sends set discount_reverted_at = now() where ref = ${r.ref} and step_key = 'inad_5d'`;
    });
    n++;
  }
  return n;
}

/** Números do painel (Funis) para os passos de inadimplência. */
export async function overdueStats() {
  return sql()<{ step_key: string; enviadas: number; entregues: number; lidas: number; cliques: number; avancaram: number; puladas: number; falhas: number }[]>`
    select s.step_key,
           count(*) filter (where s.status = 'enviada')::int as enviadas,
           count(*) filter (where s.status = 'enviada' and m.status in ('entregue', 'lida'))::int as entregues,
           count(*) filter (where s.status = 'enviada' and m.status = 'lida')::int as lidas,
           count(*) filter (where s.clicks > 0)::int as cliques,
           count(*) filter (where s.status = 'enviada' and p.status = 'pago')::int as avancaram,
           count(*) filter (where s.status = 'pulada')::int as puladas,
           count(*) filter (where s.status = 'falhou')::int as falhas
    from public.wa_overdue_sends s
    left join public.overdue_payments p on p.provider_payment_id = s.ref
    left join public.wa_messages m on m.id = s.message_id
    group by s.step_key`;
}
