import "server-only";
import { discountedCents, PIX_COUPON } from "@/lib/domain/funis";
import type { CheckoutInput } from "@/lib/domain/checkout-input";
import { asaas } from "@/lib/integrations/asaas/client";
import { centsToReais } from "@/lib/integrations/asaas/mapping";
import { createCheckout } from "./checkout";
import { decryptField } from "./crypto";
import { sql } from "./db";
import { env } from "./env";

/**
 * Descontos dos funis (D53): vão por LINK (o cliente não digita código). Oferecer só registra;
 * aplicar troca o valor da cobrança em aberto no Asaas (o QR do PIX sai com o valor novo).
 * O webhook confere o valor pago com payments.amount_cents, por isso os dois mudam juntos.
 */

type Kind = "cupom_pix" | "cupom_refazer";

/** Registra a oferta (não muda nada no Asaas ainda). */
export async function offerDiscount(orderId: string, kind: Kind, percent: number, validHours: number) {
  await sql()`
    insert into public.order_discounts (order_id, kind, percent, valid_until)
    values (${orderId}, ${kind}, ${percent}, now() + make_interval(hours => ${validHours}))
    on conflict (order_id, kind) do nothing`;
}

/** Cliente tocou em "Pagar com 10% OFF": aplica no Asaas se a oferta ainda vale e o pedido não foi pago. */
export async function applyDiscount(orderId: string, kind: Kind = "cupom_pix"): Promise<boolean> {
  const [d] = await sql()<{
    id: string; percent: number; applied_at: Date | null; valid: boolean; status: string; monthly: number;
    payment_id: string; provider_payment_id: string; amount: number; billing_type: string;
  }[]>`
    select d.id, d.percent, d.applied_at, d.valid_until > now() as valid, o.status::text as status, o.monthly_price_cents as monthly,
           p.id as payment_id, p.provider_payment_id, p.amount_cents as amount, p.billing_type::text as billing_type
    from public.order_discounts d
    join public.orders o on o.id = d.order_id
    join public.payments p on p.order_id = o.id and p.is_first_payment
    where d.order_id = ${orderId} and d.kind = ${kind}`;
  if (!d || d.applied_at || !d.valid || d.status !== "aguardando_pagamento") return Boolean(d?.applied_at);
  const novo = discountedCents(d.amount, d.monthly, d.percent);
  try {
    const api = await asaas.getPayment(d.provider_payment_id);
    if (!["PENDING", "OVERDUE"].includes(api.status)) return false;
    await asaas.updatePaymentValue(d.provider_payment_id, { value: centsToReais(novo), dueDate: api.dueDate, billingType: api.billingType });
  } catch (e) {
    console.error(`[descontos] não aplicou no Asaas: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
  await sql().begin(async (tx) => {
    await tx`update public.payments set amount_cents = ${novo} where id = ${d.payment_id}`;
    await tx`update public.order_discounts set applied_at = now(), original_cents = ${d.amount}, discounted_cents = ${novo} where id = ${d.id}`;
    await tx`
      insert into public.audit_log (action, entity, entity_id, metadata)
      values ('desconto_aplicado', 'orders', ${orderId}, ${tx.json({ kind, percent: d.percent, de: d.amount, para: novo })})`;
  });
  return true;
}

/** Cupom vencido e pedido ainda sem pagar: o valor volta ao normal (como a mensagem avisa). */
export async function revertExpiredDiscounts(limit = 5): Promise<number> {
  const rows = await sql()<{ id: string; order_id: string; payment_id: string; provider_payment_id: string; original: number }[]>`
    select d.id, d.order_id, p.id as payment_id, p.provider_payment_id, d.original_cents as original
    from public.order_discounts d
    join public.orders o on o.id = d.order_id
    join public.payments p on p.order_id = o.id and p.is_first_payment
    where d.kind = 'cupom_pix' and d.applied_at is not null and d.reverted_at is null and d.valid_until < now()
      and o.status = 'aguardando_pagamento' and d.original_cents is not null
    limit ${limit}`;
  let n = 0;
  for (const r of rows) {
    try {
      const api = await asaas.getPayment(r.provider_payment_id);
      if (!["PENDING", "OVERDUE"].includes(api.status)) continue; // pagou no último minuto: o webhook cuida
      await asaas.updatePaymentValue(r.provider_payment_id, { value: centsToReais(r.original), dueDate: api.dueDate, billingType: api.billingType });
      await sql().begin(async (tx) => {
        await tx`update public.payments set amount_cents = ${r.original} where id = ${r.payment_id}`;
        await tx`update public.order_discounts set reverted_at = now() where id = ${r.id}`;
      });
      n++;
    } catch (e) {
      console.error(`[descontos] não voltou o valor: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return n;
}

/**
 * "Refazer com 10% OFF" (pedido expirado): novo pedido com os MESMOS dados (plano, chip, Watch TV,
 * forma de pagamento), já com o cupom aplicado. Devolve o pedido novo (ou o que ele já refez).
 */
export async function redoOrderWithCoupon(expiredOrderId: string): Promise<{ orderId: string; accessToken: string } | null> {
  const [o] = await sql()<{
    customer_id: string; status: string; valid: boolean; plan_slug: string; sim_type: "esim" | "physical"; watch: boolean; billing: string | null;
    full_name: string; cpf_encrypted: Uint8Array; birth_date: string; email: string; phone: string; created_at: Date;
  }[]>`
    select o.customer_id, o.status::text as status, coalesce(d.valid_until > now(), false) as valid, o.plan_snapshot->>'slug' as plan_slug,
           o.sim_type::text as sim_type, o.watch_tv_cents is not null as watch,
           (select p.billing_type::text from public.payments p where p.order_id = o.id and p.is_first_payment) as billing,
           c.full_name, c.cpf_encrypted, c.birth_date::text as birth_date, c.email::text as email, c.phone_e164 as phone, o.created_at
    from public.orders o
    join public.customers c on c.id = o.customer_id
    left join public.order_discounts d on d.order_id = o.id and d.kind = 'cupom_refazer'
    where o.id = ${expiredOrderId}`;
  if (!o || o.status !== "expirado" || !o.valid) return null;
  const input: CheckoutInput = {
    planSlug: o.plan_slug,
    fullName: o.full_name,
    cpf: decryptField(o.cpf_encrypted, env().FIELD_ENCRYPTION_KEY),
    birthDate: o.birth_date,
    email: o.email,
    phone: o.phone,
    simType: o.sim_type,
    billingType: o.billing === "credit_card" ? "credit_card" : "pix",
    whatsappOptIn: false, // o aceite já está no cadastro (não duplica o registro)
    watchTv: o.watch,
  } as CheckoutInput;
  const r = await createCheckout(input, { ip: null, userAgent: "funil-whatsapp" });
  if (!r.ok) {
    console.error(`[descontos] não refez o pedido: ${r.code}`);
    return null;
  }
  await offerDiscount(r.orderId, "cupom_pix", PIX_COUPON.percent, PIX_COUPON.hours);
  await applyDiscount(r.orderId, "cupom_pix");
  // O pedido novo não entra de novo no funil do PIX (já recebeu o cupom)
  await sql()`
    insert into public.wa_funnel_sends (order_id, step_key, status, reason)
    select ${r.orderId}, k, 'pulada', 'pedido refeito pelo cupom'
    from unnest(array['pix_10min', 'pix_cupom', 'pix_cupom_acabando']) as k
    on conflict (order_id, step_key) do nothing`;
  return { orderId: r.orderId, accessToken: r.accessToken };
}
