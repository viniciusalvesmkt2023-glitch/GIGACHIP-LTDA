import "server-only";
import { buildTemplateComponents, findTemplate, normalizeTemplates, renderMessageBody, validateVariables, type InboxTemplate, type VariableValues } from "@/lib/domain/whatsapp-templates";
import { whatsapp, whatsappConfigured, WhatsAppError } from "@/lib/integrations/whatsapp/client";
import {
  friendlyMetaError, isOptIn, isOptOut, parseMetaWebhook, shouldApplyStatus, waIdBrasil, windowState, type InboundMessage, type StatusUpdate,
} from "@/lib/integrations/whatsapp/mapping";
import { shortOrderNumber } from "@/lib/domain/money";
import { sql } from "./db";
import { env } from "./env";
import type { Staff } from "./staff-auth";

/**
 * Caixa de conversas do WhatsApp (API oficial da Meta — D47).
 * - O aviso (webhook) da Meta grava mensagens recebidas e os tiques (enviada/entregue/lida/falhou).
 * - O número é ligado ao cliente da Gigachip pelo celular do cadastro, para mostrar o pedido.
 * - Responder: texto livre só dentro de 24 h da última mensagem do cliente; fora disso, modelo aprovado.
 */

const preview = (t: string | null) => (t ?? "").replace(/\s+/g, " ").slice(0, 120);

/** Liga o contato ao cliente do site pelo celular (com e sem o 9). */
async function customerIdFor(waId: string): Promise<string | null> {
  const local = waId.startsWith("55") ? waId.slice(2) : waId;
  const sem9 = local.length === 11 ? `${local.slice(0, 2)}${local.slice(3)}` : local;
  const [c] = await sql()<{ id: string }[]>`
    select id from public.customers
    where phone_e164 in (${`+55${local}`}, ${`+55${sem9}`})
    order by created_at desc limit 1`;
  return c?.id ?? null;
}

async function ensureConversation(waId: string, name: string | null): Promise<{ contactId: string; conversationId: string }> {
  const customerId = await customerIdFor(waId);
  const [contact] = await sql()<{ id: string }[]>`
    insert into public.wa_contacts (wa_id, name, customer_id) values (${waId}, ${name}, ${customerId})
    on conflict (wa_id) do update
      set name = coalesce(excluded.name, public.wa_contacts.name),
          customer_id = coalesce(public.wa_contacts.customer_id, excluded.customer_id)
    returning id`;
  const [conv] = await sql()<{ id: string }[]>`
    insert into public.wa_conversations (contact_id) values (${contact.id})
    on conflict (contact_id) do update set contact_id = excluded.contact_id
    returning id`;
  return { contactId: contact.id, conversationId: conv.id };
}

async function saveInbound(m: InboundMessage) {
  const waId = waIdBrasil(m.from) ?? m.from;
  const { contactId, conversationId } = await ensureConversation(waId, m.profileName);
  const [inserted] = await sql()<{ id: string }[]>`
    insert into public.wa_messages (conversation_id, direction, wa_message_id, type, text_body, media, status, wa_timestamp)
    values (${conversationId}, 'entrada', ${m.waMessageId}, ${m.type}, ${m.text}, ${sql().json(m.media as never)}, 'recebida', ${m.timestamp})
    on conflict (wa_message_id) do nothing
    returning id`;
  if (!inserted) return; // aviso repetido
  await sql()`
    update public.wa_conversations
    set last_message_at = greatest(coalesce(last_message_at, '-infinity'), ${m.timestamp}),
        last_inbound_at = greatest(coalesce(last_inbound_at, '-infinity'), ${m.timestamp}),
        window_expires_at = greatest(coalesce(window_expires_at, '-infinity'), ${m.timestamp}::timestamptz + interval '24 hours'),
        unread_count = unread_count + 1,
        last_message_preview = ${preview(m.text)},
        status = 'aberta'
    where id = ${conversationId}`;
  if (isOptOut(m.text)) {
    await sql()`update public.wa_contacts set opted_out_at = now() where id = ${contactId} and opted_out_at is null`;
  } else if (isOptIn(m.text)) {
    await sql()`update public.wa_contacts set opted_out_at = null where id = ${contactId}`;
  }
}

async function saveStatus(s: StatusUpdate) {
  const [msg] = await sql()<{ id: string; status: string }[]>`select id, status from public.wa_messages where wa_message_id = ${s.waMessageId}`;
  if (!msg || !shouldApplyStatus(msg.status, s.status)) return;
  await sql()`
    update public.wa_messages set status = ${s.status}, error = coalesce(${s.error}, error)
    where id = ${msg.id} and status = ${msg.status}`;
}

/** Processa o aviso (webhook) da Meta já conferido. */
export async function ingestWhatsAppWebhook(body: unknown): Promise<{ messages: number; statuses: number }> {
  const { messages, statuses } = parseMetaWebhook(body, env().WHATSAPP_PHONE_NUMBER_ID ?? null);
  for (const m of messages) await saveInbound(m);
  for (const s of statuses) await saveStatus(s);
  return { messages: messages.length, statuses: statuses.length };
}

// ---------------------------------------------------------------------------------------------
// Painel
// ---------------------------------------------------------------------------------------------

export type ConversationItem = {
  id: string;
  waId: string;
  name: string;
  unread: number;
  lastAt: Date | null;
  preview: string | null;
  window: ReturnType<typeof windowState>;
  optedOut: boolean;
  orderCode: string | null;
};

export async function listConversations(filter: { q?: string; unread?: boolean }): Promise<ConversationItem[]> {
  const q = filter.q?.trim() || null;
  const digits = q?.replace(/\D/g, "") || null;
  const rows = await sql()<{
    id: string; wa_id: string; name: string | null; customer_name: string | null; unread_count: number; last_message_at: Date | null;
    last_message_preview: string | null; window_expires_at: Date | null; opted_out_at: Date | null; code: string | null;
  }[]>`
    select v.id, ct.wa_id, ct.name, cu.full_name as customer_name, v.unread_count, v.last_message_at, v.last_message_preview,
           v.window_expires_at, ct.opted_out_at, o.code
    from public.wa_conversations v
    join public.wa_contacts ct on ct.id = v.contact_id
    left join public.customers cu on cu.id = ct.customer_id
    left join lateral (select code from public.orders where customer_id = cu.id order by created_at desc limit 1) o on true
    where (${filter.unread ?? false} = false or v.unread_count > 0)
      and (${q}::text is null
           or ct.name ilike ${"%" + (q ?? "") + "%"} or cu.full_name ilike ${"%" + (q ?? "") + "%"}
           or (${digits}::text is not null and length(${digits ?? ""}) >= 4 and ct.wa_id like ${"%" + (digits ?? "") + "%"}))
    order by v.last_message_at desc nulls last
    limit 200`;
  return rows.map((r) => ({
    id: r.id,
    waId: r.wa_id,
    name: r.customer_name ?? r.name ?? `+${r.wa_id}`,
    unread: r.unread_count,
    lastAt: r.last_message_at,
    preview: r.last_message_preview,
    window: windowState(r.window_expires_at),
    optedOut: Boolean(r.opted_out_at),
    orderCode: r.code ? shortOrderNumber(r.code) : null,
  }));
}

export async function unreadConversations(): Promise<number> {
  const [r] = await sql()<{ n: number }[]>`select count(*)::int as n from public.wa_conversations where unread_count > 0`;
  return r?.n ?? 0;
}

export type ThreadMessage = {
  id: string;
  direction: "entrada" | "saida";
  type: string;
  text: string | null;
  templateName: string | null;
  status: string;
  error: string | null;
  at: Date;
  staffName: string | null;
};

export async function getConversation(conversationId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return null;
  const [c] = await sql()<{
    id: string; wa_id: string; name: string | null; window_expires_at: Date | null; opted_out_at: Date | null;
    customer_id: string | null; customer_name: string | null; email: string | null;
  }[]>`
    select v.id, ct.wa_id, ct.name, v.window_expires_at, ct.opted_out_at, cu.id as customer_id, cu.full_name as customer_name, cu.email::text as email
    from public.wa_conversations v
    join public.wa_contacts ct on ct.id = v.contact_id
    left join public.customers cu on cu.id = ct.customer_id
    where v.id = ${conversationId}`;
  if (!c) return null;
  const [messages, orders] = await Promise.all([
    sql()<{ id: string; direction: "entrada" | "saida"; type: string; text_body: string | null; template_name: string | null; status: string; error: string | null; at: Date; staff_name: string | null }[]>`
      select m.id, m.direction, m.type, m.text_body, m.template_name, m.status, m.error,
             coalesce(m.wa_timestamp, m.created_at) as at, s.name as staff_name
      from (select * from public.wa_messages where conversation_id = ${conversationId} order by created_at desc limit 300) m
      left join public.staff s on s.id = m.sent_by
      order by at`,
    c.customer_id
      ? sql()<{ id: string; code: string; status: string; plan_name: string }[]>`
          select id, code, status::text, plan_snapshot->>'name' as plan_name from public.orders
          where customer_id = ${c.customer_id} order by created_at desc limit 5`
      : Promise.resolve([]),
  ]);
  return {
    id: c.id,
    waId: c.wa_id,
    name: c.customer_name ?? c.name ?? `+${c.wa_id}`,
    profileName: c.name,
    window: windowState(c.window_expires_at),
    windowExpiresAt: c.window_expires_at,
    optedOut: Boolean(c.opted_out_at),
    customerEmail: c.email,
    orders: orders.map((o) => ({ id: o.id, code: shortOrderNumber(o.code), status: o.status, planName: o.plan_name })),
    messages: messages.map<ThreadMessage>((m) => ({
      id: m.id, direction: m.direction, type: m.type, text: m.text_body, templateName: m.template_name,
      status: m.status, error: friendlyMetaError(m.error) ?? m.error, at: m.at, staffName: m.staff_name,
    })),
  };
}

/** Abriu a conversa: zera as não lidas e avisa a Meta (tique azul para o cliente). */
export async function markConversationRead(conversationId: string) {
  const [r] = await sql()<{ unread_count: number }[]>`
    select unread_count from public.wa_conversations where id = ${conversationId}`;
  if (!r || r.unread_count === 0) return;
  await sql()`update public.wa_conversations set unread_count = 0 where id = ${conversationId}`;
  const [last] = await sql()<{ wa_message_id: string }[]>`
    select wa_message_id from public.wa_messages
    where conversation_id = ${conversationId} and direction = 'entrada' and wa_message_id is not null
    order by created_at desc limit 1`;
  if (last && whatsappConfigured()) await whatsapp.markRead(last.wa_message_id).catch(() => undefined);
}

type SendResult = { ok: boolean; message: string };

async function recordOutbound(
  staff: Staff | null,
  conversationId: string,
  fields: { text: string; type: "text" | "template"; templateName?: string; dedupeKey?: string },
  send: (to: string) => Promise<string>,
): Promise<SendResult> {
  const [c] = await sql()<{ wa_id: string }[]>`
    select ct.wa_id from public.wa_conversations v join public.wa_contacts ct on ct.id = v.contact_id where v.id = ${conversationId}`;
  if (!c) return { ok: false, message: "Conversa não encontrada." };
  const [row] = await sql()<{ id: string }[]>`
    insert into public.wa_messages (conversation_id, direction, type, text_body, template_name, status, sent_by, dedupe_key)
    values (${conversationId}, 'saida', ${fields.type}, ${fields.text}, ${fields.templateName ?? null}, 'pendente', ${staff?.id ?? null}, ${fields.dedupeKey ?? null})
    on conflict (dedupe_key) do nothing
    returning id`;
  if (!row) return { ok: true, message: "Mensagem já enviada." };
  try {
    const waMessageId = await send(c.wa_id);
    await sql()`update public.wa_messages set status = 'enviada', wa_message_id = ${waMessageId}, wa_timestamp = now() where id = ${row.id}`;
    await sql()`
      update public.wa_conversations set last_message_at = now(), last_message_preview = ${preview(fields.text)}, unread_count = 0
      where id = ${conversationId}`;
    return { ok: true, message: "Enviada." };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    await sql()`update public.wa_messages set status = 'falhou', error = ${detail.slice(0, 500)} where id = ${row.id}`;
    console.error(`[whatsapp] envio falhou: ${detail}`);
    return { ok: false, message: friendlyMetaError(detail) ?? `A Meta recusou: ${detail}` };
  }
}

/** Resposta em texto livre (só dentro da janela de 24 h). */
export async function sendReply(staff: Staff, conversationId: string, text: string, dedupeKey?: string): Promise<SendResult> {
  const body = text.trim();
  if (!body) return { ok: false, message: "Escreva a mensagem." };
  if (body.length > 4096) return { ok: false, message: "Mensagem muito longa (máx. 4096 caracteres)." };
  if (!whatsappConfigured()) return { ok: false, message: "WhatsApp ainda não configurado (Integrações)." };
  const [c] = await sql()<{ window_expires_at: Date | null }[]>`select window_expires_at from public.wa_conversations where id = ${conversationId}`;
  if (!c) return { ok: false, message: "Conversa não encontrada." };
  if (windowState(c.window_expires_at) === "fechada") {
    return { ok: false, message: "Passaram 24 h desde a última mensagem do cliente: escolha um modelo aprovado para reabrir a conversa." };
  }
  return recordOutbound(staff, conversationId, { text: body, type: "text", dedupeKey }, (to) => whatsapp.sendText(to, body));
}

let templatesCache: { at: number; list: InboxTemplate[] } | null = null;

/** Modelos APROVADOS da conta (guardados por 5 minutos). */
export async function approvedTemplates(force = false): Promise<InboxTemplate[]> {
  if (!force && templatesCache && Date.now() - templatesCache.at < 5 * 60_000) return templatesCache.list;
  const list = normalizeTemplates(await whatsapp.listTemplates());
  templatesCache = { at: Date.now(), list };
  return list;
}

/** Envia um modelo aprovado (funciona fora da janela de 24 h). */
export async function sendTemplateMessage(
  staff: Staff | null,
  conversationId: string,
  name: string,
  language: string,
  values: VariableValues,
  dedupeKey?: string,
): Promise<SendResult> {
  if (!whatsappConfigured()) return { ok: false, message: "WhatsApp ainda não configurado (Integrações)." };
  const template = findTemplate(await approvedTemplates(), name, language);
  if (!template) return { ok: false, message: "Modelo não encontrado ou ainda não aprovado pela Meta." };
  const v = validateVariables(template, values);
  if (!v.ok) return { ok: false, message: `Preencha: ${v.missing.join(", ")}.` };
  const components = buildTemplateComponents(template, values);
  return recordOutbound(
    staff,
    conversationId,
    { text: renderMessageBody(template, values), type: "template", templateName: template.name, dedupeKey },
    (to) => whatsapp.sendTemplate(to, template.name, template.language, components),
  );
}

/** Abre (ou acha) a conversa de um cliente do site, pelo celular do cadastro. */
export async function conversationForCustomer(customerId: string): Promise<string | null> {
  const [c] = await sql()<{ phone_e164: string; full_name: string }[]>`select phone_e164, full_name from public.customers where id = ${customerId}`;
  const waId = waIdBrasil(c?.phone_e164);
  if (!c || !waId) return null;
  const { conversationId } = await ensureConversation(waId, null);
  await sql()`update public.wa_contacts set customer_id = ${customerId} where wa_id = ${waId} and customer_id is null`;
  return conversationId;
}

export { WhatsAppError };
