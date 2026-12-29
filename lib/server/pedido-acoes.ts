import "server-only";
import { formatDate, nextDueOnOrAfter, parseDate, todayInSaoPaulo } from "@/lib/domain/billing";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { canTransition, reopenTarget, staffCanClose, type OrderStatus } from "@/lib/domain/order-status";
import { asaas } from "@/lib/integrations/asaas/client";
import { centsToReais } from "@/lib/integrations/asaas/mapping";
import { cancelarCartao } from "./cartao";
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
  const [o] = await sql()<{ status: OrderStatus; sub_id: string | null; provider_subscription_id: string | null; provider: string | null }[]>`
    select o.status, s.id as sub_id, s.provider_subscription_id, s.provider
    from public.orders o left join public.subscriptions s on s.order_id = o.id and s.status <> 'cancelled'
    where o.id = ${orderId}`;
  if (!o) return { ok: false, message: "Pedido não encontrado." };
  if (!staffCanClose(o.status, to)) {
    return { ok: false, message: to === "cancelado_reembolso" ? "Este pedido não pode ser marcado como reembolsado (ainda não foi pago ou já foi encerrado)." : "Este pedido já está encerrado." };
  }

  // 1) Para de cobrar: apaga a assinatura no Asaas ou no Mercado Pago (se já não existir lá, segue)
  const onde = o.provider === "mercadopago" ? "Mercado Pago" : "Asaas";
  if (o.provider === "mercadopago") {
    try {
      await cancelarCartao(o.provider_subscription_id);
    } catch {
      return { ok: false, message: "Não consegui cancelar a cobrança no Mercado Pago agora. Tente de novo em alguns minutos (nada foi alterado)." };
    }
  } else if (o.provider_subscription_id) {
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
    o.provider_subscription_id ? `A assinatura no ${onde} foi cancelada (não cobra mais).` : null,
    linhas ? "A linha foi para \"Cancelar na Vivo\" na tela Linhas." : null,
    to === "cancelado_reembolso" ? `Lembre de devolver o dinheiro pelo ${onde}.` : null,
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

// ------------------------------------------------------------------ desfazer cancelamento (D67)

const REABRIR_DIAS = 30;

export type ReopenInfo = {
  voltaPara: OrderStatus;
  /** A assinatura do Asaas foi apagada junto com o cancelamento e pode ser refeita. */
  cobranca: null | { billingType: "pix" | "card"; valorCents: number; proximoVencimento: string };
  /** Era no cartão (D94): só o cliente pode voltar a cobrança, cadastrando o cartão de novo. */
  cartao: boolean;
};

/** O pedido pode voltar? (cancelado há até 30 dias, já pago, e de uma situação que dá para voltar) */
export async function reopenInfo(orderId: string): Promise<ReopenInfo | null> {
  const [o] = await sql()<{
    status: OrderStatus; cancelled_at: Date | null; payment_status: string; before: OrderStatus | null;
    sub_status: string | null; sub_cancelled_at: Date | null; billing_type: "pix" | "card" | null; valor: number | null;
    due_day: number | null; next_due_date: string | null; provider_customer_id: string | null; provider: string | null;
  }[]>`
    select o.status, o.cancelled_at, o.payment_status::text as payment_status,
           (select e.from_value from public.order_events e
             where e.order_id = o.id and e.field = 'status' and e.to_value = 'cancelado'
             order by e.created_at desc limit 1)::public.order_status as before,
           s.status::text as sub_status, s.cancelled_at as sub_cancelled_at, s.billing_type::text as billing_type,
           s.monthly_price_cents as valor, s.due_day, s.next_due_date::text as next_due_date, s.provider_customer_id, s.provider
    from public.orders o left join public.subscriptions s on s.order_id = o.id
    where o.id = ${orderId}`;
  if (!o || o.status !== "cancelado" || !o.cancelled_at || !o.before) return null;
  if (Date.now() - o.cancelled_at.getTime() > REABRIR_DIAS * 86_400_000) return null;
  if (!["confirmed", "received"].includes(o.payment_status)) return null;
  const voltaPara = reopenTarget(o.before);
  if (!voltaPara) return null;
  // Só refaz a cobrança que foi apagada junto com o cancelamento (até 5 minutos de diferença)
  const apagadaJunto =
    o.sub_status === "cancelled" && o.sub_cancelled_at && o.provider_customer_id && o.billing_type && o.valor && o.due_day &&
    Math.abs(o.sub_cancelled_at.getTime() - o.cancelled_at.getTime()) < 5 * 60_000;
  const cartao = o.provider === "mercadopago" && o.sub_status === "cancelled";
  return {
    voltaPara,
    cartao,
    cobranca: apagadaJunto && !cartao
      ? {
          billingType: o.billing_type!,
          valorCents: o.valor!,
          proximoVencimento: formatDate(nextDueOnOrAfter(todayInSaoPaulo(), o.due_day!, o.next_due_date ? parseDate(o.next_due_date) : null)),
        }
      : null,
  };
}

const SITUACAO: Partial<Record<OrderStatus, string>> = {
  pronto_para_ativacao: "Pronto para ativar",
  em_andamento: "em andamento",
  pendencia: "pendência",
};

/**
 * Desfaz um cancelamento feito por engano (ex.: "Liberar para venda" no número errado). O pedido
 * volta para onde estava (ativado volta para "Pronto para ativar", para ligar o número certo).
 * Com `refazerCobranca`, cria de novo a assinatura mensal no Asaas (mesmo valor e dia de
 * vencimento) — só quando o dono pede, nunca sozinho.
 */
export async function reopenOrder(staff: Staff, orderId: string, motivo: string, refazerCobranca: boolean): Promise<Result> {
  const reason = motivo.trim();
  if (reason.length < 3) return { ok: false, message: "Escreva o motivo (ex.: liberei o número errado sem querer)." };
  const info = await reopenInfo(orderId);
  if (!info) return { ok: false, message: `Este pedido não pode mais ser reaberto (só cancelados há até ${REABRIR_DIAS} dias e já pagos).` };

  let novaAssinatura: string | null = null;
  if (refazerCobranca && info.cobranca) {
    const [d] = await sql()<{ provider_customer_id: string; code: string; plan_name: string }[]>`
      select s.provider_customer_id, o.code, o.plan_snapshot->>'name' as plan_name
      from public.subscriptions s join public.orders o on o.id = s.order_id where s.order_id = ${orderId}`;
    try {
      const sub = await asaas.createSubscription({
        customer: d.provider_customer_id,
        billingType: info.cobranca.billingType === "pix" ? "PIX" : "CREDIT_CARD",
        value: centsToReais(info.cobranca.valorCents),
        nextDueDate: info.cobranca.proximoVencimento,
        cycle: "MONTHLY",
        description: `Gigachip — ${d.plan_name} (${formatBRL(info.cobranca.valorCents)}/mês) — pedido ${shortOrderNumber(d.code)}`,
        externalReference: orderId,
      });
      novaAssinatura = sub.id;
    } catch (e) {
      return { ok: false, message: `O Asaas não aceitou refazer a cobrança agora (nada foi alterado): ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  try {
    await withActor({ type: "staff", id: staff.id, reason: `cancelamento desfeito: ${reason}` }, async (tx) => {
      const r = await tx`
        update public.orders
        set status = ${info.voltaPara}, cancelled_at = null,
            watch_tv_status = case when watch_tv_status = 'cancelado' and watch_tv_cancelled_at >= cancelled_at - interval '5 minutes'
                                   then case when watch_tv_activated_at is not null then 'ativo' else 'pendente' end
                                   else watch_tv_status end,
            watch_tv_cancelled_at = case when watch_tv_status = 'cancelado' and watch_tv_cancelled_at >= cancelled_at - interval '5 minutes'
                                         then null else watch_tv_cancelled_at end
        where id = ${orderId} and status = 'cancelado'`;
      if (!r.count) throw new Error("o pedido mudou enquanto isso");
      if (novaAssinatura && info.cobranca) {
        await tx`
          update public.subscriptions
          set provider_subscription_id = ${novaAssinatura}, status = 'active', cancelled_at = null,
              next_due_date = ${info.cobranca.proximoVencimento}::date
          where order_id = ${orderId}`;
      }
      await tx`
        insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
        values (${staff.id}, 'pedido_reaberto', 'orders', ${orderId},
                ${tx.json({ motivo: reason, voltou_para: info.voltaPara, cobranca_refeita: Boolean(novaAssinatura) })})`;
    });
  } catch (e) {
    // Não deixa uma assinatura nova cobrando sem pedido
    if (novaAssinatura) await asaas.deleteSubscription(novaAssinatura).catch(() => undefined);
    return { ok: false, message: `Não deu para reabrir: ${e instanceof Error ? e.message : String(e)}` };
  }

  const [y, m, d] = info.cobranca?.proximoVencimento.split("-") ?? [];
  return {
    ok: true,
    message: [
      `Pedido reaberto: voltou para ${SITUACAO[info.voltaPara] ?? info.voltaPara}.`,
      novaAssinatura ? `A cobrança mensal foi refeita no Asaas (próximo vencimento ${d}/${m}/${y}).` : null,
      info.cobranca && !novaAssinatura ? "A cobrança mensal NÃO foi refeita: o cliente não será cobrado até você refazer." : null,
      info.cartao ? "A cobrança no cartão NÃO volta sozinha: peça para o cliente cadastrar o cartão de novo na Área do Cliente (Trocar cartão)." : null,
      info.voltaPara === "pronto_para_ativacao" ? "Agora use “Ativar linha” e escolha o número certo." : null,
    ].filter(Boolean).join(" "),
  };
}
