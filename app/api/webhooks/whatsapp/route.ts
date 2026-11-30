import { createHash, timingSafeEqual } from "node:crypto";
import { verifyMetaSignature } from "@/lib/integrations/whatsapp/mapping";
import { sql } from "@/lib/server/db";
import { env } from "@/lib/server/env";
import { after } from "next/server";
import { downloadPendingMedia, ingestWhatsAppWebhook } from "@/lib/server/whatsapp";

/**
 * Aviso (webhook) da Meta — WhatsApp Cloud API (D47).
 * GET: a Meta confere o endereço com o "Verify token" (hub.challenge).
 * POST: só aceita com "X-Hub-Signature-256" certo (HMAC do corpo com o App Secret).
 */
export async function GET(request: Request) {
  const u = new URL(request.url);
  const expected = env().WHATSAPP_VERIFY_TOKEN ?? "";
  const got = u.searchParams.get("hub.verify_token") ?? "";
  const ok = expected.length > 0 && got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
  if (u.searchParams.get("hub.mode") !== "subscribe" || !ok) return new Response("forbidden", { status: 403 });
  return new Response(u.searchParams.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const secret = env().WHATSAPP_APP_SECRET;
  if (!secret) return new Response("whatsapp_nao_configurado", { status: 503 });
  const raw = await request.text();
  if (raw.length > 1_000_000) return new Response("payload too large", { status: 413 });
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret)) return new Response("unauthorized", { status: 401 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("invalid body", { status: 400 });
  }
  // Registro mínimo (sem o conteúdo das mensagens) e idempotência pelo corpo
  const eventId = createHash("sha256").update(raw).digest("hex");
  const [row] = await sql()<{ id: bigint }[]>`
    insert into public.webhook_events (provider, event_id, event_type, payload)
    values ('whatsapp', ${eventId}, 'whatsapp_aviso', '{}'::jsonb)
    on conflict (provider, event_id) do nothing
    returning id`;
  if (!row) return Response.json({ received: true, duplicate: true });
  try {
    const r = await ingestWhatsAppWebhook(body);
    await sql()`update public.webhook_events set processed_at = now(), attempts = attempts + 1 where id = ${row.id}`;
    // Foto/áudio/documento recebido: baixa da Meta logo depois de responder (o link da Meta vence)
    if (r.messages > 0) after(() => downloadPendingMedia(5).then(() => undefined).catch((e) => console.error(`[whatsapp] arquivos: ${e}`)));
    return Response.json({ received: true, ...r });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[webhook whatsapp] ${msg}`);
    await sql()`update public.webhook_events set attempts = attempts + 1, last_error = ${msg.slice(0, 500)} where id = ${row.id}`;
    // 500: a Meta tenta de novo (o registro acima é apagado para não barrar a nova tentativa)
    await sql()`delete from public.webhook_events where id = ${row.id}`;
    return new Response("erro", { status: 500 });
  }
}
