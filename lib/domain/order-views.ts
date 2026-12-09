/**
 * Em qual aba da tela Pedidos cada pedido aparece (D69). A mesma regra está em SQL em
 * `lib/server/admin.ts` (ORDER_BUCKET_SQL) — mudou aqui, muda lá.
 *
 * - abertos: o que está andando — prontos/cliente concluindo há até 5 dias, em ativação, pendência,
 *   Pix gerado nas primeiras 24 h e ativados nos últimos 7 dias.
 * - esperando: pronto para ativar ou cliente concluindo há mais de 5 dias — o cliente ainda não
 *   mandou o que falta.
 * - aguardando: Pix gerado há mais de 24 h e ainda não pago (expira sozinho em 48 h).
 * - arquivo: expirados, cancelados e rascunhos.
 * - ativados: ativados há mais de 7 dias (aba "Ativados").
 */
export const ORDER_BUCKETS = ["abertos", "esperando", "aguardando", "arquivo", "ativados"] as const;
export type OrderBucket = (typeof ORDER_BUCKETS)[number];

export const ESPERANDO_DIAS = 5;
const H = 3_600_000;
const D = 24 * H;

export function orderBucket(
  o: { status: string; createdAt: Date; paidAt?: Date | null; readyAt?: Date | null; activatedAt?: Date | null },
  now: Date = new Date(),
): OrderBucket {
  const desde = (d: Date | null | undefined) => now.getTime() - (d ?? o.createdAt).getTime();
  switch (o.status) {
    case "expirado":
    case "cancelado":
    case "cancelado_reembolso":
    case "rascunho":
      return "arquivo";
    case "aguardando_pagamento":
      return desde(o.createdAt) > 24 * H ? "aguardando" : "abertos";
    case "pronto_para_ativacao":
      return desde(o.readyAt) > ESPERANDO_DIAS * D ? "esperando" : "abertos";
    case "em_andamento":
      return desde(o.paidAt) > ESPERANDO_DIAS * D ? "esperando" : "abertos";
    case "ativado":
      return desde(o.activatedAt) > 7 * D ? "ativados" : "abertos";
    default:
      return "abertos";
  }
}
