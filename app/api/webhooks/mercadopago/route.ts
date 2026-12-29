import { after } from "next/server";
import { avisoValido } from "@/lib/integrations/mercadopago/mapping";
import { gravarAvisoMp, processarAvisoMp, type AvisoMp } from "@/lib/server/cartao";
import { processEmails } from "@/lib/server/email";
import { env } from "@/lib/server/env";

/**
 * Webhook do Mercado Pago (D94): só o cartão. Confere a assinatura secreta, grava o aviso e consulta a API
 * deles — o aviso só diz "olhe este id". Responde 200 depois de gravado; a rotina repete o que falhar.
 */
export async function POST(request: Request) {
  const secret = env().MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret) return new Response("nao_configurado", { status: 503 });
  const dataId = new URL(request.url).searchParams.get("data.id");
  if (!avisoValido({ signature: request.headers.get("x-signature"), requestId: request.headers.get("x-request-id"), dataId }, secret)) {
    return new Response("unauthorized", { status: 401 });
  }
  let body: AvisoMp;
  try {
    body = await request.json();
  } catch {
    return new Response("invalid json", { status: 400 });
  }
  if (typeof body !== "object" || body === null) return new Response("invalid body", { status: 400 });
  // Só o id da URL faz parte da assinatura: é ele que vale, não o do corpo
  if (dataId) body = { ...body, data: { id: dataId } };

  const id = await gravarAvisoMp(body);
  if (id === null) return Response.json({ received: true, duplicate: true });
  after(async () => {
    try {
      await processarAvisoMp(id);
      await processEmails(2);
    } catch (e) {
      console.error(`[webhook mercadopago] evento ${id}: ${e instanceof Error ? e.message : e}`);
    }
  });
  return Response.json({ received: true });
}
