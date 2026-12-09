"use server";

import { refresh } from "next/cache";
import { closePixRedemption } from "@/lib/server/indicacao";
import { requireStaff } from "@/lib/server/staff-auth";

export type PixState = { ok?: boolean; message?: string };

/** Indicação (D72): dono/administrador marca o Pix como pago (ou cancela: o valor volta ao saldo do cliente). */
export async function pixIndicacaoAction(_p: PixState, fd: FormData): Promise<PixState> {
  const me = await requireStaff(["owner", "admin"]);
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { message: "Pedido de Pix inválido." };
  const pago = fd.get("acao") === "pago";
  const ok = await closePixRedemption(me, id, pago, String(fd.get("nota") ?? ""));
  if (!ok) return { message: "Esse pedido de Pix já foi resolvido." };
  refresh();
  return { ok: true, message: pago ? "Marcado como pago." : "Cancelado — o valor voltou para o saldo do cliente." };
}
