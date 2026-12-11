import "server-only";
import { connection } from "next/server";
import { DEPOIMENTOS_KEY, depoimentosSalvos, type Depoimento } from "@/lib/domain/depoimentos";
import { sql } from "./db";
import type { Staff } from "./staff-auth";

/** Depoimentos em vídeo (D74) — lista pública, na ordem escolhida no painel. */
export async function listDepoimentos(): Promise<Depoimento[]> {
  await connection();
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${DEPOIMENTOS_KEY}`;
  return depoimentosSalvos(row?.value ?? []);
}

export async function saveDepoimentos(staff: Staff, lista: Depoimento[]): Promise<void> {
  await sql()`
    insert into public.app_settings (key, value, updated_by, updated_at)
    values (${DEPOIMENTOS_KEY}, ${sql().json(lista)}, ${staff.id}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'alterar_depoimentos', 'app_settings', ${DEPOIMENTOS_KEY}, ${sql().json({ videos: lista.length })})`;
}
