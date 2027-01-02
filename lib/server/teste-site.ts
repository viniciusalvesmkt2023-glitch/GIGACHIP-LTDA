import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { parseOfertaTeste, type OfertaTeste } from "@/lib/domain/teste-oferta";
import { sql } from "./db";
import type { Staff } from "./staff-auth";

/** Teste à mostra no site? (D95) Nasce desligado; liga e muda o valor em Painel → Configurações. */
export const TESTE_SITE_KEY = "teste_gratis_site";

/** Uma consulta por página. Se o banco falhar, o site segue sem o teste. */
export const ofertaTeste = cache(async (): Promise<OfertaTeste> => {
  await connection();
  try {
    const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${TESTE_SITE_KEY}`;
    return parseOfertaTeste(row?.value);
  } catch (e) {
    console.error(`[teste] configuração: ${e instanceof Error ? e.message : e}`);
    return parseOfertaTeste(null);
  }
});

export async function setOfertaTeste(staff: Staff, o: OfertaTeste): Promise<void> {
  await sql()`
    insert into public.app_settings (key, value, updated_by, updated_at)
    values (${TESTE_SITE_KEY}, ${sql().json(o)}, ${staff.id}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'alterar_teste_site', 'app_settings', ${TESTE_SITE_KEY}, ${sql().json(o)})`;
}
