"use server";

import { requireStaff } from "@/lib/server/staff-auth";
import { closeOrder, resolvePendencia } from "@/lib/server/pedido-acoes";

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
