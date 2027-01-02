"use server";

import { refresh } from "next/cache";
import type { TrialDeviceIds } from "@/lib/domain/teste-gratis";
import { closeTrial, convertTrial, readTrialNumbers, refundTrial, retryTrial, startTrial } from "@/lib/server/teste-gratis";
import { requireStaff } from "@/lib/server/staff-auth";

export type TesteState = { ok?: boolean; message?: string };

/** Teste grátis (D78): liberar (começa a contar o tempo), virou cliente ou encerrar. */
export async function testeGratisAction(_p: TesteState, fd: FormData): Promise<TesteState> {
  const me = await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const id = String(fd.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { message: "Pedido de teste inválido." };
  const acao = String(fd.get("acao") ?? "");
  let r: { ok: boolean; message: string };
  if (acao === "liberar") {
    const num = String(fd.get("numero") ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    if (num && !/^\d{10,11}$/.test(num)) return { message: "Número da linha inválido. Use DDD + número (ou deixe em branco)." };
    r = await startTrial(me, id, num || null);
  } else if (acao === "cliente") r = await convertTrial(me, id);
  else if (acao === "encerrar") r = await closeTrial(me, id, String(fd.get("nota") ?? "").trim().slice(0, 500) || null);
  else if (acao === "refazer") r = await retryTrial(me, id);
  else if (acao === "devolver") r = await refundTrial(me, id);
  else return { message: "Ação inválida." };
  if (r.ok) refresh();
  return r;
}

/** Números do aparelho/chip para copiar (D92). null = pedido antigo, sem números guardados. */
export async function numerosTesteAction(id: string): Promise<TrialDeviceIds | null> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  return readTrialNumbers(me.id, id);
}
