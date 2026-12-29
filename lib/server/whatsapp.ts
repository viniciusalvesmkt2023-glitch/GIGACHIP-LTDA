import "server-only";
import { after } from "next/server";
import { buildTemplateComponents, findTemplate, normalizeTemplates, renderMessageBody, validateVariables, type InboxTemplate, type VariableValues } from "@/lib/domain/whatsapp-templates";
import { whatsapp, whatsappConfigured, WhatsAppError } from "@/lib/integrations/whatsapp/client";
import {
  friendlyMetaError, isOptIn, isOptOut, parseMetaWebhook, shouldApplyStatus, waIdBrasil, windowState, type InboundMessage, type StatusUpdate,
} from "@/lib/integrations/whatsapp/mapping";
import { shortOrderNumber } from "@/lib/domain/money";
import { casaFiltro, situacaoCliente } from "@/lib/domain/wa-situacao";
import { totalMensalCents } from "@/lib/domain/watch-tv";
import { isFunnelTemplate } from "@/lib/domain/funis";
import { sql } from "./db";
import { env } from "./env";
import { decryptBytes, encryptBytes } from "./crypto";
import { createHash } from "node:crypto";
import { MEDIA_TYPES } from "@/lib/integrations/whatsapp/mapping";
import { mediaTypeForMime, META_MAX_BYTES, META_MAX_CAPTION, metaCaptionAllowed, sanitizeFilename, type WhatsAppMediaType } from "@/lib/domain/audio/meta-media";
import { prepareRecordedVoiceAudio } from "@/lib/domain/audio/webm-ogg";
import { normalizeOutboundAudio } from "@/lib/domain/audio/normalize";
import { detectAudioCodec } from "@/lib/domain/audio/diagnostics";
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
        status = case when status = 'aberta' then 'aberta' else 'nova' end,
        resolved_at = null
    where id = ${conversationId}`;
  // Botões dos funis ("Receber QR code", "Instalei", "Tudo ótimo") — import dinâmico para evitar ciclo
  try {
    const { handleFunnelReply } = await import("./funis");
    await handleFunnelReply(contactId, conversationId, m.text);
  } catch (e) {
    console.error(`[funis] resposta: ${e instanceof Error ? e.message : String(e)}`);
  }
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

export type ConvState = "silenciosa" | "nova" | "aberta" | "resolvida";
export const TAB_STATE = { abertos: "aberta", novas: "nova", resolvidas: "resolvida" } as const;

export type ConversationItem = {
  id: string;
  waId: string;
  name: string;
  firstName: string;
  unread: number;
  lastAt: Date | null;
  preview: string | null;
  lastFromUs: boolean;
  window: ReturnType<typeof windowState>;
  optedOut: boolean;
  orderCode: string | null;
  situacao: ReturnType<typeof situacaoCliente>;
  status: ConvState;
};

/** Lista da Central: uma aba (estado) ou a busca em todas as conversas. */
export async function listConversations(filter: { q?: string; status?: ConvState | null; situacao?: string }): Promise<ConversationItem[]> {
  const q = filter.q?.trim() || null;
  const digits = q?.replace(/\D/g, "") || null;
  const status = q ? null : (filter.status ?? null);
  const rows = await sql()<{
    id: string; wa_id: string; name: string | null; customer_name: string | null; unread_count: number; last_message_at: Date | null;
    last_message_preview: string | null; window_expires_at: Date | null; opted_out_at: Date | null; code: string | null;
    order_status: string | null; line_status: string | null; last_dir: string | null; status: ConvState;
  }[]>`
    select v.id, ct.wa_id, ct.name, cu.full_name as customer_name, v.unread_count, v.last_message_at, v.last_message_preview,
           v.window_expires_at, ct.opted_out_at, o.code, o.status as order_status, l.status::text as line_status, lm.direction as last_dir, v.status
    from public.wa_conversations v
    join public.wa_contacts ct on ct.id = v.contact_id
    left join public.customers cu on cu.id = ct.customer_id
    left join lateral (select id, code, status::text as status from public.orders where customer_id = cu.id order by created_at desc limit 1) o on true
    left join lateral (select status from public.lines where order_id = o.id limit 1) l on true
    left join lateral (select direction from public.wa_messages where conversation_id = v.id order by created_at desc limit 1) lm on true
    where (${status}::text is null or v.status = ${status})
      and (${q}::text is null
           or ct.name ilike ${"%" + (q ?? "") + "%"} or cu.full_name ilike ${"%" + (q ?? "") + "%"}
           or (${digits}::text is not null and length(${digits ?? ""}) >= 4 and ct.wa_id like ${"%" + (digits ?? "") + "%"}))
    order by v.last_message_at desc nulls last
    limit 200`;
  return rows
    .map((r) => {
      const name = r.customer_name ?? r.name ?? `+${r.wa_id}`;
      return {
        id: r.id,
        waId: r.wa_id,
        name,
        firstName: r.customer_name ? r.customer_name.split(/\s+/)[0]! : name,
        unread: r.unread_count,
        lastAt: r.last_message_at,
        preview: r.last_message_preview,
        lastFromUs: r.last_dir === "saida",
        window: windowState(r.window_expires_at),
        optedOut: Boolean(r.opted_out_at),
        orderCode: r.code ? shortOrderNumber(r.code) : null,
        situacao: situacaoCliente(r.order_status, r.line_status),
        status: r.status,
      };
    })
    .filter((c) => casaFiltro(c.situacao.cat, filter.situacao ?? "all"));
}

/** Quantas conversas em cada aba. */
export async function conversationCounts(): Promise<Record<ConvState, number>> {
  const rows = await sql()<{ status: ConvState; n: number }[]>`select status, count(*)::int as n from public.wa_conversations group by status`;
  const out: Record<ConvState, number> = { silenciosa: 0, nova: 0, aberta: 0, resolvida: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** Número do menu: conversas novas (falta aceitar) + abertas com mensagem não lida. */
export async function unreadConversations(): Promise<number> {
  const [r] = await sql()<{ n: number }[]>`
    select count(*)::int as n from public.wa_conversations where status = 'nova' or (status = 'aberta' and unread_count > 0)`;
  return r?.n ?? 0;
}

/** Aceitar (Não lidas → Abertos), resolver (→ Resolvidas) ou reabrir (→ Abertos). */
export async function setConversationStatus(conversationId: string, to: "aberta" | "resolvida") {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return;
  if (to === "resolvida") {
    await sql()`update public.wa_conversations set status = 'resolvida', resolved_at = now(), unread_count = 0 where id = ${conversationId}`;
  } else {
    await sql()`update public.wa_conversations set status = 'aberta', resolved_at = null where id = ${conversationId}`;
  }
}

/** Abertas em que a última mensagem foi nossa (e não falhou): dá para fechar de uma vez. */
export async function answeredOpenIds(): Promise<string[]> {
  const rows = await sql()<{ id: string }[]>`
    select v.id from public.wa_conversations v
    cross join lateral (select direction, status from public.wa_messages where conversation_id = v.id order by created_at desc limit 1) m
    where v.status = 'aberta' and m.direction = 'saida' and m.status <> 'falhou'`;
  return rows.map((r) => r.id);
}

export async function closeAnswered(): Promise<number> {
  const ids = await answeredOpenIds();
  if (!ids.length) return 0;
  const r = await sql()`
    update public.wa_conversations set status = 'resolvida', resolved_at = now(), unread_count = 0
    where id = any(${ids}::uuid[]) and status = 'aberta'`;
  return r.count;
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
  /** Passo do funil automático que mandou a mensagem (D51). */
  funnelStep: string | null;
  /** Arquivo da mensagem (foto, áudio, vídeo, documento) — null se for só texto. */
  media: { kind: string; mime: string | null; filename: string | null; caption: string | null; download: string; voice: boolean; size: number | null } | null;
};

export async function getConversation(conversationId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return null;
  const [c] = await sql()<{
    id: string; wa_id: string; name: string | null; window_expires_at: Date | null; opted_out_at: Date | null;
    customer_id: string | null; customer_name: string | null; email: string | null; status: ConvState; whatsapp_opt_in_at: Date | null; customer_since: Date | null;
  }[]>`
    select v.id, ct.wa_id, ct.name, v.window_expires_at, ct.opted_out_at, cu.id as customer_id, cu.full_name as customer_name, cu.email::text as email,
           v.status, cu.whatsapp_opt_in_at, cu.created_at as customer_since
    from public.wa_conversations v
    join public.wa_contacts ct on ct.id = v.contact_id
    left join public.customers cu on cu.id = ct.customer_id
    where v.id = ${conversationId}`;
  if (!c) return null;
  const [messages, orders] = await Promise.all([
    sql()<{ id: string; direction: "entrada" | "saida"; type: string; text_body: string | null; template_name: string | null; status: string; error: string | null; at: Date; staff_name: string | null; media: Record<string, unknown>; funnel_step: string | null }[]>`
      select m.id, m.direction, m.type, m.text_body, m.template_name, m.status, m.error, m.media, m.funnel_step,
             coalesce(m.wa_timestamp, m.created_at) as at, s.name as staff_name
      from (select * from public.wa_messages where conversation_id = ${conversationId} order by created_at desc limit 300) m
      left join public.staff s on s.id = m.sent_by
      order by at`,
    c.customer_id
      ? sql()<{ id: string; code: string; status: string; plan_name: string; msisdn: string | null; line_status: string | null; watch_tv_status: string | null; monthly_price_cents: number; watch_tv_cents: number | null }[]>`
          select o.id, o.code, o.status::text, o.plan_snapshot->>'name' as plan_name, l.msisdn, l.status::text as line_status,
                 o.watch_tv_status, o.monthly_price_cents, o.watch_tv_cents
          from public.orders o left join public.lines l on l.order_id = o.id
          where o.customer_id = ${c.customer_id} order by o.created_at desc limit 5`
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
    optedOutAt: c.opted_out_at,
    customerEmail: c.email,
    linked: Boolean(c.customer_id),
    customerSince: c.customer_since,
    whatsappOptIn: Boolean(c.whatsapp_opt_in_at),
    status: c.status,
    situacao: situacaoCliente(orders[0]?.status ?? null, orders[0]?.line_status ?? null),
    orders: orders.map((o) => ({
      id: o.id, code: shortOrderNumber(o.code), status: o.status, planName: o.plan_name, msisdn: o.msisdn, lineStatus: o.line_status,
      watchTv: o.watch_tv_status, monthlyCents: totalMensalCents(o.monthly_price_cents, o.watch_tv_cents, o.watch_tv_status as never),
    })),
    messages: messages.map<ThreadMessage>((m) => ({
      id: m.id, direction: m.direction, type: m.type, text: m.text_body, templateName: m.template_name,
      status: m.status, error: friendlyMetaError(m.error) ?? m.error, at: m.at, staffName: m.staff_name, funnelStep: m.funnel_step,
      media: typeof m.media?.kind === "string"
        ? {
            kind: m.media.kind,
            mime: typeof m.media.mime === "string" ? m.media.mime : null,
            filename: typeof m.media.filename === "string" ? m.media.filename : null,
            caption: typeof m.media.caption === "string" ? m.media.caption : null,
            download: typeof m.media.download === "string" ? m.media.download : "pendente",
            voice: m.media.voice === true,
            size: typeof m.media.size === "number" ? m.media.size : null,
          }
        : null,
    })),
  };
}

/** Abriu a conversa: zera as não lidas e avisa a Meta (tique azul para o cliente). */
export async function markConversationRead(conversationId: string) {
  const [r] = await sql()<{ unread_count: number; status: string }[]>`
    select unread_count, status from public.wa_conversations where id = ${conversationId}`;
  // Como no HoraBoa: só zera depois de aceitar a conversa (Não lidas continuam contando)
  if (!r || r.unread_count === 0 || r.status !== "aberta") return;
  await sql()`update public.wa_conversations set unread_count = 0 where id = ${conversationId}`;
  const [last] = await sql()<{ wa_message_id: string }[]>`
    select wa_message_id from public.wa_messages
    where conversation_id = ${conversationId} and direction = 'entrada' and wa_message_id is not null
    order by created_at desc limit 1`;
  if (last && whatsappConfigured()) await whatsapp.markRead(last.wa_message_id).catch(() => undefined);
}

type SendResult = { ok: boolean; message: string; messageId?: string };

async function recordOutbound(
  staff: Staff | null,
  conversationId: string,
  fields: {
    text: string;
    type: string;
    templateName?: string;
    dedupeKey?: string;
    media?: Record<string, unknown>;
    file?: { bytes: Uint8Array; mime: string; filename: string | null };
    /** Mensagem automática de funil (etiqueta na Conversas; não mexe nas não lidas). */
    funnelStep?: string;
  },
  send: (to: string) => Promise<string>,
): Promise<SendResult> {
  const [c] = await sql()<{ wa_id: string }[]>`
    select ct.wa_id from public.wa_conversations v join public.wa_contacts ct on ct.id = v.contact_id where v.id = ${conversationId}`;
  if (!c) return { ok: false, message: "Conversa não encontrada." };
  const [row] = await sql()<{ id: string }[]>`
    insert into public.wa_messages (conversation_id, direction, type, text_body, template_name, status, sent_by, dedupe_key, media, funnel_step)
    values (${conversationId}, 'saida', ${fields.type}, ${fields.text}, ${fields.templateName ?? null}, 'pendente', ${staff?.id ?? null},
            ${fields.dedupeKey ?? null}, ${sql().json((fields.media ?? {}) as never)}, ${fields.funnelStep ?? null})
    on conflict (dedupe_key) do nothing
    returning id`;
  if (!row) return { ok: true, message: "Mensagem já enviada." };
  if (fields.file) await storeMedia(row.id, fields.file.bytes, fields.file.mime, fields.file.filename);
  try {
    const waMessageId = await send(c.wa_id);
    await sql()`update public.wa_messages set status = 'enviada', wa_message_id = ${waMessageId}, wa_timestamp = now() where id = ${row.id}`;
    await sql()`
      update public.wa_conversations
      set last_message_at = now(), last_message_preview = ${preview(fields.text)},
          unread_count = case when ${Boolean(fields.funnelStep)} then unread_count else 0 end
      where id = ${conversationId}`;
    return { ok: true, message: "Enviada.", messageId: row.id };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    await sql()`update public.wa_messages set status = 'falhou', error = ${detail.slice(0, 500)} where id = ${row.id}`;
    console.error(`[whatsapp] envio falhou: ${detail}`);
    return { ok: false, message: friendlyMetaError(detail) ?? `A Meta recusou: ${detail}`, messageId: row.id };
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
  const list = normalizeTemplates(await whatsapp.listTemplates()).filter((t) => !isFunnelTemplate(t.name));
  templatesCache = { at: Date.now(), list };
  return list;
}

/**
 * Modelos para mostrar na tela (D93): se a lista guardada já venceu, mostra ela mesma na hora e busca
 * a nova depois de responder, para a conversa não abrir devagar esperando a Meta.
 */
export async function templatesForScreen(): Promise<InboxTemplate[]> {
  if (!templatesCache) {
    // 1ª vez: espera no máximo 3 s (a busca continua e fica guardada para a próxima)
    let t: ReturnType<typeof setTimeout> | undefined;
    const demora = new Promise<never>((_, falha) => {
      t = setTimeout(() => falha(new Error("a Meta está demorando para responder. Atualize a tela em instantes.")), 3_000);
    });
    const busca = approvedTemplates();
    busca.catch(() => undefined);
    return Promise.race([busca, demora]).finally(() => clearTimeout(t));
  }
  if (Date.now() - templatesCache.at >= 5 * 60_000) {
    after(() => approvedTemplates().catch((e: unknown) => console.error(`[whatsapp] modelos: ${e instanceof Error ? e.message : String(e)}`)));
  }
  return templatesCache.list;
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

/**
 * Mensagem automática de funil (D51) para o celular do cliente: modelo aprovado (com o link do
 * botão) ou, se ainda não houver modelo e a janela de 24 h estiver aberta, texto livre.
 */
export async function sendFunnelMessage(p: {
  customerId: string;
  phone: string;
  step: string;
  templateName: string;
  text: string;
  components: Record<string, unknown>[] | null;
  fallbackText: string;
  dedupeKey: string;
}): Promise<SendResult & { skipped?: string; waitTemplate?: boolean }> {
  if (!whatsappConfigured()) return { ok: false, message: "WhatsApp não configurado", skipped: "WhatsApp não configurado" };
  const waId = waIdBrasil(p.phone);
  if (!waId) return { ok: false, message: "celular inválido", skipped: "celular inválido" };
  const { contactId, conversationId } = await ensureConversation(waId, null);
  await sql()`update public.wa_contacts set customer_id = ${p.customerId} where id = ${contactId} and customer_id is null`;
  const [st] = await sql()<{ opted_out_at: Date | null; window_open: boolean }[]>`
    select ct.opted_out_at, coalesce(v.window_expires_at > now(), false) as window_open
    from public.wa_contacts ct join public.wa_conversations v on v.contact_id = ct.id where ct.id = ${contactId}`;
  if (st?.opted_out_at) return { ok: false, message: "pediu para sair", skipped: "pediu para sair (SAIR)" };
  const raw = await whatsapp.listTemplatesCached();
  const approved = raw.some((t) => t.name === p.templateName && t.status === "APPROVED");
  if (approved && p.components) {
    const components = p.components;
    return recordOutbound(null, conversationId, { text: p.text, type: "template", templateName: p.templateName, dedupeKey: p.dedupeKey, funnelStep: p.step },
      (to) => whatsapp.sendTemplate(to, p.templateName, "pt_BR", components as never));
  }
  if (st?.window_open) {
    return recordOutbound(null, conversationId, { text: p.fallbackText, type: "text", dedupeKey: p.dedupeKey, funnelStep: p.step },
      (to) => whatsapp.sendText(to, p.fallbackText));
  }
  return { ok: false, message: "modelo ainda não aprovado pela Meta", waitTemplate: true };
}

/**
 * QR code do eSIM (funil 4): PDF da Vivo (ou imagem) + passo a passo + botões "Instalei" / "Preciso de ajuda".
 * Só dentro da janela de 24 h (mensagem interativa); fora dela devolve windowClosed.
 */
export async function sendQrCodeMessage(p: {
  customerId: string;
  phone: string;
  bytes: Uint8Array;
  mime: string;
  caption: string;
  buttons: { id: string; title: string }[];
  dedupeKey: string;
}): Promise<SendResult & { windowClosed?: boolean }> {
  if (!whatsappConfigured()) return { ok: false, message: "WhatsApp ainda não configurado (Integrações)." };
  const waId = waIdBrasil(p.phone);
  if (!waId) return { ok: false, message: "Celular do cliente inválido." };
  const { contactId, conversationId } = await ensureConversation(waId, null);
  await sql()`update public.wa_contacts set customer_id = ${p.customerId} where id = ${contactId} and customer_id is null`;
  const [v] = await sql()<{ window_expires_at: Date | null }[]>`select window_expires_at from public.wa_conversations where id = ${conversationId}`;
  if (windowState(v?.window_expires_at ?? null) === "fechada") return { ok: false, message: "janela fechada", windowClosed: true };
  const kind = p.mime === "application/pdf" ? "document" : "image";
  const filename = kind === "document" ? "eSIM-Gigachip.pdf" : p.mime === "image/png" ? "qrcode-esim.png" : "qrcode-esim.jpg";
  return recordOutbound(
    null,
    conversationId,
    {
      text: p.caption,
      type: kind,
      dedupeKey: p.dedupeKey,
      funnelStep: "esim_qr",
      media: { kind, mime: p.mime, filename: kind === "document" ? filename : null, caption: p.caption, voice: false, download: "ok", size: p.bytes.byteLength },
      file: { bytes: p.bytes, mime: p.mime, filename },
    },
    async (to) => {
      const mediaId = await whatsapp.uploadMedia(p.bytes, p.mime, filename);
      return whatsapp.sendMediaButtons(to, { kind, id: mediaId, filename }, p.caption, p.buttons);
    },
  );
}

/** Resposta automática do sistema dentro da janela (ex.: "Que ótimo!"); opcionalmente marca a conversa como resolvida. */
export async function autoReply(conversationId: string, text: string, step: string, resolve = false): Promise<SendResult> {
  const r = await recordOutbound(null, conversationId, { text, type: "text", funnelStep: step, dedupeKey: `auto:${step}:${conversationId}:${Date.now()}` }, (to) =>
    whatsapp.sendText(to, text),
  );
  if (r.ok && resolve) {
    await sql()`update public.wa_conversations set status = 'resolvida', resolved_at = now(), unread_count = 0 where id = ${conversationId}`;
  }
  return r;
}

/** O cliente mandou mensagem depois de um momento (pausa os lembretes do funil). */
export async function customerRepliedSince(phone: string, since: Date): Promise<boolean> {
  const waId = waIdBrasil(phone);
  if (!waId) return false;
  const [r] = await sql()<{ n: number }[]>`
    select count(*)::int as n from public.wa_messages m
    join public.wa_conversations v on v.id = m.conversation_id
    join public.wa_contacts ct on ct.id = v.contact_id
    where ct.wa_id = ${waId} and m.direction = 'entrada' and coalesce(m.wa_timestamp, m.created_at) > ${since}`;
  return (r?.n ?? 0) > 0;
}

/** Abre (ou acha) a conversa de um cliente do site, pelo celular do cadastro. */
export async function conversationForCustomer(customerId: string): Promise<string | null> {
  const [c] = await sql()<{ phone_e164: string; full_name: string }[]>`select phone_e164, full_name from public.customers where id = ${customerId}`;
  const waId = waIdBrasil(c?.phone_e164);
  if (!c || !waId) return null;
  const { conversationId } = await ensureConversation(waId, null);
  await sql()`update public.wa_contacts set customer_id = ${customerId} where wa_id = ${waId} and customer_id is null`;
  // Abriu pelo pedido para falar com o cliente: já fica em atendimento ("Abertos")
  await sql()`update public.wa_conversations set status = 'aberta', resolved_at = null where id = ${conversationId} and status <> 'aberta'`;
  return conversationId;
}

// ---------------------------------------------------------------------------------------------
// Arquivos (D48): fotos, áudios, vídeos e documentos
// ---------------------------------------------------------------------------------------------

/** Maior arquivo RECEBIDO que o painel guarda (o resto fica como "arquivo grande"). */
export const MAX_INBOUND_BYTES = 15 * 1024 * 1024;
/** Maior arquivo que dá para ENVIAR pelo painel (limite de envio do servidor da Vercel). */
export const MAX_OUTBOUND_BYTES = Math.floor(3.5 * 1024 * 1024);

async function storeMedia(messageId: string, bytes: Uint8Array, mime: string, filename: string | null) {
  await sql()`
    insert into public.wa_media (message_id, mime_type, size_bytes, filename, sha256, content_encrypted)
    values (${messageId}, ${mime}, ${bytes.byteLength}, ${filename}, ${createHash("sha256").update(bytes).digest("hex")},
            ${encryptBytes(bytes, env().FIELD_ENCRYPTION_KEY)})
    on conflict (message_id) do nothing`;
}

/** Arquivo de uma mensagem para mostrar no painel. */
export async function readMedia(messageId: string): Promise<{ bytes: Buffer; mime: string; filename: string | null } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(messageId)) return null;
  const [m] = await sql()<{ mime_type: string; filename: string | null; content_encrypted: Uint8Array }[]>`
    select mime_type, filename, content_encrypted from public.wa_media where message_id = ${messageId}`;
  if (!m) return null;
  return { bytes: decryptBytes(m.content_encrypted, env().FIELD_ENCRYPTION_KEY), mime: m.mime_type, filename: m.filename };
}

/**
 * Baixa da Meta os arquivos recebidos que ainda estão pendentes (logo depois do aviso e na rotina).
 * Os links da Meta vencem: sem isso, o áudio/foto não abre depois.
 */
export async function downloadPendingMedia(limit = 5): Promise<{ ok: number; falhas: number }> {
  if (!whatsappConfigured()) return { ok: 0, falhas: 0 };
  const rows = await sql()<{ id: string; media: Record<string, unknown> }[]>`
    select id, media from public.wa_messages
    where direction = 'entrada' and media->>'download' = 'pendente'
    order by created_at limit ${limit}`;
  let ok = 0;
  let falhas = 0;
  for (const r of rows) {
    const mediaId = typeof r.media.id === "string" ? r.media.id : null;
    const setDownload = (download: string, extra: Record<string, unknown> = {}) => sql()`
      update public.wa_messages set media = media || ${sql().json({ download, ...extra } as never)} where id = ${r.id}`;
    if (!mediaId) {
      await setDownload("erro");
      continue;
    }
    try {
      const got = await whatsapp.downloadMedia(mediaId, MAX_INBOUND_BYTES);
      if ("tooLarge" in got) {
        await setDownload("grande", { size: got.size });
        continue;
      }
      const filename = typeof r.media.filename === "string" ? sanitizeFilename(r.media.filename) : null;
      await storeMedia(r.id, got.bytes, got.mime.split(";")[0]!.trim(), filename);
      await setDownload("ok", { size: got.bytes.byteLength });
      ok++;
    } catch (e) {
      falhas++;
      const tentativas = (Number(r.media.tentativas) || 0) + 1;
      console.error(`[whatsapp] arquivo não baixado (tentativa ${tentativas}): ${e instanceof Error ? e.message : e}`);
      await setDownload(tentativas >= 3 ? "erro" : "pendente", { tentativas });
    }
  }
  return { ok, falhas };
}

const ROTULO: Record<WhatsAppMediaType, string> = { image: "📷 Foto", audio: "🎤 Áudio", video: "🎬 Vídeo", document: "📄 Documento" };

/**
 * Envia um arquivo (foto, PDF, áudio...) numa conversa com a janela de 24 h aberta.
 * Gravação do navegador: WebM/Opus vira Ogg/Opus (mensagem de voz) e MP4 fragmentado é
 * corrigido — conversores puros trazidos do EngajaHub.
 */
export async function sendMediaMessage(
  staff: Staff,
  conversationId: string,
  input: { bytes: Uint8Array; mime: string; filename: string; caption?: string; recording?: boolean; dedupeKey?: string },
): Promise<SendResult> {
  if (!whatsappConfigured()) return { ok: false, message: "WhatsApp ainda não configurado (Integrações)." };
  if (input.bytes.byteLength === 0) return { ok: false, message: "Arquivo vazio." };
  if (input.bytes.byteLength > MAX_OUTBOUND_BYTES) return { ok: false, message: "Arquivo muito grande para enviar pelo painel (máx. 3,5 MB)." };
  const [c] = await sql()<{ window_expires_at: Date | null }[]>`select window_expires_at from public.wa_conversations where id = ${conversationId}`;
  if (!c) return { ok: false, message: "Conversa não encontrada." };
  if (windowState(c.window_expires_at) === "fechada") {
    return { ok: false, message: "Passaram 24 h desde a última mensagem do cliente: só dá para mandar modelo aprovado." };
  }

  let bytes = input.bytes;
  let mime = input.mime.split(";")[0]!.trim().toLowerCase() || "application/octet-stream";
  let filename = sanitizeFilename(input.filename);
  let voice = false;
  if (input.recording) {
    // Gravação do navegador → mensagem de voz que o WhatsApp entende
    const voz = prepareRecordedVoiceAudio(bytes, { audioSource: "recording", isAudio: true, maxBytes: META_MAX_BYTES.audio });
    if (!voz.ok) return { ok: false, message: voz.message };
    if (voz.converted) {
      bytes = voz.bytes;
      mime = "audio/ogg";
      filename = filename.replace(/\.[a-z0-9]+$/i, "") + ".ogg";
    }
  }
  if (mime === "audio/mp4" || mime === "audio/x-m4a") {
    const norm = normalizeOutboundAudio(bytes, { isAudio: true, maxBytes: META_MAX_BYTES.audio });
    if (!norm.ok) return { ok: false, message: norm.message };
    bytes = norm.bytes;
    mime = "audio/mp4";
  }
  if (mime === "audio/ogg") {
    const codec = detectAudioCodec(bytes);
    voice = Boolean(input.recording) && codec.container === "ogg" && codec.codec === "opus";
  }
  const type = mediaTypeForMime(mime);
  if (!type) {
    return { ok: false, message: "Formato não aceito pelo WhatsApp. Envie foto JPG/PNG, PDF, Word/Excel, áudio (MP3, OGG, M4A) ou vídeo MP4." };
  }
  if (bytes.byteLength > META_MAX_BYTES[type]) return { ok: false, message: "Arquivo maior que o limite do WhatsApp para esse tipo." };
  const caption = metaCaptionAllowed(type) ? (input.caption ?? "").trim().slice(0, META_MAX_CAPTION) || null : null;

  const finalBytes = bytes;
  const finalMime = mime;
  return recordOutbound(
    staff,
    conversationId,
    {
      text: caption ?? (type === "document" ? `${ROTULO.document}: ${filename}` : voice ? "🎤 Mensagem de voz" : ROTULO[type]),
      type,
      dedupeKey: input.dedupeKey,
      media: { kind: type, mime: finalMime, filename: type === "document" ? filename : null, caption, voice, download: "ok", size: finalBytes.byteLength },
      file: { bytes: finalBytes, mime: finalMime, filename },
    },
    async (to) => {
      const mediaId = await whatsapp.uploadMedia(finalBytes, finalMime, filename);
      return whatsapp.sendMedia(to, type, mediaId, { caption, filename, voice });
    },
  );
}

// ---------------------------------------------------------------------------------------------
// Respostas rápidas (D48)
// ---------------------------------------------------------------------------------------------

export type QuickReply = { id: string; title: string; body: string | null; fileName: string | null; fileMime: string | null; fileSize: number | null; sortOrder: number };

export async function listQuickReplies(): Promise<QuickReply[]> {
  const rows = await sql()<{ id: string; title: string; body: string | null; file_name: string | null; file_mime: string | null; file_size: number | null; sort_order: number }[]>`
    select id, title, body, file_name, file_mime, file_size, sort_order from public.wa_quick_replies order by sort_order, created_at`;
  return rows.map((r) => ({ id: r.id, title: r.title, body: r.body, fileName: r.file_name, fileMime: r.file_mime, fileSize: r.file_size, sortOrder: r.sort_order }));
}

export async function saveQuickReply(
  staff: Staff,
  input: { id?: string | null; title: string; body: string; file?: { bytes: Uint8Array; mime: string; name: string } | null; removeFile?: boolean },
): Promise<SendResult> {
  const title = input.title.trim().slice(0, 40);
  const body = input.body.trim() || null;
  if (!title) return { ok: false, message: "Dê um nome curto para a resposta (aparece no botão)." };
  if (body && body.length > 4096) return { ok: false, message: "Texto muito longo (máx. 4096 caracteres)." };
  let file: { mime: string; name: string; size: number; enc: Buffer } | null = null;
  if (input.file && input.file.bytes.byteLength > 0) {
    const mime = input.file.mime.split(";")[0]!.trim().toLowerCase();
    const type = mediaTypeForMime(mime);
    if (!type) return { ok: false, message: "Formato não aceito pelo WhatsApp (use JPG/PNG, PDF, MP3/OGG/M4A ou MP4)." };
    if (input.file.bytes.byteLength > MAX_OUTBOUND_BYTES) return { ok: false, message: "Arquivo muito grande (máx. 3,5 MB)." };
    file = { mime, name: sanitizeFilename(input.file.name), size: input.file.bytes.byteLength, enc: encryptBytes(input.file.bytes, env().FIELD_ENCRYPTION_KEY) };
  }
  if (!body && !file && (!input.id || input.removeFile)) {
    const [atual] = input.id ? await sql()<{ has: boolean }[]>`select file_encrypted is not null as has from public.wa_quick_replies where id = ${input.id}` : [];
    if (!atual?.has || input.removeFile) return { ok: false, message: "Escreva o texto ou anexe um arquivo." };
  }
  if (input.id) {
    if (!/^[0-9a-f-]{36}$/i.test(input.id)) return { ok: false, message: "Resposta não encontrada." };
    await sql()`
      update public.wa_quick_replies set title = ${title}, body = ${body},
        file_mime = case when ${file !== null} then ${file?.mime ?? null} when ${input.removeFile ?? false} then null else file_mime end,
        file_name = case when ${file !== null} then ${file?.name ?? null} when ${input.removeFile ?? false} then null else file_name end,
        file_size = case when ${file !== null} then ${file?.size ?? null}::int when ${input.removeFile ?? false} then null else file_size end,
        file_encrypted = case when ${file !== null} then ${file?.enc ?? null}::bytea when ${input.removeFile ?? false} then null else file_encrypted end
      where id = ${input.id}`;
    return { ok: true, message: "Resposta atualizada." };
  }
  await sql()`
    insert into public.wa_quick_replies (title, body, file_mime, file_name, file_size, file_encrypted, sort_order, created_by)
    values (${title}, ${body}, ${file?.mime ?? null}, ${file?.name ?? null}, ${file?.size ?? null}, ${file?.enc ?? null},
            coalesce((select max(sort_order) + 1 from public.wa_quick_replies), 0), ${staff.id})`;
  return { ok: true, message: "Resposta criada." };
}

export async function deleteQuickReply(id: string) {
  if (/^[0-9a-f-]{36}$/i.test(id)) await sql()`delete from public.wa_quick_replies where id = ${id}`;
}

/** Sobe ou desce uma resposta na barra (troca de lugar com a vizinha). */
export async function moveQuickReply(id: string, dir: "cima" | "baixo") {
  const list = await listQuickReplies();
  const i = list.findIndex((q) => q.id === id);
  const j = dir === "cima" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  const reordered = [...list];
  [reordered[i], reordered[j]] = [reordered[j]!, reordered[i]!];
  for (const [k, q] of reordered.entries()) await sql()`update public.wa_quick_replies set sort_order = ${k} where id = ${q.id}`;
}

/** Envia o arquivo de uma resposta rápida (o texto vai como legenda quando o tipo permite). */
export async function sendQuickReplyFile(staff: Staff, conversationId: string, quickReplyId: string, caption: string, dedupeKey?: string): Promise<SendResult> {
  const [q] = await sql()<{ file_mime: string | null; file_name: string | null; file_encrypted: Uint8Array | null }[]>`
    select file_mime, file_name, file_encrypted from public.wa_quick_replies where id = ${quickReplyId}`;
  if (!q?.file_encrypted || !q.file_mime) return { ok: false, message: "Essa resposta não tem arquivo." };
  const bytes = decryptBytes(q.file_encrypted, env().FIELD_ENCRYPTION_KEY);
  return sendMediaMessage(staff, conversationId, { bytes: new Uint8Array(bytes), mime: q.file_mime, filename: q.file_name ?? "arquivo", caption, dedupeKey });
}

export { WhatsAppError, MEDIA_TYPES };
