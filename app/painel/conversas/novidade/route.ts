import { sql } from "@/lib/server/db";
import { requireStaff } from "@/lib/server/staff-auth";

/**
 * "Tem novidade?" (a cada poucos segundos): uma consulta pequena em vez de recarregar a tela toda.
 * A tela só é recarregada quando isto muda (mensagem nova, status entregue/lida, conversa movida).
 */
export async function GET(request: Request) {
  await requireStaff();
  const c = new URL(request.url).searchParams.get("c");
  const id = c && /^[0-9a-f-]{36}$/i.test(c) ? c : null;
  const [r] = await sql()<{ v: string }[]>`
    select concat_ws('|',
      (select max(updated_at)::text from public.wa_conversations),
      (select count(*)::text from public.wa_conversations where status = 'nova' or unread_count > 0),
      (select md5(coalesce(string_agg(m.id::text || coalesce(m.status::text, ''), ',' order by m.id), ''))
         from (select id, status from public.wa_messages where conversation_id = ${id} order by created_at desc limit 40) m)
    ) as v`;
  return new Response(r?.v ?? "", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
