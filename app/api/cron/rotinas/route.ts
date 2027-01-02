import { timingSafeEqual } from "node:crypto";
import { processQueuedContracts, syncPendingSignatures } from "@/lib/server/contracts";
import { processEmails } from "@/lib/server/email";
import { conferirCartoes } from "@/lib/server/cartao";
import { conferirTestes } from "@/lib/server/teste-gratis";
import { syncOverdue } from "@/lib/server/inadimplencia";
import { expireUnpaidOrders, reconcilePendingPayments, retryPaymentEvents } from "@/lib/server/payments";
import { importFromSheetIfDue, pushPendingToSheet } from "@/lib/server/planilha";
import { downloadPendingMedia } from "@/lib/server/whatsapp";
import { runFunnels, runReferrals } from "@/lib/server/funis";

/**
 * Rotina agendada (Vercel Cron). A Vercel envia "Authorization: Bearer <CRON_SECRET>".
 * Hoje: confere assinaturas, envia contratos da fila, envia e-mails e puxa a inadimplência do Asaas.
 */
/** Roda a cada minuto (Vercel Cron, plano Pro): cada etapa tem o seu próprio intervalo. */
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  // Diferencia "não configurado" de "senha errada" para facilitar o diagnóstico (sem revelar a senha)
  if (!secret) return new Response("cron_secret_nao_configurado_na_vercel", { status: 503 });
  const got = (request.headers.get("authorization") ?? "").trim();
  const expected = `Bearer ${secret}`;
  if (got.length !== expected.length || !timingSafeEqual(Buffer.from(got), Buffer.from(expected))) {
    return new Response("senha_diferente_da_vercel", { status: 401 });
  }
  // Cada etapa roda separada: um erro numa (ex.: D4Sign ou Google fora do ar) não impede as outras.
  // E-mails primeiro: são rápidos e o cliente está esperando.
  const emails = await step("e-mails", () => processEmails(20));
  // Assinaturas já avisadas pela D4Sign (libera o cliente), depois contratos da fila
  const synced = await step("assinaturas", () => syncPendingSignatures(2));
  const contracts = await step("contratos", () => processQueuedContracts(2));
  // Avisos do Asaas que falharam ao processar: tenta de novo (D85)
  const asaasEvents = await step("avisos do Asaas", () => retryPaymentEvents("asaas"));
  const cardEvents = await step("avisos do Mercado Pago", () => retryPaymentEvents("mercadopago"));
  // Pagou e o aviso do Asaas não chegou: confere direto lá, a cada 5 minutos (D85) — antes de expirar
  const payments = await step("conferir pagamentos", () => reconcilePendingPayments());
  // Cartão (D94): na mesma rodada de 5 em 5 minutos
  const cards = "skipped" in payments ? payments : await step("conferir cartões", () => conferirCartoes());
  // Taxa do teste (D96): confere os Pix em aberto e encerra os que passaram de 24 h
  const testes = "skipped" in payments ? payments : await step("conferir testes", () => conferirTestes());
  // Pedidos não pagos em 48 h: expira e apaga a assinatura no Asaas
  const expired = await step("expirar pedidos", () => expireUnpaidOrders());
  // Inadimplência: puxa as cobranças vencidas do Asaas (no máximo 1 vez por hora)
  const overdue = await step("inadimplência", () => syncOverdue());
  // Planilha do gestor: escreve o que ficou pendente e lê números novos (1 vez por hora)
  const sheetWrite = await step("planilha (escrever)", () => pushPendingToSheet());
  const sheetRead = await step("planilha (ler)", () => importFromSheetIfDue());
  // WhatsApp: arquivos recebidos que ficaram para baixar (reserva do download feito no aviso)
  const waMedia = await step("whatsapp (arquivos)", () => downloadPendingMedia(5));
  // Funis automáticos no WhatsApp (D51): só os passos ligados no painel
  const funis = await step("funis", () => runFunnels(20));
  // Indicação (D72): R$ 50 por amigo ativado, liberados em 7 dias; desconto pedido entra na fatura
  const indicacao = await step("indicação", () => runReferrals());
  return Response.json({ contracts, synced, emails, asaasEvents, cardEvents, payments, cards, testes, expired, overdue, sheetWrite, sheetRead, waMedia, funis, indicacao });
}

async function step<T>(name: string, fn: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`[rotina] ${name}: ${error}`);
    return { error };
  }
}
