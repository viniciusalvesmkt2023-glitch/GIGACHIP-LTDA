import "server-only";
import type { PaymentStatus } from "@/lib/domain/order-status";
import type { Tx } from "./db";
import { enqueueEmail } from "./email";

/** Grava o status da cobrança e, na 1ª mensalidade, o do pedido (os triggers do banco fazem o resto). */
export async function applyPaymentStatus(tx: Tx, payment: { id: string; order_id: string; is_first_payment: boolean }, newStatus: PaymentStatus) {
  await tx`
    update public.payments
    set status = ${newStatus},
        paid_at = case when ${newStatus} in ('confirmed', 'received') then coalesce(paid_at, now()) else paid_at end,
        refunded_at = case when ${newStatus} = 'refunded' then coalesce(refunded_at, now()) else refunded_at end
    where id = ${payment.id}`;
  // O status do pedido acompanha a 1ª mensalidade (pago → em andamento, estorno → pendência, histórico)
  if (!payment.is_first_payment) return;
  await tx`update public.orders set payment_status = ${newStatus} where id = ${payment.order_id}`;
  // D22/D28: pagou → e-mail com o formulário de ativação (o contrato vai depois do ID do celular)
  if (newStatus === "confirmed" || newStatus === "received") await enqueueEmail(tx, payment.order_id, "formulario_ativacao");
}
