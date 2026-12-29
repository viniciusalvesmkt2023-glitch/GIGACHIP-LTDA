"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { enviarCartao, type EnvioCartao } from "@/lib/server/cartao";
import { processEmails } from "@/lib/server/email";

/** Recebe só o token de uso único do cartão. A confirmação vem depois, da API do Mercado Pago. */
export async function pagarCartaoAction(orderId: string, token: string, aparelho: string | null): Promise<EnvioCartao> {
  const h = await headers();
  const r = await enviarCartao(String(orderId), {
    token: String(token),
    device: typeof aparelho === "string" ? aparelho : null,
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
  });
  if (r.ok) after(() => processEmails(2).catch((e) => console.error(`[e-mails] ${e}`)));
  return r;
}
