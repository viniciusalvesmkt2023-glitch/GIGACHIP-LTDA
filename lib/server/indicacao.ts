import "server-only";
import { randomBytes } from "node:crypto";
import { firstName, makeReferralCode, MESSAGES, fillBody, sendComponents, type FunnelMessage } from "@/lib/domain/funis";
import { discountForInvoice, maskPixKey, normalizePixKey, REFERRAL_REWARD, type PixKeyType } from "@/lib/domain/indicacao";
import { formatBRL } from "@/lib/domain/money";
import { decryptField, encryptField } from "./crypto";
import { asaas } from "@/lib/integrations/asaas/client";
import { centsToReais, reaisToCents } from "@/lib/integrations/asaas/mapping";
import { sql } from "./db";
import { env } from "./env";
import type { Staff } from "./staff-auth";
import { sendFunnelMessage } from "./whatsapp";

/**
 * Indicação (D54 → D72): cada cliente tem um link pessoal (/i/<código>). Quem compra depois de abrir
 * o link fica marcado no pedido (referred_by). Quando a linha do amigo é ATIVADA, quem indicou ganha
 * R$ 50, liberados 7 dias depois (se a linha continuar ativa). Ele escolhe usar como desconto na
 * mensalidade (o sistema troca o valor da fatura no Asaas) ou receber por Pix (o dono paga na mão e
 * marca "Paguei"). O amigo paga o valor cheio.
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
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'indicacao_vinculada', 'orders', ${orderId}, ${sql().json({ referrer })})`;
  return { ok: true, message: "Indicação vinculada. Quando a linha for ativada, quem indicou ganha R$ 50 (liberados 7 dias depois)." };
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

export type ReferralFriend = { nome: string; situacao: "andamento" | "aguardando" | "liberado" | "cancelado"; liberaEm: Date | null };
export type ReferralRedemption = { kind: "desconto" | "pix"; valor: number; status: string; quando: Date; chave: string | null };

/** Área do Cliente: link, amigos, saldo e resgates da pessoa. */
export async function referralSummary(customerId: string) {
  const code = await ensureReferralCode(customerId);
  if (!code) return null;
  const [amigos, resgates, [saldo]] = await Promise.all([
    sql()<{ name: string; status: string; reward: string | null; available_at: Date | null }[]>`
      select c.full_name as name, o.status::text as status, rw.status as reward, rw.available_at
      from public.orders o join public.customers c on c.id = o.customer_id
      left join public.referral_rewards rw on rw.referred_order_id = o.id
      where o.referred_by = ${customerId} and o.status not in ('rascunho', 'expirado')
        and (o.status not in ('cancelado', 'cancelado_reembolso') or rw.id is not null)
      order by o.created_at desc limit 30`,
    sql()<{ kind: "desconto" | "pix"; amount_cents: number; status: string; created_at: Date; pix_key_type: PixKeyType | null; pix_key_encrypted: Uint8Array | null }[]>`
      select kind, amount_cents, status, created_at, pix_key_type, pix_key_encrypted
      from public.referral_redemptions where customer_id = ${customerId} order by created_at desc limit 20`,
    sql()<{ saldo: number; aguardando: number; ganho: number }[]>`
      select public.gc_referral_balance(${customerId}) as saldo,
             coalesce((select sum(amount_cents) from public.referral_rewards where referrer_id = ${customerId} and status = 'aguardando'), 0)::int as aguardando,
             coalesce((select sum(amount_cents) from public.referral_rewards where referrer_id = ${customerId} and status = 'disponivel'), 0)::int as ganho`,
  ]);
  const key = env().FIELD_ENCRYPTION_KEY;
  return {
    code,
    link: referralLink(code),
    amigos: amigos.map<ReferralFriend>((r) => ({
      nome: firstName(r.name),
      situacao:
        r.reward === "disponivel" || r.reward === "aplicado" ? "liberado"
        : r.reward === "aguardando" ? "aguardando"
        : r.reward === "cancelada" || ["cancelado", "cancelado_reembolso"].includes(r.status) ? "cancelado"
        : "andamento",
      liberaEm: r.reward === "aguardando" ? r.available_at : null,
    })),
    ativadas: amigos.filter((r) => r.reward && r.reward !== "cancelada").length,
    saldoCents: saldo?.saldo ?? 0,
    aguardandoCents: saldo?.aguardando ?? 0,
    ganhoCents: saldo?.ganho ?? 0,
    resgates: resgates.map<ReferralRedemption>((r) => ({
      kind: r.kind,
      valor: r.amount_cents,
      status: r.status,
      quando: r.created_at,
      chave: r.pix_key_type && r.pix_key_encrypted ? maskPixKey(r.pix_key_type, decryptField(r.pix_key_encrypted, key)) : null,
    })),
  };
}

// -------------------------------------------------------------------------------------------------
// Resgate: desconto na mensalidade ou Pix (D72)
// -------------------------------------------------------------------------------------------------

export type RedeemResult = { ok: true; message: string } | { ok: false; message: string };

/** O cliente pede para usar o saldo todo: desconto na fatura em aberto ou Pix. */
export async function requestRedemption(
  customerId: string,
  kind: "desconto" | "pix",
  pix?: { type: string; key: string },
): Promise<RedeemResult> {
  let chave: { type: PixKeyType; key: string } | null = null;
  if (kind === "pix") {
    chave = pix ? normalizePixKey(pix.type, pix.key) : null;
    if (!chave) return { ok: false, message: "Confira a chave Pix: ela não parece válida para o tipo escolhido." };
  }
  const key = env().FIELD_ENCRYPTION_KEY;
  let novo: { id: string; amount_cents: number } | undefined;
  try {
    [novo] = await sql().begin(async (tx) => {
      const [{ saldo }] = await tx<{ saldo: number }[]>`select public.gc_referral_balance(${customerId}) as saldo`;
      if (saldo <= 0) return [];
      return tx<{ id: string; amount_cents: number }[]>`
        insert into public.referral_redemptions (customer_id, kind, amount_cents, pix_key_type, pix_key_encrypted)
        values (${customerId}, ${kind}, ${saldo}, ${chave?.type ?? null}, ${chave ? encryptField(chave.key, key) : null})
        returning id, amount_cents`;
    });
  } catch {
    return { ok: false, message: "Não deu para registrar agora. Atualize a página e tente de novo." };
  }
  if (!novo) return { ok: false, message: "Você ainda não tem saldo liberado para usar." };
  if (kind === "pix") {
    return { ok: true, message: `Pedido de Pix de ${formatBRL(novo.amount_cents)} registrado! Vamos enviar para a sua chave em até 2 dias úteis.` };
  }
  const aplicado = await applyDiscountRedemption(novo.id, customerId).catch((e) => {
    console.error(`[indicação] desconto: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  });
  return aplicado
    ? { ok: true, message: `Pronto! ${formatBRL(aplicado.desconto)} de desconto na sua fatura de ${aplicado.vencimento}. Ela agora é de ${formatBRL(aplicado.novo)}.` }
    : { ok: true, message: "Pedido registrado! O desconto entra na sua próxima fatura assim que ela for gerada." };
}

/** Aplica um resgate de desconto na fatura em aberto mais próxima (deixa pelo menos R$ 5 nela). */
async function applyDiscountRedemption(redemptionId: string, customerId: string): Promise<{ desconto: number; novo: number; vencimento: string } | null> {
  const [red] = await sql()<{ amount_cents: number; status: string }[]>`
    select amount_cents, status from public.referral_redemptions where id = ${redemptionId}`;
  if (!red || red.status !== "pedido") return null;
  const subs = await sql()<{ provider_subscription_id: string }[]>`
    select s.provider_subscription_id
    from public.subscriptions s join public.orders o on o.id = s.order_id
    where o.customer_id = ${customerId} and o.status = 'ativado' and s.status <> 'cancelled' and s.provider = 'asaas' and s.provider_subscription_id is not null`;
  const used = new Set(
    (await sql()<{ id: string }[]>`
      select provider_payment_id as id from public.referral_rewards where referrer_id = ${customerId} and provider_payment_id is not null
      union select provider_payment_id from public.referral_redemptions where customer_id = ${customerId} and provider_payment_id is not null`).map((r) => r.id),
  );
  const options: { id: string; dueDate: string; value: number; billingType: string }[] = [];
  for (const s of subs) {
    const { data } = await asaas.listSubscriptionPayments(s.provider_subscription_id);
    for (const p of data) if (p.status === "PENDING" && !used.has(p.id)) options.push(p);
  }
  const pay = options.sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];
  if (!pay) return null; // ainda sem fatura em aberto: a rotina tenta de novo depois
  const original = reaisToCents(pay.value);
  const desconto = discountForInvoice(original, red.amount_cents);
  if (desconto <= 0) return null;
  const novo = original - desconto;
  await asaas.updatePaymentValue(pay.id, { value: centsToReais(novo), dueDate: pay.dueDate, billingType: pay.billingType as never });
  await sql().begin(async (tx) => {
    // o aviso do Asaas confere o valor pago com o que está guardado
    await tx`update public.payments set amount_cents = ${novo} where provider_payment_id = ${pay.id}`;
    // Se a fatura era menor que o saldo, o resto volta para o saldo (o resgate fica só com o que entrou)
    await tx`
      update public.referral_redemptions set status = 'aplicado', amount_cents = ${desconto}, provider_payment_id = ${pay.id},
             original_cents = ${original}, discounted_cents = ${novo}, done_at = now()
      where id = ${redemptionId} and status = 'pedido'`;
  });
  const [, m, d] = pay.dueDate.split("-");
  return { desconto, novo, vencimento: `${d}/${m}` };
}

/** Painel → Indicações: Pix pedidos (com a chave aberta para quem paga — fica na auditoria). */
export async function pixToPay(staff: Staff) {
  const rows = await sql()<{ id: string; customer_id: string; name: string; phone: string; amount_cents: number; created_at: Date; pix_key_type: PixKeyType; pix_key_encrypted: Uint8Array }[]>`
    select r.id, r.customer_id, c.full_name as name, c.phone_e164 as phone, r.amount_cents, r.created_at, r.pix_key_type, r.pix_key_encrypted
    from public.referral_redemptions r join public.customers c on c.id = r.customer_id
    where r.kind = 'pix' and r.status = 'pedido' order by r.created_at`;
  if (rows.length) {
    await sql()`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, 'ver_chaves_pix_indicacao', 'referral_redemptions', null, ${sql().json({ quantos: rows.length })})`;
  }
  const key = env().FIELD_ENCRYPTION_KEY;
  return rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, valor: r.amount_cents, quando: r.created_at, tipo: r.pix_key_type, chave: decryptField(r.pix_key_encrypted, key) }));
}

/** Dono marcou "Paguei" (ou cancelou o pedido de Pix — o valor volta para o saldo do cliente). */
export async function closePixRedemption(staff: Staff, id: string, paid: boolean, note?: string): Promise<boolean> {
  const r = await sql()`
    update public.referral_redemptions set status = ${paid ? "pago" : "cancelado"}, done_by = ${staff.id}, done_at = now(),
           note = ${note?.trim().slice(0, 300) || null}
    where id = ${id} and kind = 'pix' and status = 'pedido'`;
  if (r.count > 0) {
    await sql()`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, ${paid ? "pix_indicacao_pago" : "pix_indicacao_cancelado"}, 'referral_redemptions', ${id}, '{}'::jsonb)`;
  }
  return r.count > 0;
}

/** Painel → Indicações: números do programa, quem mais indica e as últimas recompensas. */
export async function referralOverview() {
  const [[n], ranking, recentes] = await Promise.all([
    sql()<{ indicados: number; ativados: number; aguardando: number; liberado: number; descontos: number; pix_pago: number; pix_aberto: number }[]>`
      select (select count(*)::int from public.orders where referred_by is not null and status not in ('rascunho', 'expirado')) as indicados,
             (select count(*)::int from public.referral_rewards where status <> 'cancelada') as ativados,
             coalesce((select sum(amount_cents) from public.referral_rewards where status = 'aguardando'), 0)::int as aguardando,
             coalesce((select sum(amount_cents) from public.referral_rewards where status = 'disponivel'), 0)::int as liberado,
             coalesce((select sum(amount_cents) from public.referral_redemptions where kind = 'desconto' and status = 'aplicado'), 0)::int as descontos,
             coalesce((select sum(amount_cents) from public.referral_redemptions where kind = 'pix' and status = 'pago'), 0)::int as pix_pago,
             coalesce((select sum(amount_cents) from public.referral_redemptions where kind = 'pix' and status = 'pedido'), 0)::int as pix_aberto`,
    sql()<{ customer_id: string; name: string; indicados: number; ativados: number; saldo: number }[]>`
      select c.id as customer_id, c.full_name as name,
             count(o.id)::int as indicados,
             count(rw.id) filter (where rw.status <> 'cancelada')::int as ativados,
             public.gc_referral_balance(c.id) as saldo
      from public.customers c join public.orders o on o.referred_by = c.id and o.status not in ('rascunho', 'expirado')
      left join public.referral_rewards rw on rw.referred_order_id = o.id
      group by c.id order by ativados desc, indicados desc limit 20`,
    sql()<{ order_id: string; quem: string; amigo: string; status: string; amount_cents: number | null; available_at: Date | null; created_at: Date }[]>`
      select rw.referred_order_id as order_id, q.full_name as quem, a.full_name as amigo, rw.status, rw.amount_cents, rw.available_at, rw.created_at
      from public.referral_rewards rw
      join public.customers q on q.id = rw.referrer_id
      join public.orders o on o.id = rw.referred_order_id join public.customers a on a.id = o.customer_id
      order by rw.created_at desc limit 30`,
  ]);
  return { n, ranking, recentes };
}

// -------------------------------------------------------------------------------------------------
// Rotina: recompensa quem indicou
// -------------------------------------------------------------------------------------------------

/**
 * 1) Linha do amigo ativada → recompensa de R$ 50 "aguardando" (libera em 7 dias) + aviso.
 * 2) Passaram 7 dias com a linha ativa → R$ 50 liberados + aviso. Se o amigo cancelou, não vale.
 * 3) Pedidos de desconto ainda sem fatura em aberto → tenta de novo.
 */
export async function processReferralRewards(avisos: boolean): Promise<{ novas: number; liberadas: number; aplicadas: number }> {
  const novas = await sql()<{ id: string; referrer_id: string; order_id: string; amigo: string }[]>`
    insert into public.referral_rewards (referrer_id, referred_order_id, status, amount_cents, available_at)
    select o.referred_by, o.id, 'aguardando', ${REFERRAL_REWARD.cents},
           coalesce(o.activated_at, now()) + make_interval(days => ${REFERRAL_REWARD.waitDays})
    from public.orders o
    where o.status = 'ativado' and o.referred_by is not null
      and not exists (select 1 from public.referral_rewards r where r.referred_order_id = o.id)
    limit 10
    on conflict (referred_order_id) do nothing
    returning id, referrer_id, referred_order_id as order_id,
              (select c.full_name from public.customers c join public.orders x on x.customer_id = c.id where x.id = referred_order_id) as amigo`;
  for (const n of novas) {
    if (avisos) await notifyReferrer(MESSAGES.indicacaoGanhou, "indicacao_ganhou", n.referrer_id, n.order_id, firstName(n.amigo)).catch((e) => console.error(`[indicação] aviso: ${e instanceof Error ? e.message : e}`));
  }
  const vencidas = await sql()<{ id: string; referrer_id: string; order_id: string; ativa: boolean; amigo: string }[]>`
    select rw.id, rw.referrer_id, rw.referred_order_id as order_id, o.status = 'ativado' as ativa, c.full_name as amigo
    from public.referral_rewards rw join public.orders o on o.id = rw.referred_order_id join public.customers c on c.id = o.customer_id
    where rw.status = 'aguardando' and rw.available_at <= now()
    order by rw.available_at limit 20`;
  let liberadas = 0;
  for (const v of vencidas) {
    const r = await sql()`
      update public.referral_rewards set status = ${v.ativa ? "disponivel" : "cancelada"}, released_at = now()
      where id = ${v.id} and status = 'aguardando'`;
    if (!r.count || !v.ativa) continue;
    liberadas++;
    if (avisos) await notifyReferrer(MESSAGES.indicacaoLiberado, "indicacao_liberado", v.referrer_id, v.order_id, firstName(v.amigo)).catch((e) => console.error(`[indicação] aviso: ${e instanceof Error ? e.message : e}`));
  }
  let aplicadas = 0;
  const pedidos = await sql()<{ id: string; customer_id: string }[]>`
    select id, customer_id from public.referral_redemptions where kind = 'desconto' and status = 'pedido' order by created_at limit 5`;
  for (const p of pedidos) {
    try {
      if (await applyDiscountRedemption(p.id, p.customer_id)) aplicadas++;
    } catch (e) {
      console.error(`[indicação] desconto: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { novas: novas.length, liberadas, aplicadas };
}

/** Avisos para quem indicou: "Seu amigo ativou" e "Seus R$ 50 estão liberados" (botão abre a Área do Cliente). */
async function notifyReferrer(m: FunnelMessage, step: "indicacao_ganhou" | "indicacao_liberado", referrerId: string, referredOrderId: string, amigo: string) {
  const [c] = await sql()<{ full_name: string; phone_e164: string; opt_in: boolean; n: number; saldo: number }[]>`
    select c.full_name, c.phone_e164, c.whatsapp_opt_in_at is not null as opt_in,
           (select count(*)::int from public.referral_rewards r where r.referrer_id = c.id and r.status <> 'cancelada') as n,
           public.gc_referral_balance(c.id) as saldo
    from public.customers c where c.id = ${referrerId}`;
  if (!c?.opt_in) return;
  const values = { nome: firstName(c.full_name), amigo: amigo || "seu amigo", indicacoes: String(c.n), saldo: formatBRL(Math.max(c.saldo, 0)) };
  const token = randomBytes(32).toString("base64url");
  const { createHash } = await import("node:crypto");
  const r = await sendFunnelMessage({
    customerId: referrerId,
    phone: c.phone_e164,
    step,
    templateName: m.name,
    text: fillBody(m.body, values),
    components: sendComponents(m, values, token),
    fallbackText: `${fillBody(m.body, values)}\n\n👉 ${m.link!.text}: ${env().APP_URL.replace(/\/$/, "")}/f/${token}`,
    dedupeKey: `${step}:${referredOrderId}`,
  });
  await sql()`
    insert into public.wa_funnel_sends (order_id, step_key, status, reason, template_name, message_id, link_token_hash)
    values (${referredOrderId}, ${step}, ${r.ok ? "enviada" : r.waitTemplate ? "pulada" : "falhou"},
            ${r.ok ? null : r.waitTemplate ? "modelo ainda não aprovado pela Meta" : (r.skipped ?? r.message).slice(0, 300)},
            ${m.name}, ${r.messageId ?? null}, ${createHash("sha256").update(token).digest("hex")})
    on conflict (order_id, step_key) do nothing`;
}

/** Dono do pedido, se a linha dele estiver ativa (só quem tem linha ativa indica e resgata). */
export async function customerWithActiveLine(orderId: string): Promise<string | null> {
  const [o] = await sql()<{ customer_id: string; status: string }[]>`select customer_id, status::text from public.orders where id = ${orderId}`;
  return o && o.status === "ativado" ? o.customer_id : null;
}

/** Área do Cliente: indicação do dono do pedido aberto no navegador (só com linha ativa). */
export async function referralForCustomerOfOrder(orderId: string) {
  const c = await customerWithActiveLine(orderId);
  return c ? referralSummary(c) : null;
}
