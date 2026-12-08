"use server";

import { after } from "next/server";
import { releaseLine } from "@/lib/server/lines";
import { pushPendingToSheet, sheetEnabled } from "@/lib/server/planilha";
import { requireStaff } from "@/lib/server/staff-auth";

export type LineMenuState = { ok?: boolean; message?: string };

/** Linhas → ⋮ → "Liberar para venda" (D61) — só dono e administrador. */
export async function releaseLineAction(_p: LineMenuState, fd: FormData): Promise<LineMenuState> {
  const me = await requireStaff(["owner", "admin"]);
  const sheetOn = await sheetEnabled();
  const r = await releaseLine(me, String(fd.get("lineId") ?? ""), String(fd.get("motivo") ?? ""), sheetOn, fd.get("cancelarPedido") === "sim");
  if (r.ok && sheetOn) after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
  return r; // a tela atualiza quando a pessoa fecha a confirmação
}
