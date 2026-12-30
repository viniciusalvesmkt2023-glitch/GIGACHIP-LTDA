import "server-only";
import { createHmac, randomUUID } from "node:crypto";
import { formatDate, todayInSaoPaulo } from "@/lib/domain/billing";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { parseConfigCartao, type ConfigCartao } from "@/lib/domain/preco-cartao";
import { mercadoPago, mercadoPagoConfigured, MpError, type MpAssinatura, type MpFatura, type MpPagamento } from "@/lib/integrations/mercadopago/client";
import {
  assinaturaReal, clienteMp, cobrancaMp, cobrancaMpNova, descricaoAssinatura, diaSp, motivoRecusa, MP_CRIANDO, MP_RECUSADO, situacaoPagamento,
} from "@/lib/integrations/mercadopago/mapping";
import { avisarCartaoCancelado } from "./avisos";
import { sql, withActor } from "./db";
import { env } from "./env";
import { applyPaymentStatus } from "./pagamento-status";
import type { Staff } from "./staff-auth";

/**
 * Cartão de crédito com cobrança mensal pelo Mercado Pago (D94). O Pix continua no Asaas.
 *
 * O cliente digita o cartão em campos do próprio Mercado Pago dentro da nossa página; aqui só chega um
 * token de uso único. A assinatura é criada com ele e o Mercado Pago cobra todo mês sozinho. O pagamento
 * só vale depois de consultado na API deles (nunca pelo que o navegador ou o aviso dizem).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGO = ["confirmed", "received"];
const centavos = (v: number | string) => Math.round(Number(v) * 100);
const erro = (e: unknown) => (e instanceof MpError ? `${e.message} ${e.detail}` : e instanceof Error ? e.message : String(e));

// ------------------------------------------------------------------ configuração

export const CARTAO_KEY = "cartao_site";

export async function getConfigCartao(): Promise<ConfigCartao> {
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${CARTAO_KEY}`;
  return parseConfigCartao(row?.value);
}

/** Acréscimo do cartão se ele está à venda no site; null = só Pix. Nunca derruba a página de planos. */
export async function cartaoNoSite(): Promise<number | null> {
  if (!mercadoPagoConfigured()) return null;
  try {
    const c = await getConfigCartao();
    return c.ligado ? c.acrescimo : null;
  } catch (e) {
    console.error(`[cartão] configuração: ${erro(e)}`);
    return null;
  }
}

export async function setConfigCartao(staff: Staff, c: ConfigCartao): Promise<void> {
  await sql()`
    insert into public.app_settings (key, value, updated_by, updated_at)
    values (${CARTAO_KEY}, ${sql().json(c)}, ${staff.id}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'alterar_cartao_site', 'app_settings', ${CARTAO_KEY}, ${sql().json(c)})`;
}

// ------------------------------------------------------------------ cliente envia o cartão

export type EnvioCartao = { ok: boolean; message?: string };
type Meta = { token: string; device: string | null; ip: string | null };

const TOKEN = /^[\w-]{16,100}$/;
const MAX_POR_PEDIDO = 6; // em 24 h
const MAX_POR_IP = 15; // por hora
const RECUSADO = "O cartão não foi aprovado. Confira os dados ou use outro cartão de crédito.";
const FALHOU = "Não conseguimos falar com o Mercado Pago agora. Tente de novo em alguns minutos ou pague com Pix.";

/** Trava contra quem usa a página para testar cartões roubados. */
async function podeTentar(orderId: string, ip: string | null, aparelho: boolean): Promise<boolean> {
  const hash = ip ? createHmac("sha256", env().CPF_HASH_KEY).update(`cartao:${ip}`).digest("hex") : null;
  const [n] = await sql()<{ pedido: number; ip: number }[]>`
    select count(*) filter (where entity_id = ${orderId} and created_at > now() - interval '1 day')::int as pedido,
           count(*) filter (where metadata->>'origem' = ${hash}::text and created_at > now() - interval '1 hour')::int as ip
    from public.audit_log where action = 'cartao_enviado' and created_at > now() - interval '1 day'`;
  if (n.pedido >= MAX_POR_PEDIDO || n.ip >= MAX_POR_IP) return false;
  await sql()`
    insert into public.audit_log (action, entity, entity_id, metadata)
    values ('cartao_enviado', 'orders', ${orderId}, ${sql().json({ origem: hash, aparelho })})`;
  return true;
}

type Dados = { code: string; plan_name: string; tv: boolean; email: string; cents: number; customer_id: string };
const dadosDoPedido = async (orderId: string) => {
  const [d] = await sql()<Dados[]>`
    select o.code, o.plan_snapshot->>'name' as plan_name, o.customer_id, s.monthly_price_cents as cents, c.email::text as email,
           (o.watch_tv_cents is not null and o.watch_tv_status is distinct from 'cancelado') as tv
    from public.orders o join public.customers c on c.id = o.customer_id join public.subscriptions s on s.order_id = o.id
    where o.id = ${orderId}`;
  return d;
};

const corpo = (orderId: string, d: Dados, token: string, comecaEm?: string) => ({
  descricao: descricaoAssinatura(d.plan_name, d.tv, shortOrderNumber(d.code)),
  pedidoId: orderId,
  email: d.email,
  token,
  valor: d.cents / 100,
  voltarPara: `${env().APP_URL.replace(/\/$/, "")}/minha-area`,
  comecaEm,
});

/** 1ª compra: cria a assinatura com o cartão digitado. Uma tentativa por vez em cada pedido. */
export async function enviarCartao(orderId: string, m: Meta): Promise<EnvioCartao> {
  if (!UUID.test(orderId) || !TOKEN.test(m.token)) return { ok: false, message: "Confira os dados do cartão e tente de novo." };
  if (!mercadoPagoConfigured()) return { ok: false, message: FALHOU };
  const d = await dadosDoPedido(orderId);
  if (!d) return { ok: false, message: "Pedido não encontrado." };
  if (!(await podeTentar(orderId, m.ip, Boolean(m.device)))) {
    return { ok: false, message: "Muitas tentativas com cartão. Espere um pouco ou pague com Pix." };
  }

  // Reserva a vez: clique duplo ou duas abas não criam duas assinaturas
  const reserva = `${MP_CRIANDO}${randomUUID()}`;
  const [vez] = await sql()<{ antes: string | null }[]>`
    with antes as (
      select s.id, s.provider_subscription_id as v from public.subscriptions s join public.orders o on o.id = s.order_id
      where s.order_id = ${orderId} and s.provider = 'mercadopago' and s.status = 'active'
        and o.status = 'aguardando_pagamento' and o.expires_at > now()
        and (s.provider_subscription_id is null or s.provider_subscription_id like ${`${MP_RECUSADO}%`}
             or (s.provider_subscription_id like ${`${MP_CRIANDO}%`} and s.updated_at < now() - interval '1 minute'))
      for update of s)
    update public.subscriptions s set provider_subscription_id = ${reserva} from antes where s.id = antes.id returning antes.v as antes`;
  if (!vez) return { ok: true, message: "Este pedido já tem um cartão enviado. Estamos confirmando o pagamento." };

  const soltar = (para: string | null) => sql()`
    update public.subscriptions set provider_subscription_id = ${para} where order_id = ${orderId} and provider_subscription_id = ${reserva}`;

  let nova: MpAssinatura;
  try {
    // A tentativa anterior ficou sem resposta: pode ter dado certo lá. Procura antes de criar outra
    const perdida = vez.antes?.startsWith(MP_CRIANDO) ? await procurarAssinatura(orderId, d.email) : null;
    nova = perdida ?? (await mercadoPago.criarAssinatura(corpo(orderId, d, m.token), m.device));
  } catch (e) {
    const status = e instanceof MpError ? e.status : 0;
    console.error(`[cartão] pedido ${shortOrderNumber(d.code)}: ${erro(e)}`);
    if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
      // Só recusa do cartão; chave trocada ("card token not found") é problema nosso, não do cliente
      const cartaoRuim = status === 400 && /CC_VAL|rejected/i.test((e as MpError).detail);
      await soltar(cartaoRuim ? `${MP_RECUSADO}${randomUUID()}` : null);
      await sql()`
        insert into public.audit_log (action, entity, entity_id, metadata)
        values ('cartao_recusado', 'orders', ${orderId}, ${sql().json({ detail: (e as MpError).detail, status })})`;
      return { ok: false, message: cartaoRuim ? RECUSADO : FALHOU };
    }
    // Sem resposta (tempo esgotado ou erro lá): pode ter sido criada. A reserva fica e a rotina confere
    return { ok: true, message: "Estamos confirmando o seu cartão com o Mercado Pago." };
  }

  await sql()`
    update public.subscriptions set provider_subscription_id = ${nova.id}, next_due_date = coalesce(${diaSp(nova.next_payment_date)}::date, next_due_date)
    where order_id = ${orderId} and provider_subscription_id = ${reserva}`;
  await sincronizarAssinatura(nova.id).catch((e) => console.error(`[cartão] conferir depois de criar: ${erro(e)}`));
  return { ok: true };
}

async function procurarAssinatura(orderId: string, email: string): Promise<MpAssinatura | null> {
  const { results } = await mercadoPago.assinaturasDoEmail(email);
  return results?.find((r) => r.external_reference === orderId && r.status === "authorized") ?? null;
}

/**
 * Área do Cliente → "Trocar cartão". Se a assinatura foi cancelada (3 meses sem pagar, pedido reaberto),
 * cria outra: cobra no próximo vencimento, ou hoje se já venceu.
 */
export async function trocarCartao(orderId: string, m: Meta): Promise<EnvioCartao> {
  if (!UUID.test(orderId) || !TOKEN.test(m.token)) return { ok: false, message: "Confira os dados do cartão e tente de novo." };
  const [s] = await sql()<{ id: string; sub: string | null; status: string; order_status: string; next: string | null; due_day: number }[]>`
    select s.id, s.provider_subscription_id as sub, s.status::text as status, o.status::text as order_status, s.next_due_date::text as next, s.due_day
    from public.subscriptions s join public.orders o on o.id = s.order_id
    where s.order_id = ${orderId} and s.provider = 'mercadopago'`;
  if (!s || ["rascunho", "aguardando_pagamento", "expirado", "cancelado", "cancelado_reembolso"].includes(s.order_status)) {
    return { ok: false, message: "Este plano não tem cobrança no cartão ativa." };
  }
  if (!(await podeTentar(orderId, m.ip, Boolean(m.device)))) return { ok: false, message: "Muitas tentativas com cartão. Tente de novo mais tarde ou fale com a gente." };
  try {
    if (s.status !== "cancelled" && assinaturaReal(s.sub)) {
      const atual = await mercadoPago.assinatura(s.sub);
      if (atual.status !== "cancelled") {
        await mercadoPago.trocarCartao(s.sub, m.token, m.device);
        if (atual.status === "paused") await mercadoPago.reativarAssinatura(s.sub);
        await registrarTroca(orderId, "cartao_trocado");
        await sincronizarAssinatura(s.sub).catch((e) => console.error(`[cartão] conferir depois da troca: ${erro(e)}`));
        return { ok: true, message: "Cartão trocado! As próximas cobranças saem nele." };
      }
    }
    const reserva = `${MP_CRIANDO}${randomUUID()}`;
    const [vez] = await sql()`
      update public.subscriptions set provider_subscription_id = ${reserva}
      where id = ${s.id} and provider_subscription_id is not distinct from ${s.sub}
        and (provider_subscription_id is null or provider_subscription_id not like ${`${MP_CRIANDO}%`} or updated_at < now() - interval '1 minute')
      returning id`;
    if (!vez) return { ok: true, message: "Já recebemos um cartão agora há pouco. Estamos confirmando." };
    const d = (await dadosDoPedido(orderId))!;
    const hoje = formatDate(todayInSaoPaulo());
    const futuro = s.next && s.next > hoje ? `${s.next}T12:00:00.000-03:00` : undefined;
    let nova: MpAssinatura;
    try {
      nova = (s.sub?.startsWith(MP_CRIANDO) ? await procurarAssinatura(orderId, d.email) : null)
        ?? (await mercadoPago.criarAssinatura(corpo(orderId, d, m.token, futuro), m.device));
    } catch (e) {
      const certo = e instanceof MpError && e.status >= 400 && e.status < 500;
      if (certo) await sql()`update public.subscriptions set provider_subscription_id = ${s.sub} where id = ${s.id} and provider_subscription_id = ${reserva}`;
      throw e;
    }
    await sql()`
      update public.subscriptions set provider_subscription_id = ${nova.id}, status = 'active', cancelled_at = null,
             next_due_date = coalesce(${diaSp(nova.next_payment_date)}::date, next_due_date)
      where id = ${s.id}`;
    await registrarTroca(orderId, "cartao_recadastrado");
    return { ok: true, message: futuro ? "Cartão cadastrado! A próxima cobrança sai no vencimento." : "Cartão cadastrado! A mensalidade será cobrada nele hoje." };
  } catch (e) {
    console.error(`[cartão] troca: ${erro(e)}`);
    return { ok: false, message: e instanceof MpError && e.status === 400 ? RECUSADO : "Não conseguimos trocar o cartão agora. Tente de novo em alguns minutos." };
  }
}

const registrarTroca = (orderId: string, action: string) => sql()`
  insert into public.audit_log (action, entity, entity_id, metadata) values (${action}, 'orders', ${orderId}, '{}'::jsonb)`;

// ------------------------------------------------------------------ conferir no Mercado Pago

class Ignorado extends Error {}
/** Precisa de alguém olhar: aparece em Integrações. */
const atencao = (m: string) => new Ignorado(`atenção: ${m}`);

type Vinculo = {
  sub_id: string; order_id: string; sub_status: string; provider_subscription_id: string | null;
  order_status: string; customer_id: string; name: string;
};
const acharVinculo = async (por: { sub?: string; pedido?: string }): Promise<Vinculo | undefined> => {
  const [v] = await sql()<Vinculo[]>`
    select s.id as sub_id, s.order_id, s.status::text as sub_status, s.provider_subscription_id, o.status::text as order_status,
           o.customer_id, c.full_name as name
    from public.subscriptions s join public.orders o on o.id = s.order_id join public.customers c on c.id = o.customer_id
    where s.provider = 'mercadopago'
      and (s.provider_subscription_id = ${por.sub ?? null}::text or s.order_id = ${por.pedido ?? null}::uuid)`;
  return v;
};

/** Acha o pedido da assinatura. Se o aviso chegou antes de gravarmos o id, liga pelo número do pedido. */
async function vincular(a: MpAssinatura, faturas: MpFatura[]): Promise<Vinculo> {
  const direto = await acharVinculo({ sub: a.id });
  if (direto) return direto;
  const ref = a.external_reference ?? "";
  const v = UUID.test(ref) ? await acharVinculo({ pedido: ref }) : undefined;
  if (!v) throw new Ignorado("assinatura não pertence a nenhum pedido");

  const paga = faturas.some((f) => f.payment?.status === "approved");
  const livre = v.provider_subscription_id === null || v.provider_subscription_id.startsWith(MP_CRIANDO);
  const esperando = v.order_status === "aguardando_pagamento" && v.sub_status === "active";
  // Cartão cadastrado de novo num pedido já ativo: o aviso pode chegar antes da nossa gravação
  const recadastro = Boolean(v.provider_subscription_id?.startsWith(MP_CRIANDO)) && !["expirado", "cancelado", "cancelado_reembolso"].includes(v.order_status);
  if ((livre && a.status === "authorized" && (esperando || recadastro)) || (esperando && paga && !assinaturaReal(v.provider_subscription_id))) {
    const [ok] = await sql()`
      update public.subscriptions set provider_subscription_id = ${a.id}, status = 'active', cancelled_at = null
      where id = ${v.sub_id} and provider_subscription_id is not distinct from ${v.provider_subscription_id} returning id`;
    if (!ok) throw new Error("a assinatura do pedido mudou enquanto conferíamos: tentar de novo");
    return { ...v, provider_subscription_id: a.id, sub_status: "active" };
  }
  // Assinatura que sobrou (cartão recusado, tentativa repetida, pedido encerrado): não pode ficar cobrando
  if (a.status === "authorized" || a.status === "paused") await mercadoPago.cancelarAssinatura(a.id);
  if (paga) throw atencao(`pagamento aprovado numa assinatura que não é a do pedido (pedido ${ref.slice(0, 8)}). Confira no Mercado Pago se precisa devolver.`);
  throw new Ignorado("assinatura antiga deste pedido, já encerrada");
}

/**
 * Traz a situação de uma assinatura e das cobranças dela. Pode rodar quantas vezes for: o resultado é o mesmo.
 * `focoId`: fatura de que o aviso fala — confere mesmo se já estava paga (estorno, contestação).
 */
export async function sincronizarAssinatura(id: string, focoId?: string): Promise<{ pago: boolean; recusado: boolean }> {
  const [a, lista] = await Promise.all([mercadoPago.assinatura(id), mercadoPago.faturas({ preapproval_id: id })]);
  const v = await vincular(a, lista);
  const out = { pago: false, recusado: false };
  const faturas = [...lista].sort((x, y) => (x.debit_date ?? x.date_created ?? "").localeCompare(y.debit_date ?? y.date_created ?? ""));
  const resolvidas = new Set(
    (await sql()<{ id: string }[]>`
      select provider_payment_id as id from public.payments
      where subscription_id = ${v.sub_id} and status not in ('pending', 'overdue')`).map((r) => r.id),
  );
  let problema: Error | null = null;
  for (const f of faturas) {
    if (resolvidas.has(cobrancaMp(f.id)) && String(f.id) !== focoId) continue;
    if (!f.payment?.id) continue; // agendada: ainda não tentou cobrar
    const p = await mercadoPago.pagamento(String(f.payment.id));
    try {
      const r = await aplicarFatura(v, f, p);
      if (r === "pago") out.pago = true;
      if (r === "recusado") out.recusado = true;
    } catch (e) {
      if (!(e instanceof Ignorado)) throw e;
      problema = e;
    }
  }

  // 1º pagamento recusado: encerra esta assinatura (o Mercado Pago tentaria de novo sozinho) e pede outro cartão
  if (out.recusado && !out.pago) {
    await mercadoPago.cancelarAssinatura(id).catch((e) => {
      if (!(e instanceof MpError && e.status === 400)) console.error(`[cartão] cancelar assinatura recusada: ${erro(e)}`);
    });
  } else if (v.sub_status !== "cancelled") {
    const proximo = diaSp(a.next_payment_date);
    if (a.status === "cancelled") await assinaturaCancelada(v);
    else if (proximo) await sql()`update public.subscriptions set next_due_date = ${proximo}::date where id = ${v.sub_id} and next_due_date is distinct from ${proximo}::date`;
  }
  if (problema) throw problema;
  return out;
}

/** Cancelada lá (cliente cancelou na conta dele, ou meses sem pagar): a linha segue ligada e ninguém cobra. */
async function assinaturaCancelada(v: Vinculo) {
  if (v.order_status === "aguardando_pagamento") {
    await sql()`
      update public.subscriptions set provider_subscription_id = ${`${MP_RECUSADO}${v.provider_subscription_id}`}
      where id = ${v.sub_id} and provider_subscription_id = ${v.provider_subscription_id}`;
    return;
  }
  const [mudou] = await sql()`
    update public.subscriptions set status = 'cancelled', cancelled_at = now()
    where id = ${v.sub_id} and status <> 'cancelled' and provider_subscription_id = ${v.provider_subscription_id} returning id`;
  if (!mudou || ["cancelado", "cancelado_reembolso", "expirado"].includes(v.order_status)) return;
  await sql()`
    insert into public.audit_log (action, entity, entity_id, metadata)
    values ('cartao_assinatura_cancelada', 'orders', ${v.order_id}, ${sql().json({ onde: "Mercado Pago" })})`;
  await avisarCartaoCancelado(v.order_id).catch((e) => console.error(`[aviso cartão] ${erro(e)}`));
}

/** Grava uma cobrança a partir do pagamento consultado na API. */
async function aplicarFatura(v: Vinculo, f: MpFatura, p: MpPagamento): Promise<"pago" | "recusado" | "outro"> {
  const situacao = situacaoPagamento(p.status);
  if (!situacao) return "outro";
  const id = cobrancaMp(f.id);
  const cents = centavos(f.transaction_amount);
  const vence = diaSp(f.debit_date ?? f.date_created) ?? formatDate(todayInSaoPaulo());

  const r = await withActor({ type: "webhook", reason: `cartão: ${p.status}` }, async (tx) => {
    // Trava a assinatura: dois avisos ao mesmo tempo não criam a mesma cobrança duas vezes
    await tx`select 1 from public.subscriptions where id = ${v.sub_id} for update`;
    type Row = { id: string; order_id: string; amount_cents: number; is_first_payment: boolean; status: string };
    let [pay] = await tx<Row[]>`
      select id, order_id, amount_cents, is_first_payment, status::text as status from public.payments where provider_payment_id = ${id}`;
    pay ??= (
      await tx<Row[]>`
        update public.payments set provider_payment_id = ${id}, due_date = ${vence}
        where order_id = ${v.order_id} and is_first_payment and provider_payment_id = ${cobrancaMpNova(v.order_id)}
        returning id, order_id, amount_cents, is_first_payment, status::text as status`
    )[0];
    pay ??= (
      await tx<Row[]>`
        insert into public.payments (order_id, subscription_id, provider, provider_payment_id, billing_type, amount_cents, due_date)
        values (${v.order_id}, ${v.sub_id}, 'mercadopago', ${id}, 'credit_card', ${cents}, ${vence})
        returning id, order_id, amount_cents, is_first_payment, status::text as status`
    )[0];

    // Nunca deveria acontecer (o id é único lá): não mexe no pedido de outra pessoa nem finge que pagou
    if (pay.order_id !== v.order_id) return { r: "outro" as const, pay, divergente: `atenção: a cobrança ${id} já está em outro pedido` };

    const jaPago = PAGO.includes(pay.status);
    if (situacao === "recusado") {
      if (jaPago) return { r: "outro" as const, pay };
      if (!pay.is_first_payment) {
        await applyPaymentStatus(tx, pay, "overdue");
        return { r: "outro" as const, pay, atraso: true };
      }
      await tx`update public.payments set provider_payment_id = ${cobrancaMpNova(v.order_id)} where id = ${pay.id}`;
      // Dois avisos da mesma recusa: só o 1º marca (o 2º não pode mexer num cartão novo já enviado)
      const [marcou] = await tx`
        update public.subscriptions set provider_subscription_id = ${`${MP_RECUSADO}${v.provider_subscription_id}`}
        where id = ${v.sub_id} and provider_subscription_id = ${v.provider_subscription_id} returning id`;
      if (marcou) {
        await tx`
          insert into public.audit_log (action, entity, entity_id, metadata)
          values ('cartao_recusado', 'orders', ${v.order_id}, ${tx.json({ detail: p.status_detail ?? p.status })})`;
      }
      return { r: "recusado" as const, pay };
    }
    if (situacao === "confirmed" && !jaPago) {
      const pagou = centavos(p.transaction_amount);
      if (pagou !== pay.amount_cents || (p.currency_id && p.currency_id !== "BRL")) {
        return { r: "outro" as const, pay, divergente: `valor divergente: Mercado Pago ${pagou / 100} × pedido ${pay.amount_cents / 100}` };
      }
    }
    if (pay.status !== situacao && !(jaPago && situacao === "pending")) {
      await applyPaymentStatus(tx, pay, situacao);
      if (situacao === "confirmed") {
        // Quanto sobrou da taxa e quando o dinheiro é liberado: aparece no pedido e em Integrações
        await tx`
          insert into public.audit_log (action, entity, entity_id, metadata)
          values ('cartao_pago', 'orders', ${v.order_id},
                  ${tx.json({ bruto: pay.amount_cents, liquido: p.transaction_details?.net_received_amount != null ? centavos(p.transaction_details.net_received_amount) : null, pago_em: diaSp(p.date_approved), libera_em: diaSp(p.money_release_date) })})`;
      }
    }
    return { r: situacao === "confirmed" || jaPago ? ("pago" as const) : ("outro" as const), pay };
  });
  if ("divergente" in r && r.divergente) throw new Ignorado(r.divergente);

  // Inadimplência (D29): mensalidade recusada entra na tela de cobrança; quando paga, sai
  if ("atraso" in r && r.atraso) {
    await sql()`
      insert into public.overdue_payments (provider_payment_id, provider_customer_id, customer_name, value_cents, due_date, invoice_url, status)
      values (${id}, ${clienteMp(v.customer_id)}, ${v.name}, ${cents}, ${vence}, ${`${env().APP_URL.replace(/\/$/, "")}/minha-area`},
              case when exists (select 1 from public.overdue_dismissals d where d.provider_customer_id = ${clienteMp(v.customer_id)}) then 'baixado' else 'em_aberto' end)
      on conflict (provider_payment_id) do update set checked_at = now(),
        status = case when public.overdue_payments.status = 'baixado' then 'baixado' else 'em_aberto' end, paid_at = null`;
  } else if (r.r === "pago") {
    await sql()`
      update public.overdue_payments set status = 'pago', paid_at = coalesce(paid_at, now()), checked_at = now()
      where provider_payment_id = ${id} and status <> 'pago'`;
  }
  return r.r;
}

/** Rotina da inadimplência: confere de novo uma mensalidade do cartão em atraso. */
export async function conferirFatura(providerPaymentId: string): Promise<void> {
  const [s] = await sql()<{ sub: string | null }[]>`
    select s.provider_subscription_id as sub from public.payments p join public.subscriptions s on s.id = p.subscription_id
    where p.provider_payment_id = ${providerPaymentId}`;
  await sql()`update public.overdue_payments set checked_at = now() where provider_payment_id = ${providerPaymentId}`;
  if (assinaturaReal(s?.sub)) await sincronizarAssinatura(s.sub);
}

// ------------------------------------------------------------------ pedido: conferir e cancelar

/** Para de cobrar o cartão. Já cancelada ou inexistente conta como feito. */
export async function cancelarCartao(providerSubscriptionId: string | null): Promise<void> {
  if (!assinaturaReal(providerSubscriptionId)) return;
  try {
    await mercadoPago.cancelarAssinatura(providerSubscriptionId);
  } catch (e) {
    if (e instanceof MpError && e.status === 404) return;
    // 400 = "já cancelada": confirma antes de acreditar
    if (e instanceof MpError && e.status === 400 && (await mercadoPago.assinatura(providerSubscriptionId)).status === "cancelled") return;
    throw e;
  }
}

export type InfoCartao = { bruto: number; liquido: number | null; pago_em: string | null; libera_em: string | null };

/** Último pagamento no cartão (do pedido, ou de todos): quanto sobrou e quando libera. */
export async function ultimoPagamentoCartao(orderId?: string): Promise<InfoCartao | null> {
  const [r] = await sql()<{ metadata: InfoCartao }[]>`
    select metadata from public.audit_log where action = 'cartao_pago' and (${orderId ?? null}::text is null or entity_id = ${orderId ?? null}::text)
    order by created_at desc limit 1`;
  return r?.metadata ?? null;
}

/**
 * Ao criar a assinatura o Mercado Pago só diz "CC_VAL_433". O motivo de verdade fica na cobrança de validação
 * que ele faz no cartão, achada pelo número do pedido. Espera pouco: a tela não pode travar por isso.
 */
async function motivoReal(orderId: string, quando: Date): Promise<string | null> {
  const distancia = (p: MpPagamento) => Math.abs(new Date(p.date_created ?? 0).getTime() - quando.getTime());
  const busca = mercadoPago
    .pagamentosDoPedido(orderId)
    .then((l) => l.filter((p) => p.status === "rejected" && p.status_detail && distancia(p) < 10 * 60_000).sort((a, b) => distancia(a) - distancia(b))[0]?.status_detail ?? null)
    .catch((e) => {
      console.error(`[cartão] motivo da recusa: ${erro(e)}`);
      return null;
    });
  return Promise.race([busca, new Promise<null>((ok) => setTimeout(() => ok(null), 4000))]);
}

/** Últimas compras que não passaram no cartão, com o motivo (Integrações). */
export async function ultimasRecusas(): Promise<{ order_id: string; code: string; quando: Date; motivo: string; detail: string }[]> {
  const rows = await sql()<{ order_id: string; code: string; quando: Date; detail: string | null; status: string | null }[]>`
    select o.id as order_id, o.code, a.created_at as quando, a.metadata->>'detail' as detail, a.metadata->>'status' as status
    from public.audit_log a join public.orders o on o.id::text = a.entity_id
    where a.action = 'cartao_recusado' and a.created_at > now() - interval '7 days'
    order by a.created_at desc limit 5`;
  return Promise.all(
    rows.map(async (r) => {
      const real = /CC_VAL/i.test(r.detail ?? "") ? await motivoReal(r.order_id, r.quando) : null;
      const detail = [r.status, r.detail, real].filter(Boolean).join(" · ");
      return { order_id: r.order_id, code: shortOrderNumber(r.code), quando: r.quando, motivo: motivoRecusa(real ?? r.detail), detail };
    }),
  );
}

const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/** Botão "Conferir pagamento" de um pedido no cartão. */
export async function conferirPedidoCartao(orderId: string): Promise<{ ok: boolean; paid: boolean; message: string }> {
  const [s] = await sql()<{ sub: string | null; email: string }[]>`
    select s.provider_subscription_id as sub, c.email::text as email from public.subscriptions s
    join public.orders o on o.id = s.order_id join public.customers c on c.id = o.customer_id where s.order_id = ${orderId}`;
  const sub = s?.sub?.startsWith(MP_CRIANDO) ? (await procurarAssinatura(orderId, s.email))?.id : s?.sub;
  if (!sub) return { ok: true, paid: false, message: "O cliente ainda não digitou o cartão." };
  if (!assinaturaReal(sub)) return { ok: true, paid: false, message: "O cartão foi recusado. O cliente pode tentar outro cartão na página do pedido." };
  try {
    const r = await sincronizarAssinatura(sub);
    if (r.recusado) return { ok: true, paid: false, message: "O cartão foi recusado. O cliente pode tentar outro cartão na página do pedido." };
  } catch (e) {
    if (e instanceof Ignorado) return { ok: false, paid: false, message: `Não confirmei: ${e.message}` };
    throw e;
  }
  const [o] = await sql()<{ pago: boolean }[]>`select payment_status in ('confirmed', 'received') as pago from public.orders where id = ${orderId}`;
  if (!o?.pago) return { ok: true, paid: false, message: "O cartão foi aceito e o Mercado Pago ainda está processando a cobrança." };
  const i = await ultimoPagamentoCartao(orderId);
  return {
    ok: true,
    paid: true,
    message: `Pagamento confirmado no Mercado Pago.${i?.liquido != null ? ` Você recebe ${formatBRL(i.liquido)}${i.libera_em ? `, liberado em ${dataBr(i.libera_em)}` : ""}.` : ""}`,
  };
}

/** Rotina (junto com a do Asaas, a cada 5 min): cartões enviados sem aviso e mensalidades que venceram. */
export async function conferirCartoes(limit = 10): Promise<{ conferidos: number }> {
  if (!mercadoPagoConfigured()) return { conferidos: 0 };
  const rows = await sql()<{ order_id: string; sub: string; email: string; esperando: boolean }[]>`
    select s.order_id, s.provider_subscription_id as sub, c.email::text as email, o.status = 'aguardando_pagamento' as esperando
    from public.subscriptions s join public.orders o on o.id = s.order_id join public.customers c on c.id = o.customer_id
    where s.provider = 'mercadopago' and s.status = 'active' and s.provider_subscription_id not like ${`${MP_RECUSADO}%`}
      and s.updated_at < now() - interval '2 minutes'
      and (o.status = 'aguardando_pagamento' or s.provider_subscription_id like ${`${MP_CRIANDO}%`}
           or s.next_due_date < (now() at time zone 'America/Sao_Paulo')::date)
      and o.status not in ('expirado', 'cancelado', 'cancelado_reembolso')
    order by (o.status = 'aguardando_pagamento') desc, random() limit ${limit}`;
  for (const r of rows) {
    try {
      if (r.sub.startsWith(MP_CRIANDO)) {
        const achada = await procurarAssinatura(r.order_id, r.email);
        if (achada && !r.esperando) await sql()`update public.subscriptions set provider_subscription_id = ${achada.id} where order_id = ${r.order_id} and provider_subscription_id = ${r.sub}`;
        if (achada) await sincronizarAssinatura(achada.id);
        else await sql()`update public.subscriptions set provider_subscription_id = null where order_id = ${r.order_id} and provider_subscription_id = ${r.sub}`;
      } else await sincronizarAssinatura(r.sub);
    } catch (e) {
      console.error(`[cartão] conferir pedido ${r.order_id}: ${erro(e)}`);
      if (e instanceof MpError && (e.status === 401 || e.status === 429)) break;
    }
  }
  return { conferidos: rows.length };
}

// ------------------------------------------------------------------ avisos (webhook)

export type AvisoMp = { id?: number | string; type?: string; action?: string; date_created?: string; data?: { id?: number | string } };

/** Grava o aviso (o mesmo nunca é processado duas vezes). null = já processado. */
export async function gravarAvisoMp(b: AvisoMp): Promise<bigint | null> {
  const tipo = String(b.type ?? "desconhecido").slice(0, 80);
  const recurso = String(b.data?.id ?? "?").slice(0, 80);
  const evento = `${tipo}:${recurso}:${b.id ?? b.date_created ?? "?"}`.slice(0, 250);
  // Só o necessário: o aviso não traz dados do cliente e assim continua
  const guardar = { type: tipo, action: b.action ?? null, data: { id: recurso } };
  const [row] = await sql()<{ id: bigint; processed_at: Date | null }[]>`
    insert into public.webhook_events (provider, event_id, event_type, payload)
    values ('mercadopago', ${evento}, ${b.action ?? tipo}, ${sql().json(guardar)})
    on conflict (provider, event_id) do update set attempts = public.webhook_events.attempts
    returning id, processed_at`;
  return row.processed_at ? null : row.id;
}

export async function processarAvisoMp(rowId: bigint): Promise<void> {
  const [ev] = await sql()<{ payload: AvisoMp }[]>`select payload from public.webhook_events where id = ${rowId}`;
  if (!ev) return;
  const fim = (nota: string | null) => sql()`
    update public.webhook_events set processed_at = now(), attempts = attempts + 1, last_error = ${nota} where id = ${rowId}`;
  try {
    const id = String(ev.payload.data?.id ?? "");
    switch (ev.payload.type) {
      case "subscription_preapproval":
        await sincronizarAssinatura(id);
        break;
      case "subscription_authorized_payment": {
        const f = await mercadoPago.fatura(id);
        await sincronizarAssinatura(f.preapproval_id, String(f.id));
        break;
      }
      case "payment": {
        // Vendas da mesma conta que não são assinatura (e a cobrança de validação do cartão) não têm fatura
        const [f] = await mercadoPago.faturas({ payment_id: id });
        if (!f) throw new Ignorado("pagamento que não é de assinatura");
        await sincronizarAssinatura(f.preapproval_id, String(f.id));
        break;
      }
      default:
        throw new Ignorado("tipo de aviso que não usamos");
    }
    await fim(null);
  } catch (e) {
    if (e instanceof Ignorado) return void (await fim(e.message.startsWith("atenção") || e.message.startsWith("valor") ? e.message : `ignorado: ${e.message}`));
    if (e instanceof MpError && e.status === 404) return void (await fim("ignorado: não existe no Mercado Pago (aviso de teste?)"));
    await sql()`update public.webhook_events set attempts = attempts + 1, last_error = ${erro(e)} where id = ${rowId}`;
    throw e;
  }
}
