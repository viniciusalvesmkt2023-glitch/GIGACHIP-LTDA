import "server-only";
import { connection } from "next/server";
import { asaas, AsaasError, type AsaasPayment } from "@/lib/integrations/asaas/client";
import { amountMatches, isPaymentEvent, mapAsaasPaymentStatus, reaisToCents, statusFromEvent } from "@/lib/integrations/asaas/mapping";
import { cancelarCartao, conferirPedidoCartao, processarAvisoMp } from "./cartao";
import { estadoCartao, type EstadoCartao } from "@/lib/integrations/mercadopago/mapping";
import { applyPaymentStatus } from "./pagamento-status";
import { trackAsaasPayment } from "./inadimplencia";
import { aplicarPagamentoTeste } from "./teste-gratis";
import { ehRefTeste } from "@/lib/domain/teste-oferta";
import { sql, withActor } from "./db";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import type { Staff } from "./staff-auth";

type WebhookBody = { id?: string; event?: string; dateCreated?: string; payment?: { id?: string } };

/**
 * Registra o evento (idempotente). Retorna o id interno se ainda precisa ser processado,
 * ou null se já foi processado antes.
 */
export async function recordAsaasEvent(body: WebhookBody): Promise<bigint | null> {
  const event = body.event ?? "DESCONHECIDO";
  const eventId = body.id ?? `${event}:${body.payment?.id ?? "?"}:${body.dateCreated ?? "?"}`;
  const [row] = await sql()<{ id: bigint; processed_at: Date | null }[]>`
    insert into public.webhook_events (provider, event_id, event_type, payload)
    values ('asaas', ${eventId}, ${event}, ${sql().json(body as never)})
    on conflict (provider, event_id) do update set attempts = public.webhook_events.attempts
    returning id, processed_at`;
  return row.processed_at ? null : row.id;
}

/**
 * Processa um evento do Asaas. Nunca confia só no corpo do webhook: consulta a cobrança
 * na API e usa o status de lá (regra do CLAUDE.md).
 */
export async function processAsaasEvent(eventRowId: bigint): Promise<void> {
  const [ev] = await sql()<{ event_type: string; payload: WebhookBody }[]>`
    select event_type, payload from public.webhook_events where id = ${eventRowId}`;
  if (!ev) return;

  const finish = (note: string | null) => sql()`
    update public.webhook_events
    set processed_at = now(), attempts = attempts + 1, last_error = ${note}
    where id = ${eventRowId}`;

  const paymentId = ev.payload.payment?.id;
  if (!isPaymentEvent(ev.event_type) || !paymentId) {
    await finish("ignorado: evento sem cobrança");
    return;
  }

  try {
    const apiPayment = await asaas.getPayment(paymentId).catch((err: unknown) => {
      if (err instanceof AsaasError && err.status === 404) throw new IgnoredEvent("cobrança não existe mais no Asaas");
      throw err;
    });
    if (ehRefTeste(apiPayment.externalReference)) {
      await finish(await aplicarPagamentoTeste(apiPayment)); // taxa do teste (D96): não é pedido de linha
      return;
    }
    // Inadimplência (D29): vale para todos os clientes do Asaas, inclusive os antigos (sem pedido no site)
    await trackAsaasPayment(apiPayment).catch((e) => console.error(`[inadimplencia] webhook: ${e instanceof Error ? e.message : e}`));
    const newStatus = statusFromEvent(ev.event_type, apiPayment.status);

    await withActor({ type: "webhook", reason: ev.event_type }, async (tx) => {
      let [payment] = await tx<{ id: string; order_id: string; amount_cents: number; is_first_payment: boolean }[]>`
        select id, order_id, amount_cents, is_first_payment
        from public.payments where provider_payment_id = ${apiPayment.id} for update`;

      // Mensalidades seguintes são criadas pelo Asaas: vincula pela assinatura
      if (!payment && apiPayment.subscription) {
        const [sub] = await tx<{ id: string; order_id: string; billing_type: string }[]>`
          select id, order_id, billing_type from public.subscriptions
          where provider_subscription_id = ${apiPayment.subscription}`;
        if (sub) {
          [payment] = await tx`
            insert into public.payments
              (order_id, subscription_id, provider_payment_id, billing_type, amount_cents, due_date, invoice_url)
            values (${sub.order_id}, ${sub.id}, ${apiPayment.id}, ${sub.billing_type},
                    ${reaisToCents(apiPayment.value)}, ${apiPayment.dueDate}, ${apiPayment.invoiceUrl})
            returning id, order_id, amount_cents, is_first_payment`;
        }
      }
      if (!payment) throw new IgnoredEvent("cobrança não pertence a nenhum pedido");
      // Valor diferente não adianta reenviar: responder erro só faria o Asaas pausar a fila de avisos
      // (e aí nenhum pagamento chega). Fica anotado no evento e aparece em Integrações.
      if (!amountMatches(apiPayment, payment.amount_cents)) throw new IgnoredEvent(divergente(apiPayment, payment.amount_cents));
      if (!newStatus) throw new IgnoredEvent(`status sem mapeamento: ${apiPayment.status}`);
      await applyPaymentStatus(tx, payment, newStatus);
    });
    await finish(null);
  } catch (err) {
    if (err instanceof IgnoredEvent) {
      await finish(`ignorado: ${err.message}`);
      return;
    }
    await sql()`
      update public.webhook_events set attempts = attempts + 1, last_error = ${String(err)}
      where id = ${eventRowId}`;
    throw err;
  }
}

class IgnoredEvent extends Error {}

const divergente = (p: AsaasPayment, cents: number) => `valor divergente: Asaas ${p.value} × pedido ${cents / 100}`;

// ------------------------------------------------------- conferência direta no Asaas (D85)

/** `differentCents`: foi paga no Asaas, mas com este valor, diferente do pedido (o dono pode aceitar). */
type Conferencia = { ok: boolean; paid: boolean; message: string; differentCents?: number };
type Pendente = { payment_id: string; order_id: string; provider_payment_id: string };

/**
 * Pergunta ao Asaas se a 1ª cobrança de um pedido parado foi paga e, se foi, confirma o pedido.
 * Serve para quando o aviso (webhook) não chega. A resposta vem sempre da API do Asaas.
 */
async function checkFirstPayment(
  p: Pendente,
  actor: Parameters<typeof withActor>[0],
  accept?: { staffId: string; cents: number },
): Promise<Conferencia> {
  const api = await asaas.getPayment(p.provider_payment_id);
  const status = api.deleted ? null : mapAsaasPaymentStatus(api.status);
  if (status !== "confirmed" && status !== "received") {
    const situacao = api.deleted ? "foi removida" : status === "overdue" ? "está vencida, sem pagamento" : status === "pending" ? "ainda está aguardando pagamento" : `está com a situação ${api.status}`;
    return {
      ok: true,
      paid: false,
      message: `No Asaas, a cobrança deste pedido ${situacao}. Se o dinheiro entrou, o cliente pode ter pago outra cobrança: confira lá o nome e o valor.`,
    };
  }
  return withActor(actor, async (tx) => {
    const [payment] = await tx<{ id: string; order_id: string; amount_cents: number; is_first_payment: boolean; status: string; order_status: string }[]>`
      select p.id, p.order_id, p.amount_cents, p.is_first_payment, p.status::text as status, o.status::text as order_status
      from public.payments p join public.orders o on o.id = p.order_id
      where p.id = ${p.payment_id} for update of p`;
    // O aviso do Asaas chegou neste meio-tempo: nada a fazer
    if (!payment || !["pending", "overdue"].includes(payment.status)) return { ok: true, paid: true, message: "O pagamento já estava registrado." };
    if (payment.order_status !== "aguardando_pagamento") return { ok: false, paid: false, message: "Este pedido não está mais aguardando pagamento." };
    const pagoCents = reaisToCents(api.value);
    if (accept && accept.cents === pagoCents && pagoCents !== payment.amount_cents) {
      // O dono aceitou: a cobrança passa a valer o que foi pago de verdade (a mensalidade do plano não muda)
      await tx`update public.payments set amount_cents = ${pagoCents} where id = ${payment.id}`;
      await tx`
        insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
        values (${accept.staffId}, 'pagamento_valor_aceito', 'orders', ${payment.order_id},
                ${tx.json({ de: payment.amount_cents, para: pagoCents, cobranca: p.provider_payment_id })})`;
    } else if (!amountMatches(api, payment.amount_cents)) {
      return {
        ok: false,
        paid: false,
        differentCents: pagoCents,
        message: `A cobrança foi paga, mas com valor diferente: ${formatBRL(pagoCents)} no Asaas e ${formatBRL(payment.amount_cents)} no pedido. Por isso não confirmei sozinho.`,
      };
    }
    await applyPaymentStatus(tx, payment, status);
    return { ok: true, paid: true, message: "Pagamento confirmado no Asaas! O pedido andou e o cliente vai receber o e-mail com o formulário de ativação." };
  });
}

/**
 * Botão "Conferir pagamento no Asaas" do pedido. Com `acceptCents` (só dono/administrador), aceita um
 * valor pago diferente do pedido — só se o Asaas ainda disser que foi pago exatamente esse valor.
 */
export async function checkOrderPayment(staff: Staff, orderId: string, acceptCents?: number): Promise<Conferencia> {
  if (!UUID.test(orderId)) return { ok: false, paid: false, message: "Pedido não encontrado." };
  const [p] = await sql()<(Pendente & { provider: string })[]>`
    select p.id as payment_id, p.order_id, p.provider_payment_id, p.provider
    from public.payments p where p.order_id = ${orderId} and p.is_first_payment and p.provider_payment_id is not null
    order by p.created_at desc limit 1`;
  if (!p) return { ok: false, paid: false, message: "Este pedido não tem cobrança no Asaas." };
  if (p.provider === "mercadopago") return conferirPedidoCartao(orderId);
  if (acceptCents === undefined) return checkFirstPayment(p, { type: "system", id: staff.id, reason: "pagamento conferido no Asaas pela equipe" });
  return checkFirstPayment(
    p,
    { type: "system", id: staff.id, reason: `pago com valor diferente (${formatBRL(acceptCents)}), aceito pela equipe` },
    { staffId: staff.id, cents: acceptCents },
  );
}

const RECONCILE_KEY = "pagamentos_conferidos_em";

/** Rotina: a cada 5 minutos confere no Asaas os pedidos que ainda esperam pagamento. */
export async function reconcilePendingPayments(limit = 20): Promise<{ checked: number; confirmed: number } | { skipped: true }> {
  // Reserva a vez numa consulta só: duas rotinas ao mesmo tempo não conferem em dobro
  const vez = await sql()`
    insert into public.app_settings (key, value, updated_at) values (${RECONCILE_KEY}, 'true'::jsonb, now())
    on conflict (key) do update set updated_at = now()
      where public.app_settings.updated_at < now() - interval '4 minutes 30 seconds'
    returning key`;
  if (vez.length === 0) return { skipped: true };
  // Sorteio: com muitos pedidos parados, todos têm a sua vez
  const rows = await sql()<Pendente[]>`
    select p.id as payment_id, p.order_id, p.provider_payment_id
    from public.payments p join public.orders o on o.id = p.order_id
    where o.status = 'aguardando_pagamento' and p.is_first_payment and p.status in ('pending', 'overdue') and p.provider = 'asaas'
      and p.provider_payment_id is not null and p.created_at < now() - interval '2 minutes'
    order by random() limit ${limit}`;
  let confirmed = 0;
  for (const r of rows) {
    try {
      const c = await checkFirstPayment(r, { type: "system", reason: "pagamento conferido no Asaas (o aviso não chegou)" });
      if (c.paid) confirmed++;
      else if (!c.ok) console.error(`[conferir pagamentos] pedido ${r.order_id}: ${c.message}`);
    } catch (err) {
      console.error(`[conferir pagamentos] pedido ${r.order_id}: ${err instanceof Error ? err.message : err}`);
      if (err instanceof AsaasError && (err.status === 401 || err.status === 429)) break; // chave errada ou limite: não insiste
    }
  }
  return { checked: rows.length, confirmed };
}

/**
 * Rotina: repete os avisos gravados que falharam ao processar (Asaas, Mercado Pago ou banco fora do ar na hora).
 * As 5 primeiras tentativas são de minuto em minuto; depois, a cada 30 minutos, por 7 dias.
 */
export async function retryPaymentEvents(provider: "asaas" | "mercadopago", limit = 10): Promise<{ retried: number; failed: number }> {
  const rows = await sql()<{ id: bigint }[]>`
    select id from public.webhook_events
    where provider = ${provider} and processed_at is null
      and received_at between now() - interval '7 days' and now() - interval '1 minute'
      and (attempts < 5 or extract(minute from now())::int % 30 = 0)
    order by attempts, id limit ${limit}`;
  let failed = 0;
  for (const { id } of rows) {
    try {
      await (provider === "asaas" ? processAsaasEvent(id) : processarAvisoMp(id));
    } catch (err) {
      failed++;
      console.error(`[webhook ${provider}] nova tentativa do evento ${id} falhou: ${err instanceof Error ? err.message : err}`);
    }
  }
  return { retried: rows.length, failed };
}

/** Saúde dos avisos de pagamento, para a tela Integrações (sem dados pessoais). */
export async function webhookHealth(provider: "asaas" | "mercadopago"): Promise<{ last: Date | null; problems: number; lastProblem: string | null }> {
  const [r] = await sql()<{ last: Date | null; problems: number; last_problem: string | null }[]>`
    select (select max(received_at) from public.webhook_events where provider = ${provider}) as last,
           count(*)::int as problems,
           (array_agg(last_error order by received_at desc))[1] as last_problem
    from public.webhook_events
    where provider = ${provider} and received_at > now() - interval '7 days'
      and ((processed_at is null and last_error is not null) or last_error like '%valor divergente%' or last_error like 'atenção:%')`;
  return { last: r.last, problems: r.problems, lastProblem: r.last_problem };
}

/** Dados mínimos para a página de pagamento (sem dados pessoais). */
export type PaymentView = {
  orderCode: string;
  status: string;
  paymentStatus: string;
  planName: string;
  planSlug: string;
  amountCents: number;
  /** Watch TV junto (D44), já somada em amountCents. */
  watchTvCents: number | null;
  billingType: "pix" | "credit_card" | "boleto" | "undefined";
  providerPaymentId: string | null;
  invoiceUrl: string | null;
  /** Só nos pedidos no cartão pelo Mercado Pago (D94): em que pé está o cartão. */
  cartao: EstadoCartao | null;
  expiresAt: Date | null;
  simType: "esim" | "physical";
  /** Cupom aplicado na 1ª mensalidade pelo funil do WhatsApp (D53): percentual e valor sem desconto. */
  cupom: { percent: number; originalCents: number } | null;
  /** Taxa do teste descontada na 1ª mensalidade (D96). */
  descontoTeste: number | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getPaymentView(orderId: string): Promise<PaymentView | null> {
  await connection();
  if (!UUID.test(orderId)) return null;
  const [row] = await sql()<
    {
      code: string;
      status: string;
      payment_status: string;
      plan_name: string;
      plan_slug: string;
      monthly_price_cents: number;
      watch_tv_cents: number | null;
      first_amount_cents: number | null;
      billing_type: PaymentView["billingType"] | null;
      provider_payment_id: string | null;
      invoice_url: string | null;
      expires_at: Date | null;
      sim_type: "esim" | "physical";
      cupom_percent: number | null;
      cupom_original: number | null;
      desconto_teste: number | null;
      sub_provider: string | null;
      sub_ref: string | null;
    }[]
  >`
    select o.code, o.status, o.payment_status, o.plan_snapshot->>'name' as plan_name, o.plan_snapshot->>'slug' as plan_slug, o.sim_type::text as sim_type,
           o.monthly_price_cents, o.watch_tv_cents, p.amount_cents as first_amount_cents, p.billing_type, p.provider_payment_id, p.invoice_url, o.expires_at,
           d.percent as cupom_percent, d.original_cents as cupom_original,
           (select t.fee_cents from public.free_trials t where t.credit_order_id = o.id and t.credit_applied_at is not null limit 1) as desconto_teste,
           s.provider as sub_provider, s.provider_subscription_id as sub_ref
    from public.orders o
    left join public.subscriptions s on s.order_id = o.id
    left join public.order_discounts d on d.order_id = o.id and d.kind = 'cupom_pix' and d.applied_at is not null and d.reverted_at is null
    left join public.payments p on p.order_id = o.id and p.is_first_payment
    where o.id = ${orderId}
    order by p.created_at desc nulls last
    limit 1`;
  if (!row) return null;
  return {
    orderCode: shortOrderNumber(row.code),
    status: row.status,
    paymentStatus: row.payment_status,
    planName: row.plan_name,
    planSlug: row.plan_slug,
    // Valor da 1ª cobrança (linha + Watch TV, se levou)
    amountCents: row.first_amount_cents ?? row.monthly_price_cents + (row.watch_tv_cents ?? 0),
    watchTvCents: row.watch_tv_cents,
    billingType: row.billing_type ?? "pix",
    providerPaymentId: row.provider_payment_id,
    invoiceUrl: row.invoice_url,
    cartao: row.sub_provider === "mercadopago" ? estadoCartao(row.sub_ref) : null,
    expiresAt: row.expires_at,
    simType: row.sim_type,
    cupom: row.cupom_percent && row.cupom_original ? { percent: row.cupom_percent, originalCents: row.cupom_original } : null,
    descontoTeste: row.desconto_teste,
  };
}

/**
 * Pedido que não foi pago no prazo (48 h): expira e APAGA a assinatura no Asaas, para não gerar
 * cobrança todo mês para quem desistiu (o Asaas remove junto as cobranças pendentes/vencidas dela).
 */
export async function expireUnpaidOrders(limit = 10): Promise<number> {
  const rows = await sql()<{ order_id: string; subscription_id: string | null; provider_subscription_id: string | null; provider: string | null }[]>`
    select o.id as order_id, s.id as subscription_id, s.provider_subscription_id, s.provider
    from public.orders o left join public.subscriptions s on s.order_id = o.id
    where o.status = 'aguardando_pagamento' and o.expires_at < now()
      and o.payment_status not in ('confirmed', 'received')
    order by o.expires_at limit ${limit}`;
  let n = 0;
  for (const r of rows) {
    if (r.provider === "mercadopago") {
      try {
        // Cartão: confere se pagou no último minuto; se não, cancela a assinatura lá
        if (r.provider_subscription_id && (await conferirPedidoCartao(r.order_id)).paid) continue;
        const [s] = await sql()<{ sub: string | null }[]>`select provider_subscription_id as sub from public.subscriptions where order_id = ${r.order_id}`;
        await cancelarCartao(s?.sub ?? null);
      } catch (err) {
        console.error(`[expirar] não foi possível encerrar o cartão: ${err instanceof Error ? err.message : err}`);
        continue;
      }
    } else if (r.provider_subscription_id) {
      try {
        // Confere antes: se pagou no último minuto, não expira (o webhook vai processar)
        const first = await sql()<{ provider_payment_id: string }[]>`
          select provider_payment_id from public.payments where order_id = ${r.order_id} and is_first_payment`;
        if (first[0]) {
          const api = await asaas.getPayment(first[0].provider_payment_id);
          if (["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(api.status)) continue;
        }
        await asaas.deleteSubscription(r.provider_subscription_id);
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status !== 404) {
          console.error(`[expirar] não foi possível apagar a assinatura: ${err instanceof Error ? err.message : err}`);
          continue;
        }
      }
    }
    await withActor({ type: "system", reason: "não pagou no prazo (48 h)" }, async (tx) => {
      await tx`update public.orders set status = 'expirado' where id = ${r.order_id} and status = 'aguardando_pagamento'`;
      if (r.subscription_id) {
        await tx`update public.subscriptions set status = 'cancelled', cancelled_at = now() where id = ${r.subscription_id}`;
      }
      await tx`update public.payments set status = 'cancelled' where order_id = ${r.order_id} and status in ('pending', 'overdue')`;
    });
    n++;
  }
  return n;
}
