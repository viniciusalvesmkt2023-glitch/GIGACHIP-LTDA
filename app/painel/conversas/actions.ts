"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { sql } from "@/lib/server/db";
import { requireStaff } from "@/lib/server/staff-auth";
import { conversationForCustomer, sendReply, sendTemplateMessage } from "@/lib/server/whatsapp";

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
