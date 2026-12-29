import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  ALL_MESSAGES, BTN, canSendNow, discountedCents, INVITE_REPLY, PIX_COUPON, referralShareText, matchButton, MESSAGES, QR_CAPTION, THANKS_REPLY, fillBody, firstName, hourInSaoPaulo, maskEmail, messagesOfStep, metaTemplatePayload, sendComponents, STEPS, stepByKey,
  type FunnelStep, type VarName,
} from "@/lib/domain/funis";
import { shortOrderNumber } from "@/lib/domain/money";
import { formatMsisdn } from "@/lib/domain/lines";
import { formatBRL } from "@/lib/domain/money";
import { whatsapp, whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { issueAccessToken } from "./customer-access";
import { sql } from "./db";
import { env } from "./env";
import { decryptBytes, encryptBytes } from "./crypto";
import { applyDiscount, offerDiscount, redoOrderWithCoupon, revertExpiredDiscounts } from "./descontos";
import { ensureReferralCode, processReferralRewards, referralLink } from "./indicacao";
import { overdueStats, resolveOverdueLink, runOverdueFunnel } from "./inadimplencia-funil";
import { autoReply, customerRepliedSince, MAX_OUTBOUND_BYTES, sendFunnelMessage, sendQrCodeMessage } from "./whatsapp";
import type { Staff } from "./staff-auth";

/**
 * Funis automáticos no WhatsApp (D51): rotina de cada minuto que confere cada passo ligado e manda
 * a mensagem só para quem ainda está parado naquela etapa. Cada pedido recebe cada passo 1 vez só
 * (tabela wa_funnel_sends: enviada, pulada com o motivo, ou falhou).
 */

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

type Candidate = {
  order_id: string;
  customer_id: string;
  code: string;
  plan_name: string;
  sim_type: "esim" | "physical";
  status: string;
  device_status: string;
  contract_status: string | null;
  base_at: Date;
  full_name: string;
  email: string;
  phone_e164: string;
  opt_in: boolean;
  msisdn: string | null;
  installed_at: Date | null;
  first_amount: number | null;
  monthly: number;
  offer_valid: boolean;
  newer_order: boolean;
};

/** Pedidos que chegaram na hora do passo e ainda não passaram por ele. */
async function candidates(step: FunnelStep, enabledAt: Date, limit: number): Promise<Candidate[]> {
  return sql()<Candidate[]>`
    select * from (
      select o.id as order_id, o.customer_id, o.code, o.plan_snapshot->>'name' as plan_name, o.sim_type::text as sim_type,
             o.status::text as status, o.device_status::text as device_status, ct.status::text as contract_status,
             case ${step.base}::text
               when 'pedido_criado' then (select p.created_at from public.payments p where p.order_id = o.id and p.is_first_payment and p.provider = 'asaas')
               when 'pedido_expirou' then case when o.status = 'expirado' then o.expires_at end
               when 'pagou' then o.paid_at
               when 'contrato_enviado' then ct.sent_at
               when 'contrato_assinado' then ct.signed_at
               when 'qr_entregue' then q.delivered_at
               when 'linha_pronta' then case when o.sim_type = 'physical' then l.activated_at else q.installed_at end
               when 'ativada' then l.activated_at
             end as base_at,
             c.full_name, c.email::text as email, c.phone_e164, (c.whatsapp_opt_in_at is not null) as opt_in,
             l.msisdn, q.installed_at, o.monthly_price_cents as monthly,
             (select p.amount_cents from public.payments p where p.order_id = o.id and p.is_first_payment) as first_amount,
             exists (select 1 from public.order_discounts d where d.order_id = o.id and d.kind = 'cupom_pix' and d.valid_until > now()) as offer_valid,
             exists (select 1 from public.orders o2 where o2.customer_id = o.customer_id and o2.created_at > o.created_at
                     and o2.status not in ('rascunho', 'expirado', 'cancelado', 'cancelado_reembolso')) as newer_order
      from public.orders o
      join public.customers c on c.id = o.customer_id
      left join public.contracts ct on ct.order_id = o.id
      left join public.lines l on l.order_id = o.id
      left join public.esim_qr_codes q on q.order_id = o.id
      where not exists (select 1 from public.wa_funnel_sends s where s.order_id = o.id and s.step_key = ${step.key})
    ) x
    where x.base_at is not null
      and x.base_at >= ${enabledAt}
      and x.base_at + make_interval(mins => ${step.delayMin}::int) <= now()
    order by x.base_at
    limit ${limit}`;
}

/** O cliente ainda está parado na etapa deste passo? (se não, o passo é pulado) */
function stillStuck(step: FunnelStep, c: Candidate): string | null {
  if (step.funnel === "pix") {
    if (step.base === "pedido_criado" && c.status !== "aguardando_pagamento") return c.status === "expirado" ? "pedido expirou" : "já pagou";
    if (step.base === "pedido_expirou" && c.status !== "expirado") return "pedido não está expirado";
    if (c.newer_order) return "já fez outro pedido";
    if (step.key === "pix_cupom_acabando" && !c.offer_valid) return "sem cupom valendo";
    return null;
  }
  if (["cancelado", "cancelado_reembolso", "expirado"].includes(c.status)) return "pedido cancelado";
  if (step.base === "pagou" && step.key !== "pedido_pago" && !["pending", "invalid"].includes(c.device_status)) return "já enviou os dados";
  if (step.base === "contrato_enviado" && c.contract_status !== "sent") return "já assinou o contrato";
  if (step.key === "contrato_assinado" && c.status === "ativado") return "linha já ativada";
  if ((step.funnel === "linha" || step.funnel === "indicacao") && c.status !== "ativado") return "linha não está ativa";
  if (step.key === "esim_conseguiu" && c.installed_at) return "já instalou o eSIM";
  return null;
}

async function record(orderId: string, step: string, status: "enviada" | "pulada" | "falhou", reason: string | null, extra: { template?: string; messageId?: string; linkHash?: string } = {}) {
  await sql()`
    insert into public.wa_funnel_sends (order_id, step_key, status, reason, template_name, message_id, link_token_hash)
    values (${orderId}, ${step}, ${status}, ${reason}, ${extra.template ?? null}, ${extra.messageId ?? null}, ${extra.linkHash ?? null})
    on conflict (order_id, step_key) do update
      set status = excluded.status, reason = excluded.reason, template_name = excluded.template_name,
          message_id = excluded.message_id, link_token_hash = coalesce(excluded.link_token_hash, public.wa_funnel_sends.link_token_hash)`;
}

/**
 * Indicação (D72), na rotina de cada minuto — roda mesmo sem WhatsApp: linha do amigo ativada →
 * R$ 50 para quem indicou, liberados em 7 dias. Avisos só com o funil "Indique e ganhe" ligado.
 */
export async function runReferrals() {
  const [on] = await sql()<{ on: boolean }[]>`
    select exists (select 1 from public.wa_funnel_steps where key = 'indicacao_convite' and enabled) as on`;
  return processReferralRewards(Boolean(on?.on) && whatsappConfigured());
}

/** Rotina de cada minuto. */
export async function runFunnels(limit = 20): Promise<{ enviadas: number; puladas: number; falhas: number; skipped?: string }> {
  const out = { enviadas: 0, puladas: 0, falhas: 0 };
  if (!whatsappConfigured()) return { ...out, skipped: "whatsapp não configurado" };
  const enabled = await sql()<{ key: string; enabled_at: Date }[]>`
    select key, enabled_at from public.wa_funnel_steps where enabled and enabled_at is not null`;
  const now = new Date();
  await purgeOldQrCodes().catch(() => 0);
  await revertExpiredDiscounts().catch(() => 0);
  let budget = limit;
  for (const row of enabled) {
    const step = stepByKey(row.key);
    if (!step || budget <= 0 || step.funnel === "inadimplencia") continue; // inadimplência tem rotina própria (por fatura)
    if (!canSendNow(step, now)) continue; // fora do horário: espera
    for (const c of await candidates(step, row.enabled_at, budget)) {
      budget--;
      const msg = step.pick({ simType: c.sim_type, hour: hourInSaoPaulo(now) });
      const late = now.getTime() > c.base_at.getTime() + (step.delayMin + step.maxLateMin) * 60_000;
      const skip =
        (late ? "passou do horário (a rotina ficou parada)" : null) ??
        stillStuck(step, c) ??
        (!c.opt_in ? "sem aceite de WhatsApp no cadastro" : null) ??
        (step.reminder && (await customerRepliedSince(c.phone_e164, c.base_at)) ? "cliente respondeu (atendimento na Conversas)" : null);
      if (skip) {
        await record(c.order_id, step.key, "pulada", skip);
        out.puladas++;
        continue;
      }
      const values: Partial<Record<VarName, string>> = {
        nome: firstName(c.full_name), plano: c.plan_name, pedido: shortOrderNumber(c.code), email: maskEmail(c.email),
        numero: c.msisdn ? formatMsisdn(c.msisdn) : "",
        valor: formatBRL(c.first_amount ?? c.monthly),
        valor_desconto: formatBRL(discountedCents(c.first_amount ?? c.monthly, c.monthly, PIX_COUPON.percent)),
      };
      // Cupom: a oferta é registrada antes do envio (vale 24 h; guardado 3 dias quando o pedido expira)
      if (step.key === "pix_cupom") await offerDiscount(c.order_id, "cupom_pix", PIX_COUPON.percent, PIX_COUPON.hours);
      if (step.key === "pix_expirou") await offerDiscount(c.order_id, "cupom_refazer", PIX_COUPON.percent, PIX_COUPON.keepDaysAfterExpiry * 24);
      const token = msg.link ? randomBytes(32).toString("base64url") : null;
      const linkUrl = token ? `${env().APP_URL.replace(/\/$/, "")}/f/${token}` : null;
      const text = fillBody(msg.body, values);
      const r = await sendFunnelMessage({
        customerId: c.customer_id,
        phone: c.phone_e164,
        step: step.key,
        templateName: msg.name,
        text,
        components: sendComponents(msg, values, token),
        fallbackText: linkUrl ? `${text}\n\n👉 ${msg.link!.text}: ${linkUrl}` : text,
        dedupeKey: `funil:${step.key}:${c.order_id}`,
      });
      if (r.waitTemplate) continue; // modelo ainda em análise na Meta: tenta no próximo minuto (até passar do horário)
      if (r.skipped) {
        await record(c.order_id, step.key, "pulada", r.skipped);
        out.puladas++;
      } else if (r.ok) {
        await record(c.order_id, step.key, "enviada", null, { template: msg.name, messageId: r.messageId, linkHash: token ? hashToken(token) : undefined });
        out.enviadas++;
      } else {
        await record(c.order_id, step.key, "falhou", r.message.slice(0, 300), { template: msg.name, messageId: r.messageId });
        out.falhas++;
      }
    }
  }
  // Inadimplência (D55): por fatura vencida
  const inad = await runOverdueFunnel(enabled).catch((e) => {
    console.error(`[inadimplência] ${e instanceof Error ? e.message : String(e)}`);
    return { enviadas: 0, puladas: 0 };
  });
  out.enviadas += inad.enviadas;
  out.puladas += inad.puladas;
  return out;
}

/** Clique no botão da mensagem (/f/<token>): conta e devolve para onde levar o cliente. */
export async function resolveFunnelLink(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const [s] = await sql()<{ order_id: string; step_key: string }[]>`
    update public.wa_funnel_sends set clicks = clicks + 1, clicked_at = coalesce(clicked_at, now())
    where link_token_hash = ${hashToken(token)}
    returning order_id, step_key`;
  if (!s) return resolveOverdueLink(hashToken(token)); // botões dos avisos de fatura em atraso
  // Acesso novo ao pedido, criado só na hora do clique (como o link do e-mail)
  const step = stepByKey(s.step_key);
  // Avisos de indicação (D72): o botão abre a Área do Cliente de QUEM INDICOU (o pedido é do amigo)
  if (s.step_key === "indicacao_ganhou" || s.step_key === "indicacao_liberado") {
    const [ref] = await sql()<{ id: string }[]>`
      select o2.id from public.orders o join public.orders o2 on o2.customer_id = o.referred_by
      where o.id = ${s.order_id} and o2.status = 'ativado' order by o2.activated_at desc nulls last limit 1`;
    if (!ref) return "/minha-area";
    const t = await sql().begin((tx) => issueAccessToken(tx, ref.id, "whatsapp"));
    return `/acesso/${t}?para=area#indique`;
  }
  const target = step ? messagesOfStep(step).find((m) => m.link)?.link?.target : "ativacao";
  if (target === "refazer") {
    // Pedido expirado: refaz com os mesmos dados e o cupom já aplicado (ou abre o que ele já refez)
    const novo = await redoOrderWithCoupon(s.order_id);
    if (novo) return `/acesso/${novo.accessToken}?para=pagar`;
    const [aberto] = await sql()<{ id: string }[]>`
      select o2.id from public.orders o2 join public.orders o on o.customer_id = o2.customer_id
      where o.id = ${s.order_id} and o2.created_at > o.created_at and o2.status = 'aguardando_pagamento'
      order by o2.created_at desc limit 1`;
    if (!aberto) return "/#planos";
    const t = await sql().begin((tx) => issueAccessToken(tx, aberto.id, "whatsapp"));
    return `/acesso/${t}?para=pagar`;
  }
  if (target === "compartilhar") {
    // Abre o WhatsApp do cliente com a mensagem pronta e o link pessoal de indicação
    const [o] = await sql()<{ customer_id: string; referred_by: string | null }[]>`select customer_id, referred_by from public.orders where id = ${s.order_id}`;
    const who = o?.customer_id;
    const code = who ? await ensureReferralCode(who) : null;
    return code ? `https://wa.me/?text=${encodeURIComponent(referralShareText(referralLink(code)))}` : "/";
  }
  if (target === "cupom") await applyDiscount(s.order_id, "cupom_pix");
  const access = await sql().begin((tx) => issueAccessToken(tx, s.order_id, "whatsapp"));
  return target === "area" ? `/acesso/${access}?para=area` : target === "pagar" || target === "cupom" ? `/acesso/${access}?para=pagar` : `/acesso/${access}`;
}

// -------------------------------------------------------------------------------------------------
// Painel → Funis
// -------------------------------------------------------------------------------------------------

export type StepStats = { enviadas: number; entregues: number; lidas: number; cliques: number; avancaram: number; puladas: number; falhas: number };
export type TemplateState = "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" | "NAO_CRIADO" | "SEM_CONEXAO";

export async function funnelOverview() {
  const [steps, stats] = await Promise.all([
    sql()<{ key: string; enabled: boolean; enabled_at: Date | null }[]>`select key, enabled, enabled_at from public.wa_funnel_steps`,
    sql()<({ step_key: string } & StepStats)[]>`
      select s.step_key,
             count(*) filter (where s.status = 'enviada')::int as enviadas,
             count(*) filter (where s.status = 'enviada' and m.status in ('entregue', 'lida'))::int as entregues,
             count(*) filter (where s.status = 'enviada' and m.status = 'lida')::int as lidas,
             count(*) filter (where s.clicks > 0)::int as cliques,
             count(*) filter (where s.status = 'enviada' and (
               (s.step_key like 'ativacao%' and o.device_status in ('submitted', 'confirmed')) or
               (s.step_key in ('contrato_10min', 'contrato_2h', 'contrato_24h') and ct.status = 'signed') or
               (s.step_key = 'esim_conseguiu' and q.installed_at is not null) or
               (s.step_key like 'pix%' and (o.paid_at is not null or exists (
                 select 1 from public.orders o2 where o2.customer_id = o.customer_id and o2.created_at > o.created_at and o2.paid_at is not null)))))::int as avancaram,
             count(*) filter (where s.status = 'pulada')::int as puladas,
             count(*) filter (where s.status = 'falhou')::int as falhas
      from public.wa_funnel_sends s
      join public.orders o on o.id = s.order_id
      left join public.contracts ct on ct.order_id = o.id
      left join public.esim_qr_codes q on q.order_id = o.id
      left join public.wa_messages m on m.id = s.message_id
      group by s.step_key`,
  ]);
  let templates: Map<string, TemplateState> | null = null;
  let templatesError: string | null = null;
  if (whatsappConfigured()) {
    try {
      const raw = await whatsapp.listTemplatesCached(true);
      templates = new Map(raw.filter((t) => t.name).map((t) => [t.name!, (t.status ?? "PENDING") as TemplateState]));
    } catch (e) {
      templatesError = e instanceof Error ? e.message : String(e);
    }
  }
  for (const o of await overdueStats().catch(() => [])) stats.push(o);
  const zero: StepStats = { enviadas: 0, entregues: 0, lidas: 0, cliques: 0, avancaram: 0, puladas: 0, falhas: 0 };
  return {
    templatesError,
    steps: STEPS.map((s) => {
      const row = steps.find((x) => x.key === s.key);
      const st = stats.find((x) => x.step_key === s.key);
      return {
        key: s.key,
        enabled: row?.enabled ?? false,
        enabledAt: row?.enabled_at ?? null,
        stats: st ? { ...zero, ...st } : zero,
        // Todas as mensagens que o passo pode mandar (ex.: eSIM e chip físico)
        messages: messagesOfStep(s).map((m) => ({
          name: m.name,
          state: (templates ? (templates.get(m.name) ?? "NAO_CRIADO") : "SEM_CONEXAO") as TemplateState,
        })),
      };
    }),
  };
}

/** Clientes travados (o funil já mandou o último lembrete): para o dono ligar. */
export async function stuckCustomers() {
  return sql()<{ order_id: string; code: string; full_name: string; etapa: string; desde: Date }[]>`
    select o.id as order_id, o.code, c.full_name, 'Não enviou os dados de ativação' as etapa, o.paid_at as desde
    from public.orders o join public.customers c on c.id = o.customer_id
    where o.paid_at < now() - interval '3 days' and o.paid_at > now() - interval '30 days'
      and o.device_status in ('pending', 'invalid') and o.status not in ('cancelado', 'cancelado_reembolso', 'expirado', 'ativado')
    union all
    select o.id, o.code, c.full_name, 'Não assinou o contrato', ct.sent_at
    from public.orders o join public.customers c on c.id = o.customer_id join public.contracts ct on ct.order_id = o.id
    where ct.status = 'sent' and ct.sent_at < now() - interval '24 hours' and ct.sent_at > now() - interval '30 days'
      and o.status not in ('cancelado', 'cancelado_reembolso', 'expirado', 'ativado')
    order by desde
    limit 50`;
}

export async function setStepEnabled(staff: Staff, key: string, enabled: boolean) {
  if (!stepByKey(key)) throw new Error("passo desconhecido");
  // Ao ligar, só valem os eventos de agora em diante (não manda para pedidos antigos)
  await sql()`
    insert into public.wa_funnel_steps (key, enabled, enabled_at, updated_by, updated_at)
    values (${key}, ${enabled}, ${enabled ? new Date() : null}, ${staff.id}, now())
    on conflict (key) do update
      set enabled = excluded.enabled,
          enabled_at = case when excluded.enabled and not public.wa_funnel_steps.enabled then now() else public.wa_funnel_steps.enabled_at end,
          updated_by = excluded.updated_by, updated_at = now()`;
}

/** Cria na Meta os modelos que ainda não existem (vão para análise; aprovação de minutos a 1 dia). */
export async function createMissingTemplates(): Promise<{ criados: string[]; erros: string[] }> {
  const existing = new Set((await whatsapp.listTemplatesCached(true)).map((t) => t.name));
  const criados: string[] = [];
  const erros: string[] = [];
  for (const m of ALL_MESSAGES) {
    if (existing.has(m.name)) continue;
    try {
      await whatsapp.createTemplate(metaTemplatePayload(m, env().APP_URL));
      criados.push(m.label);
    } catch (e) {
      erros.push(`${m.label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { criados, erros };
}

// -------------------------------------------------------------------------------------------------
// Funil 4 · QR code do eSIM (D52)
// -------------------------------------------------------------------------------------------------

export type QrState = { uploadedAt: Date; deliveredAt: Date | null; installedAt: Date | null; promptedAt: Date | null } | null;

export async function esimQrState(orderId: string): Promise<QrState> {
  const [q] = await sql()<{ uploaded_at: Date; delivered_at: Date | null; installed_at: Date | null; prompted_at: Date | null }[]>`
    select q.uploaded_at, q.delivered_at, q.installed_at,
           (select s.created_at from public.wa_funnel_sends s where s.order_id = q.order_id and s.step_key = 'esim_pronto' and s.status = 'enviada') as prompted_at
    from public.esim_qr_codes q where q.order_id = ${orderId}`;
  return q ? { uploadedAt: q.uploaded_at, deliveredAt: q.delivered_at, installedAt: q.installed_at, promptedAt: q.prompted_at } : null;
}

/** Entrega o QR guardado no WhatsApp do cliente (dentro da janela de 24 h). */
async function deliverQr(orderId: string): Promise<{ ok: boolean; message: string; windowClosed?: boolean }> {
  const [o] = await sql()<{ customer_id: string; full_name: string; phone_e164: string; file: Uint8Array | null; mime: string; delivered_at: Date | null }[]>`
    select o.customer_id, c.full_name, c.phone_e164, q.file_encrypted as file, q.mime, q.delivered_at
    from public.esim_qr_codes q join public.orders o on o.id = q.order_id join public.customers c on c.id = o.customer_id
    where q.order_id = ${orderId}`;
  if (!o?.file) return { ok: false, message: "QR code não encontrado. Envie de novo." };
  const r = await sendQrCodeMessage({
    customerId: o.customer_id,
    phone: o.phone_e164,
    bytes: decryptBytes(o.file, env().FIELD_ENCRYPTION_KEY),
    mime: o.mime,
    caption: QR_CAPTION(firstName(o.full_name), o.mime === "application/pdf"),
    buttons: [{ id: "esim_instalei", title: BTN.instalei }, { id: "esim_ajuda", title: BTN.ajuda }],
    dedupeKey: `esim_qr:${orderId}:${Date.now()}`,
  });
  if (r.windowClosed) return { ok: false, message: "janela fechada", windowClosed: true };
  if (!r.ok) return { ok: false, message: r.message };
  await sql()`update public.esim_qr_codes set delivered_at = now() where order_id = ${orderId}`;
  await record(orderId, "esim_qr", "enviada", null, { messageId: r.messageId });
  return { ok: true, message: "QR code enviado no WhatsApp do cliente." };
}

/**
 * Dono subiu o QR code do eSIM no pedido (linha já ativada). Conversa aberta → vai na hora.
 * Fechada → manda o aviso "Receber QR code" e entrega quando o cliente tocar.
 */
export async function sendEsimQr(staff: Staff, orderId: string, file: { bytes: Uint8Array; mime: string }): Promise<{ ok: boolean; message: string }> {
  const mime = file.mime.split(";")[0]!.trim().toLowerCase();
  if (!["application/pdf", "image/png", "image/jpeg"].includes(mime)) return { ok: false, message: "Envie o PDF da Vivo com o QR code (ou uma imagem PNG/JPG)." };
  if (file.bytes.byteLength === 0 || file.bytes.byteLength > MAX_OUTBOUND_BYTES) return { ok: false, message: "Arquivo vazio ou maior que 3,5 MB." };
  const [o] = await sql()<{ sim_type: string; status: string; customer_id: string; full_name: string; phone_e164: string; plan_name: string; code: string }[]>`
    select o.sim_type::text, o.status::text, o.customer_id, c.full_name, c.phone_e164, o.plan_snapshot->>'name' as plan_name, o.code
    from public.orders o join public.customers c on c.id = o.customer_id where o.id = ${orderId}`;
  if (!o) return { ok: false, message: "Pedido não encontrado." };
  if (o.sim_type !== "esim") return { ok: false, message: "Este pedido é de chip físico." };
  if (o.status !== "ativado") return { ok: false, message: "Ative a linha antes de enviar o QR code." };
  await sql()`
    insert into public.esim_qr_codes (order_id, file_encrypted, mime, uploaded_by)
    values (${orderId}, ${encryptBytes(file.bytes, env().FIELD_ENCRYPTION_KEY)}, ${mime}, ${staff.id})
    on conflict (order_id) do update
      set file_encrypted = excluded.file_encrypted, mime = excluded.mime, uploaded_by = excluded.uploaded_by,
          uploaded_at = now(), delivered_at = null, installed_at = null`;
  // QR novo: o "Conseguiu instalar?" pode sair de novo
  await sql()`delete from public.wa_funnel_sends where order_id = ${orderId} and step_key in ('esim_conseguiu', 'esim_qr', 'esim_pronto')`;
  const r = await deliverQr(orderId);
  if (r.ok || !r.windowClosed) return r;
  // Conversa fechada: aviso aprovado com o botão "Receber QR code"
  const m = MESSAGES.esimPronto;
  const values = { nome: firstName(o.full_name) };
  const s = await sendFunnelMessage({
    customerId: o.customer_id, phone: o.phone_e164, step: "esim_pronto", templateName: m.name,
    text: fillBody(m.body, values), components: sendComponents(m, values, null), fallbackText: fillBody(m.body, values),
    dedupeKey: `esim_pronto:${orderId}:${Date.now()}`,
  });
  if (s.waitTemplate) return { ok: false, message: "O cliente não fala com a gente há mais de 24 h e o modelo \"eSIM pronto\" ainda não foi aprovado pela Meta. O QR ficou guardado: ele vai assim que o cliente mandar mensagem." };
  if (!s.ok) return { ok: false, message: s.skipped ?? s.message };
  await record(orderId, "esim_pronto", "enviada", null, { template: m.name, messageId: s.messageId });
  return { ok: true, message: "O cliente não fala com a gente há mais de 24 h: mandamos o aviso \"Receber QR code\". O QR vai assim que ele tocar." };
}

/** Cliente tocou num botão dos funis (ou escreveu exatamente o texto dele). */
export async function handleFunnelReply(contactId: string, conversationId: string, text: string | null): Promise<void> {
  if (!text || text.length > 40) return;
  const recebeQr = matchButton(text, BTN.receberQr);
  const instalei = matchButton(text, BTN.instalei);
  const otimo = matchButton(text, BTN.tudoOtimo);
  if (!recebeQr && !instalei && !otimo) return;
  // Pelo celular (e não por um cliente só): a mesma pessoa pode ter comprado linhas para a família
  const [ct] = await sql()<{ wa_id: string }[]>`select wa_id from public.wa_contacts where id = ${contactId}`;
  if (!ct) return;
  const local = ct.wa_id.startsWith("55") ? ct.wa_id.slice(2) : ct.wa_id;
  const sem9 = local.length === 11 ? `${local.slice(0, 2)}${local.slice(3)}` : local;
  const phones = [`+55${local}`, `+55${sem9}`];
  if (recebeQr) {
    const [q] = await sql()<{ order_id: string }[]>`
      select q.order_id from public.esim_qr_codes q join public.orders o on o.id = q.order_id join public.customers c on c.id = o.customer_id
      where c.phone_e164 = any(${phones}) and q.file_encrypted is not null and q.delivered_at is null
      order by q.uploaded_at desc limit 1`;
    if (q) await deliverQr(q.order_id);
    return;
  }
  if (instalei) {
    // A mensagem "linha ativa" sai na rotina do próximo minuto (passo 4.2, dentro da janela)
    await sql()`
      update public.esim_qr_codes set installed_at = now()
      where order_id = (select q.order_id from public.esim_qr_codes q join public.orders o on o.id = q.order_id join public.customers c on c.id = o.customer_id
                        where c.phone_e164 = any(${phones}) and q.delivered_at is not null and q.installed_at is null
                        order by q.delivered_at desc limit 1)`;
    return;
  }
  // "Tudo ótimo" depois do "Tudo funcionando?": agradece e já convida para indicar (de graça, na janela)
  const [o] = await sql()<{ full_name: string; order_id: string; customer_id: string }[]>`
    select c.full_name, o.id as order_id, o.customer_id from public.wa_funnel_sends s join public.orders o on o.id = s.order_id join public.customers c on c.id = o.customer_id
    where c.phone_e164 = any(${phones}) and s.step_key = 'linha_3dias' and s.status = 'enviada'
    order by s.created_at desc limit 1`;
  if (!o) return;
  const nome = firstName(o.full_name);
  const [conv] = await sql()<{ on: boolean }[]>`select enabled as on from public.wa_funnel_steps where key = 'indicacao_convite'`;
  const code = conv?.on ? await ensureReferralCode(o.customer_id) : null;
  if (code) {
    const r = await autoReply(conversationId, INVITE_REPLY(nome, referralLink(code)), "indicacao_convite", true);
    if (r.ok) await record(o.order_id, "indicacao_convite", "enviada", "convite na resposta ao \"Tudo ótimo\"", { messageId: r.messageId });
  } else {
    await autoReply(conversationId, THANKS_REPLY(nome), "linha_3dias_ok", true);
  }
}

/** Apaga as imagens de QR entregues há mais de 30 dias (o histórico fica). */
export async function purgeOldQrCodes(): Promise<number> {
  const r = await sql()`update public.esim_qr_codes set file_encrypted = null where file_encrypted is not null and delivered_at < now() - interval '30 days'`;
  return r.count;
}
