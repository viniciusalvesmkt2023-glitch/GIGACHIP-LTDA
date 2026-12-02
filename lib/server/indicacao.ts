import "server-only";
import { randomBytes } from "node:crypto";
import { firstName, makeReferralCode, MESSAGES, REFERRAL, fillBody, sendComponents } from "@/lib/domain/funis";
import { asaas } from "@/lib/integrations/asaas/client";
import { centsToReais, reaisToCents } from "@/lib/integrations/asaas/mapping";
import { sql } from "./db";
import { env } from "./env";
import type { Staff } from "./staff-auth";
import { sendFunnelMessage } from "./whatsapp";

/**
 * Indicação (D54): cada cliente tem um link pessoal (/i/<código>). Quem compra depois de abrir o link
 * fica marcado no pedido (referred_by). Quando a linha do amigo é ATIVADA, quem indicou ganha 20% na
 * fatura em aberto dele no Asaas (uma fatura por indicação). O amigo paga o valor cheio.
 */

export const referralLink = (code: string) => `${env().APP_URL.replace(/\/$/, "")}/i/${code}`;

/** Código do cliente (cria na primeira vez). */
export async function ensureReferralCode(customerId: string): Promise<string | null> {
  const [has] = await sql()<{ code: string }[]>`select code from public.referral_codes where customer_id = ${customerId}`;
  if (has) return has.code;
  const [c] = await sql()<{ full_name: string }[]>`select full_name from public.customers where id = ${customerId}`;
  if (!c) return null;
  for (let i = 0; i < 5; i++) {
    const code = makeReferralCode(c.full_name, randomBytes(4).toString("hex"));
    const [row] = await sql()<{ code: string }[]>`
      insert into public.referral_codes (customer_id, code) values (${customerId}, ${code})
      on conflict do nothing returning code`;
    if (row) return row.code;
    const [again] = await sql()<{ code: string }[]>`select code from public.referral_codes where customer_id = ${customerId}`;
    if (again) return again.code;
  }
  return null;
}

/** Cliente dono de um código (só quem tem linha ativa pode indicar). */
export async function customerForCode(code: string): Promise<string | null> {
  if (!/^[a-z0-9]{4,20}$/.test(code)) return null;
  const [r] = await sql()<{ customer_id: string }[]>`select customer_id from public.referral_codes where code = ${code}`;
  return r?.customer_id ?? null;
}

/** Marca no pedido quem indicou (não troca uma indicação já marcada; nunca a própria pessoa). */
export async function attachReferral(orderId: string, referrerId: string, via: "link" | "manual"): Promise<boolean> {
  const r = await sql()`
    update public.orders set referred_by = ${referrerId}, referred_via = ${via}
    where id = ${orderId} and referred_by is null and customer_id <> ${referrerId}`;
  return r.count > 0;
}

/** Painel: vincular na mão (código do link ou celular de quem indicou). */
export async function linkReferralManually(staff: Staff, orderId: string, codeOrPhone: string): Promise<{ ok: boolean; message: string }> {
  const v = codeOrPhone.trim().toLowerCase();
  let referrer = await customerForCode(v);
  if (!referrer) {
    const digits = v.replace(/\D/g, "").replace(/^55/, "");
    if (digits.length >= 10) {
      const sem9 = digits.length === 11 ? `${digits.slice(0, 2)}${digits.slice(3)}` : digits;
      const [c] = await sql()<{ id: string }[]>`
        select id from public.customers where phone_e164 in (${`+55${digits}`}, ${`+55${sem9}`}) order by created_at limit 1`;
      referrer = c?.id ?? null;
    }
  }
  if (!referrer) return { ok: false, message: "Não achei ninguém com esse código ou celular." };
  const [o] = await sql()<{ customer_id: string; referred_by: string | null }[]>`select customer_id, referred_by from public.orders where id = ${orderId}`;
  if (!o) return { ok: false, message: "Pedido não encontrado." };
  if (o.customer_id === referrer) return { ok: false, message: "A pessoa não pode indicar ela mesma." };
  if (o.referred_by) return { ok: false, message: "Este pedido já tem uma indicação." };
  await attachReferral(orderId, referrer, "manual");
  await sql()`
    insert into public.audit_log (actor_type, actor_id, action, entity, entity_id, metadata)
    values ('staff', ${staff.id}, 'indicacao_vinculada', 'orders', ${orderId}, ${sql().json({ referrer })})`;
  return { ok: true, message: "Indicação vinculada. Quando a linha for ativada, quem indicou ganha os 20%." };
}

/** Quem indicou este pedido (card no painel). */
export async function referralForOrder(orderId: string) {
  const [r] = await sql()<{ name: string; via: string; referrer_id: string; reward_status: string | null }[]>`
    select c.full_name as name, o.referred_via as via, o.referred_by as referrer_id, rw.status as reward_status
    from public.orders o join public.customers c on c.id = o.referred_by
    left join public.referral_rewards rw on rw.referred_order_id = o.id
    where o.id = ${orderId}`;
  return r ?? null;
}

/** Área do Cliente: link e indicações da pessoa. */
export async function referralSummary(customerId: string) {
  const code = await ensureReferralCode(customerId);
  if (!code) return null;
  const rows = await sql()<{ name: string; status: string; ativada: boolean; reward: string | null; discounted: number | null; original: number | null }[]>`
    select c.full_name as name, o.status::text as status, o.status = 'ativado' as ativada, rw.status as reward,
           rw.discounted_cents as discounted, rw.original_cents as original
    from public.orders o join public.customers c on c.id = o.customer_id
    left join public.referral_rewards rw on rw.referred_order_id = o.id
    where o.referred_by = ${customerId} and o.status not in ('rascunho', 'expirado', 'cancelado', 'cancelado_reembolso')
    order by o.created_at desc limit 20`;
  return {
    code,
    link: referralLink(code),
    amigos: rows.map((r) => ({ nome: firstName(r.name), ativada: r.ativada, desconto: r.reward })),
    ativadas: rows.filter((r) => r.ativada).length,
    economizado: rows.reduce((n, r) => n + (r.original && r.discounted ? r.original - r.discounted : 0), 0),
  };
}

// -------------------------------------------------------------------------------------------------
// Rotina: recompensa quem indicou
// -------------------------------------------------------------------------------------------------

/** Aplica um desconto pendente na fatura em aberto mais próxima de quem indicou. */
async function applyReward(rewardId: string, referrerId: string, percent: number): Promise<boolean> {
  const subs = await sql()<{ provider_subscription_id: string; monthly: number }[]>`
    select s.provider_subscription_id, o.monthly_price_cents as monthly
    from public.subscriptions s join public.orders o on o.id = s.order_id
    where o.customer_id = ${referrerId} and o.status = 'ativado' and s.status <> 'cancelled' and s.provider_subscription_id is not null`;
  const used = new Set(
    (await sql()<{ provider_payment_id: string }[]>`
      select provider_payment_id from public.referral_rewards where referrer_id = ${referrerId} and provider_payment_id is not null`).map((r) => r.provider_payment_id),
  );
  const options: { id: string; dueDate: string; value: number; billingType: string; monthly: number }[] = [];
  for (const s of subs) {
    const { data } = await asaas.listSubscriptionPayments(s.provider_subscription_id);
    for (const p of data) if (p.status === "PENDING" && !used.has(p.id)) options.push({ ...p, monthly: s.monthly });
  }
  const pay = options.sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  if (!pay) return false; // ainda sem fatura em aberto: tenta de novo depois
  const original = reaisToCents(pay.value);
  const novo = Math.max(100, original - Math.round((pay.monthly * percent) / 100));
  await asaas.updatePaymentValue(pay.id, { value: centsToReais(novo), dueDate: pay.dueDate, billingType: pay.billingType as never });
  await sql().begin(async (tx) => {
    // o aviso do Asaas confere o valor pago com o que está guardado
    await tx`update public.payments set amount_cents = ${novo} where provider_payment_id = ${pay.id}`;
    await tx`
      update public.referral_rewards set status = 'aplicado', provider_payment_id = ${pay.id}, original_cents = ${original},
             discounted_cents = ${novo}, applied_at = now()
      where id = ${rewardId}`;
  });
  return true;
}

/**
 * Pedidos indicados que tiveram a linha ativada viram recompensa (e o aviso "Seu amigo ativou");
 * recompensas pendentes vão para a próxima fatura em aberto de quem indicou.
 */
export async function processReferralRewards(enabledGanhou: boolean): Promise<{ novas: number; aplicadas: number }> {
  const novas = await sql()<{ id: string; referrer_id: string; order_id: string; amigo: string }[]>`
    insert into public.referral_rewards (referrer_id, referred_order_id, percent)
    select o.referred_by, o.id, ${REFERRAL.percent}
    from public.orders o
    where o.status = 'ativado' and o.referred_by is not null
      and not exists (select 1 from public.referral_rewards r where r.referred_order_id = o.id)
    limit 10
    on conflict (referred_order_id) do nothing
    returning id, referrer_id, referred_order_id as order_id,
              (select c.full_name from public.customers c join public.orders x on x.customer_id = c.id where x.id = referred_order_id) as amigo`;
  for (const n of novas) {
    if (enabledGanhou) await notifyReferrer(n.referrer_id, n.order_id, firstName(n.amigo)).catch((e) => console.error(`[indicação] aviso: ${e instanceof Error ? e.message : e}`));
  }
  let aplicadas = 0;
  const pend = await sql()<{ id: string; referrer_id: string; percent: number }[]>`
    select id, referrer_id, percent from public.referral_rewards where status = 'pendente' order by created_at limit 5`;
  for (const r of pend) {
    try {
      if (await applyReward(r.id, r.referrer_id, r.percent)) aplicadas++;
    } catch (e) {
      console.error(`[indicação] desconto: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { novas: novas.length, aplicadas };
}

/** "Seu amigo ativou! Você ganhou 20%" para quem indicou (com botão para compartilhar de novo). */
async function notifyReferrer(referrerId: string, referredOrderId: string, amigo: string) {
  const [c] = await sql()<{ full_name: string; phone_e164: string; opt_in: boolean; n: number }[]>`
    select c.full_name, c.phone_e164, c.whatsapp_opt_in_at is not null as opt_in,
           (select count(*)::int from public.orders o where o.referred_by = c.id and o.status = 'ativado') as n
    from public.customers c where c.id = ${referrerId}`;
  if (!c?.opt_in) return;
  const m = MESSAGES.indicacaoGanhou;
  const values = { nome: firstName(c.full_name), amigo: amigo || "seu amigo", indicacoes: String(c.n) };
  const token = randomBytes(32).toString("base64url");
  const { createHash } = await import("node:crypto");
  const r = await sendFunnelMessage({
    customerId: referrerId,
    phone: c.phone_e164,
    step: "indicacao_ganhou",
    templateName: m.name,
    text: fillBody(m.body, values),
    components: sendComponents(m, values, token),
    fallbackText: `${fillBody(m.body, values)}\n\n👉 ${m.link!.text}: ${env().APP_URL.replace(/\/$/, "")}/f/${token}`,
    dedupeKey: `indicacao_ganhou:${referredOrderId}`,
  });
  await sql()`
    insert into public.wa_funnel_sends (order_id, step_key, status, reason, template_name, message_id, link_token_hash)
    values (${referredOrderId}, 'indicacao_ganhou', ${r.ok ? "enviada" : r.waitTemplate ? "pulada" : "falhou"},
            ${r.ok ? null : r.waitTemplate ? "modelo ainda não aprovado pela Meta" : (r.skipped ?? r.message).slice(0, 300)},
            ${m.name}, ${r.messageId ?? null}, ${createHash("sha256").update(token).digest("hex")})
    on conflict (order_id, step_key) do nothing`;
}

/** Área do Cliente: indicação do dono do pedido aberto no navegador (só com linha ativa). */
export async function referralForCustomerOfOrder(orderId: string) {
  const [o] = await sql()<{ customer_id: string; status: string }[]>`select customer_id, status::text from public.orders where id = ${orderId}`;
  if (!o || o.status !== "ativado") return null;
  return referralSummary(o.customer_id);
}
