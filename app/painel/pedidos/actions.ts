"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { requireStaff } from "@/lib/server/staff-auth";
import { closeOrder, reopenOrder, resolvePendencia } from "@/lib/server/pedido-acoes";
import { swapOrderLine } from "@/lib/server/lines";
import { processEmails } from "@/lib/server/email";
import { pushPendingToSheet, sheetEnabled } from "@/lib/server/planilha";

export type MenuState = { ok?: boolean; message?: string };

/** Menu "⋮" (D59): cancelado ou reembolsado — só dono e administrador. */
export async function closeOrderAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin"]);
  const to = fd.get("to") === "cancelado_reembolso" ? "cancelado_reembolso" : "cancelado";
  const r = await closeOrder(me, String(fd.get("orderId") ?? ""), to, String(fd.get("motivo") ?? ""));
  return r; // a tela atualiza quando a pessoa fecha a confirmação (senão o pedido some da lista antes da mensagem)
}

export async function resolvePendenciaAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await resolvePendencia(me, String(fd.get("orderId") ?? ""));
  return r; // a tela atualiza quando a pessoa fecha a confirmação (senão o pedido some da lista antes da mensagem)
}

/** "Desfazer cancelamento" (D67) — só dono e administrador. */
export async function reopenOrderAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin"]);
  return reopenOrder(me, String(fd.get("orderId") ?? ""), String(fd.get("motivo") ?? ""), fd.get("refazerCobranca") === "sim");
}

/** "Trocar número" (D67): ativou no número errado. */
export async function swapLineAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const sheetOn = await sheetEnabled();
  const avisar = fd.get("avisar") === "sim";
  const r = await swapOrderLine(me, String(fd.get("orderId") ?? ""), String(fd.get("lineId") ?? ""), {
    motivo: String(fd.get("motivo") ?? ""),
    avisarCliente: avisar,
    sheetOn,
  });
  if (r.ok) {
    refresh();
    if (sheetOn) after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
    if (avisar) after(() => processEmails(3).then(() => undefined).catch((e) => console.error(`[e-mails] ${e instanceof Error ? e.message : e}`)));
  }
  return r;
}
