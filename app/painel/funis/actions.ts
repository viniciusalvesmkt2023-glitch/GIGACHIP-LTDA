"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/server/staff-auth";
import { createMissingTemplates, setStepEnabled } from "@/lib/server/funis";

/** Liga/desliga um passo do funil (só dono e administrador). */
export async function toggleStepAction(fd: FormData) {
  const me = await requireStaff(["owner", "admin"]);
  const key = String(fd.get("key") ?? "");
  await setStepEnabled(me, key, fd.get("on") === "1");
  refresh();
}

/** Cria na Meta os modelos que faltam (vão para análise). */
export async function createTemplatesAction() {
  await requireStaff(["owner", "admin"]);
  let r: { criados: string[]; erros: string[] };
  try {
    r = await createMissingTemplates();
  } catch (e) {
    redirect(`/painel/funis?erro=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 200) : "falha")}`);
  }
  if (r.erros.length) redirect(`/painel/funis?erro=${encodeURIComponent(r.erros.join(" | ").slice(0, 400))}`);
  redirect(`/painel/funis?ok=${r.criados.length}`);
}
