import "server-only";
import { timingSafeEqual } from "node:crypto";

/**
 * Confere a senha do Vercel Cron ("Authorization: Bearer <CRON_SECRET>"). Devolve a resposta de
 * erro, ou null quando está certa. Diferencia "não configurado" de "senha errada" para facilitar
 * o diagnóstico (sem revelar a senha).
 */
export function recusaCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return new Response("cron_secret_nao_configurado_na_vercel", { status: 503 });
  const got = (request.headers.get("authorization") ?? "").trim();
  const expected = `Bearer ${secret}`;
  if (got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return new Response("senha_diferente_da_vercel", { status: 401 });
  }
  return null;
}
