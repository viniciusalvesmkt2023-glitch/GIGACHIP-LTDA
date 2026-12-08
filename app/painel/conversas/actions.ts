"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "@/lib/server/db";
import { requireStaff } from "@/lib/server/staff-auth";
import {
  closeAnswered, conversationForCustomer, deleteQuickReply, setConversationStatus, MAX_OUTBOUND_BYTES, moveQuickReply, saveQuickReply, sendMediaMessage, sendQuickReplyFile, sendReply, sendTemplateMessage,
} from "@/lib/server/whatsapp";

export type SendState = { ok?: boolean; message?: string; sentAt?: number };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
const ROLES = ["owner", "admin", "ativador", "atendente"] as const;

/** Resposta em texto (janela de 24 h). O "nonce" evita mandar 2 vezes num clique duplo. */
export async function sendReplyAction(_p: SendState, fd: FormData): Promise<SendState> {
  const me = await requireStaff([...ROLES]);
  const nonce = str(fd, "nonce");
  const r = await sendReply(me, str(fd, "conversationId"), str(fd, "text"), nonce ? `painel:${nonce}` : undefined);
  refresh();
  return { ...r, sentAt: r.ok ? Date.now() : undefined };
}

/** Modelo aprovado (reabre a conversa depois de 24 h). */
export async function sendTemplateAction(_p: SendState, fd: FormData): Promise<SendState> {
  const me = await requireStaff([...ROLES]);
  let values: Record<string, string> = {};
  try {
    const parsed = JSON.parse(str(fd, "values") || "{}");
    if (parsed && typeof parsed === "object") values = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, String(v ?? "")]));
  } catch {
    return { message: "Variáveis inválidas." };
  }
  const nonce = str(fd, "nonce");
  const r = await sendTemplateMessage(me, str(fd, "conversationId"), str(fd, "name"), str(fd, "language"), values, nonce ? `painel:${nonce}` : undefined);
  refresh();
  return { ...r, sentAt: r.ok ? Date.now() : undefined };
}

/** Do pedido: abre (ou cria) a conversa com o cliente pelo celular do cadastro. */
export async function openOrderConversationAction(fd: FormData) {
  await requireStaff([...ROLES]);
  const [o] = await sql()<{ customer_id: string }[]>`select customer_id from public.orders where id = ${str(fd, "orderId")}`;
  const id = o ? await conversationForCustomer(o.customer_id) : null;
  redirect(id ? `/painel/conversas?c=${id}` : "/painel/conversas");
}

/** Foto, PDF, vídeo ou áudio (anexo ou gravado no painel). */
export async function sendMediaAction(_p: SendState, fd: FormData): Promise<SendState> {
  const me = await requireStaff([...ROLES]);
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { message: "Escolha um arquivo." };
  if (file.size > MAX_OUTBOUND_BYTES) return { message: "Arquivo muito grande para enviar pelo painel (máx. 3,5 MB)." };
  const nonce = str(fd, "nonce");
  const r = await sendMediaMessage(me, str(fd, "conversationId"), {
    bytes: new Uint8Array(await file.arrayBuffer()),
    mime: file.type || "application/octet-stream",
    filename: file.name || "arquivo",
    caption: str(fd, "caption"),
    recording: str(fd, "recording") === "1",
    dedupeKey: nonce ? `painel:${nonce}` : undefined,
  });
  refresh();
  return { ...r, sentAt: r.ok ? Date.now() : undefined };
}

/** Resposta rápida com arquivo: envia o arquivo (o texto vai junto como legenda). */
export async function sendQuickReplyFileAction(_p: SendState, fd: FormData): Promise<SendState> {
  const me = await requireStaff([...ROLES]);
  const nonce = str(fd, "nonce");
  const r = await sendQuickReplyFile(me, str(fd, "conversationId"), str(fd, "quickReplyId"), str(fd, "caption"), nonce ? `painel:${nonce}` : undefined);
  refresh();
  return { ...r, sentAt: r.ok ? Date.now() : undefined };
}

// --- Respostas rápidas (gerenciar) ---
const GESTAO = ["owner", "admin", "ativador", "atendente"] as const;

export async function saveQuickReplyAction(_p: SendState, fd: FormData): Promise<SendState> {
  const me = await requireStaff([...GESTAO]);
  const file = fd.get("file");
  const r = await saveQuickReply(me, {
    id: str(fd, "id") || null,
    title: str(fd, "title"),
    body: str(fd, "body"),
    file: file instanceof File && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()), mime: file.type, name: file.name } : null,
    removeFile: str(fd, "removeFile") === "1",
  });
  refresh();
  return { ...r, sentAt: r.ok ? Date.now() : undefined };
}

export async function deleteQuickReplyAction(fd: FormData) {
  await requireStaff([...GESTAO]);
  await deleteQuickReply(str(fd, "id"));
  refresh();
}

export async function moveQuickReplyAction(fd: FormData) {
  await requireStaff([...GESTAO]);
  await moveQuickReply(str(fd, "id"), str(fd, "dir") === "cima" ? "cima" : "baixo");
  refresh();
}

/** Aceitar (Não lidas → Abertos), resolver (→ Resolvidas) ou reabrir (→ Abertos). */
export async function setConversationStateAction(fd: FormData) {
  await requireStaff([...ROLES]);
  const id = str(fd, "id");
  const to = str(fd, "to");
  if (to !== "aberta" && to !== "resolvida") return;
  await setConversationStatus(id, to);
  refresh();
  // Aceitou ou reabriu: vai direto para a conversa em "Abertos"
  if (to === "aberta") redirect(`/painel/conversas?c=${encodeURIComponent(id)}${str(fd, "i") === "1" ? "&i=1" : ""}`);
}

/** Fecha de uma vez as conversas em que a última mensagem foi nossa. */
export async function closeAnsweredAction(): Promise<{ closed: number }> {
  await requireStaff([...ROLES]);
  const closed = await closeAnswered();
  refresh();
  return { closed };
}

/**
 * "Tem novidade?" (a cada poucos segundos): uma consulta pequena em vez de recarregar a tela toda.
 * A tela só é recarregada quando isto muda (mensagem nova, status entregue/lida, conversa movida).
 */
export async function inboxVersionAction(conversationId: string | null): Promise<string> {
  await requireStaff();
  const id = conversationId && /^[0-9a-f-]{36}$/i.test(conversationId) ? conversationId : null;
  const [r] = await sql()<{ v: string }[]>`
    select concat_ws('|',
      (select max(updated_at)::text from public.wa_conversations),
      (select count(*)::text from public.wa_conversations where status = 'nova' or unread_count > 0),
      (select md5(coalesce(string_agg(m.id::text || coalesce(m.status::text, ''), ',' order by m.id), ''))
         from (select id, status from public.wa_messages where conversation_id = ${id} order by created_at desc limit 40) m)
    ) as v`;
  return r?.v ?? "";
}
