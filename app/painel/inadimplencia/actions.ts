"use server";

import { refresh } from "next/cache";
import { dismissOverdue, undoDismissal } from "@/lib/server/inadimplencia";
import { requireStaff } from "@/lib/server/staff-auth";

export type BaixaState = { ok?: boolean; message?: string };

/** "Dar baixa" (D62) — dono, administrador e financeiro. Liberar o número: só dono e administrador. */
export async function dismissOverdueAction(_p: BaixaState, fd: FormData): Promise<BaixaState> {
  const me = await requireStaff(["owner", "admin", "financeiro"]);
  const liberar = fd.get("liberar") === "1" && ["owner", "admin"].includes(me.role);
  return dismissOverdue(me, String(fd.get("customerId") ?? ""), String(fd.get("reason") ?? ""), String(fd.get("note") ?? ""), liberar);
  // a tela atualiza quando a pessoa fecha a confirmação
}

export async function undoDismissalAction(_p: BaixaState, fd: FormData): Promise<BaixaState> {
  const me = await requireStaff(["owner", "admin", "financeiro"]);
  const r = await undoDismissal(me, String(fd.get("customerId") ?? ""));
  if (r.ok) refresh();
  return r;
}
