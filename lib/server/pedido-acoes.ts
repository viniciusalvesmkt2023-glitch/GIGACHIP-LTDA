import "server-only";
import { canTransition, staffCanClose, type OrderStatus } from "@/lib/domain/order-status";
import { asaas } from "@/lib/integrations/asaas/client";
import { sql, withActor } from "./db";
import type { Staff } from "./staff-auth";

/**
 * Ações do menu "⋮" do pedido (D59).
 * - Cancelado: cliente cancelou o plano. Reembolsado: idem, e o dinheiro foi (ou será) devolvido.
 *   Nos dois: a assinatura do Asaas é APAGADA (para de cobrar), a linha vai para "Cancelar na Vivo"
 *   (tela Linhas) e a Watch TV é cancelada. A devolução do dinheiro é feita pelo dono no Asaas.
 * - Resolver pendência: volta o pedido para "em andamento" (o sistema reavalia as etapas).
 */

type Result = { ok: boolean; message: string };

export async function closeOrder(staff: Staff, orderId: string, to: "cancelado" | "cancelado_reembolso", motivo: string): Promise<Result> {
  const reason = motivo.trim();
  if (reason.length < 3) return { ok: false, message: "Escreva o motivo (ex.: cliente pediu para cancelar pelo WhatsApp)." };
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { ok: false, message: "Pedido não encontrado." };
  const [o] = await sql()<{ status: OrderStatus; sub_id: string | null; provider_subscription_id: string | null }[]>`
    select o.status, s.id as sub_id, s.provider_subscription_id
    from public.orders o left join public.subscriptions s on s.order_id = o.id and s.status <> 'cancelled'
    where o.id = ${orderId}`;
  if (!o) return { ok: false, message: "Pedido não encontrado." };
  if (!staffCanClose(o.status, to)) {
    return { ok: false, message: to === "cancelado_reembolso" ? "Este pedido não pode ser marcado como reembolsado (ainda não foi pago ou já foi encerrado)." : "Este pedido já está encerrado." };
  }

  // 1) Para de cobrar: apaga a assinatura no Asaas (se já não existir lá, segue)
  if (o.provider_subscription_id) {
    try {
      await asaas.deleteSubscription(o.provider_subscription_id);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status !== 404) {
        return { ok: false, message: "Não consegui cancelar a assinatura no Asaas agora. Tente de novo em alguns minutos (nada foi alterado)." };
      }
    }
  }

  // 2) Pedido, linha, Watch TV e cobranças pendentes
  const label = to === "cancelado" ? "cancelado pela equipe" : "reembolsado pela equipe";
  const linhas = await withActor({ type: "staff", id: staff.id, reason: `${label}: ${reason}` }, async (tx) => {
    await tx`update public.orders set status = ${to} where id = ${orderId}`;
    if (o.sub_id) await tx`update public.subscriptions set status = 'cancelled', cancelled_at = now() where id = ${o.sub_id}`;
    await tx`update public.payments set status = 'cancelled' where order_id = ${orderId} and status in ('pending', 'overdue')`;
    await tx`
      update public.orders set watch_tv_status = 'cancelado', watch_tv_cancelled_at = now()
      where id = ${orderId} and watch_tv_status in ('pendente', 'ativo')`;
    // Linha ativa (ou bloqueada) → "Cancelar na Vivo" na tela Linhas
    const r = await tx`
      update public.lines set status = 'cancelamento_pendente', sheet_pending = true
      where order_id = ${orderId} and status in ('ativa', 'suspensa', 'suspensao_pendente', 'reativacao_pendente')`;
    await tx`
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (${staff.id}, ${to === "cancelado" ? "pedido_cancelado" : "pedido_reembolsado"}, 'orders', ${orderId},
              ${tx.json({ motivo: reason, assinatura_apagada: Boolean(o.provider_subscription_id) })})`;
    return r.count;
  });
  const partes = [
    to === "cancelado" ? "Pedido marcado como cancelado." : "Pedido marcado como reembolsado.",
    o.provider_subscription_id ? "A assinatura no Asaas foi cancelada (não cobra mais)." : null,
    linhas ? "A linha foi para \"Cancelar na Vivo\" na tela Linhas." : null,
    to === "cancelado_reembolso" ? "Lembre de devolver o dinheiro pelo Asaas." : null,
  ];
  return { ok: true, message: partes.filter(Boolean).join(" ") };
}

export async function resolvePendencia(staff: Staff, orderId: string): Promise<Result> {
  const [o] = await sql()<{ status: OrderStatus }[]>`select status from public.orders where id = ${orderId}`;
  if (!o) return { ok: false, message: "Pedido não encontrado." };
  if (!canTransition(o.status, "em_andamento", "staff")) return { ok: false, message: "O pedido não está com pendência." };
  await withActor({ type: "staff", id: staff.id, reason: "pendência resolvida pela equipe" }, async (tx) => {
    await tx`update public.orders set status = 'em_andamento', problem_reason = null where id = ${orderId}`;
  });
  return { ok: true, message: "Pendência resolvida: o pedido voltou para em andamento." };
}
