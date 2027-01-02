import "server-only";
import { createHash, createHmac } from "node:crypto";
import { connection } from "next/server";
import { todayInSaoPaulo } from "@/lib/domain/billing";
import { refTeste, TESTE_CREDITO_DIAS, TESTE_PIX_HORAS, TESTE_VALOR_MIN, type Intencao } from "@/lib/domain/teste-oferta";
import { asaas, AsaasError, type AsaasPayment } from "@/lib/integrations/asaas/client";
import { amountMatches, centsToReais, mapAsaasPaymentStatus } from "@/lib/integrations/asaas/mapping";
import { TRIAL_MAX_PER_IP_DAY, TRIAL_HOURS, trialEndsAt, type TrialDeviceIds, type TrialInput, type TrialStatus } from "@/lib/domain/teste-gratis";
import { cpfHash, decryptField, encryptBytes, encryptField } from "./crypto";
import { sql } from "./db";
import { emailConfigured, renderAvisoInterno, sendEmailNow } from "./email";
import { getAlertEmail } from "./avisos";
import { env } from "./env";
import type { Staff } from "./staff-auth";

/** Teste da linha (D78; com taxa no Pix desde a D96). Pedido pelo site; a equipe libera a linha à mão na Vivo. */

const hmac = (tipo: string, v: string) => createHmac("sha256", env().CPF_HASH_KEY).update(`teste:${tipo}:${v}`).digest("hex");
const ipHash = (ip: string | null) => (ip ? createHmac("sha256", env().CPF_HASH_KEY).update(`teste:${ip}`).digest("hex") : null);

export type CreateTrialResult =
  /** `pagar`: falta o Pix da taxa; a página do pedido é /teste/pedido/<id>. */
  | { ok: true; id: string; numero: number; repetido: boolean; pagar: boolean }
  | { ok: false; message: string; jaTestou?: boolean };

const hashCpf = (cpf: string) => cpfHash(cpf, env().CPF_HASH_KEY);

/**
 * Um teste por pessoa (D79): já pediu antes com este WhatsApp, e-mail ou CPF? (Em qualquer época.)
 * Quem não pagou a taxa não conta. Pedido ainda aberto conta como "já estamos com seu pedido".
 */
export async function trialHistory(phone: string, email: string, cpf: string): Promise<{ aberto: { id: string; numero: number } | null; usado: boolean }> {
  const rows = await sql()<{ id: string; numero: string; status: TrialStatus }[]>`
    select id, numero, status from public.free_trials
    where (phone_e164 = ${phone} or email = ${email} or cpf_hash = ${hashCpf(cpf)})
      and not allow_retry and status not in ('aguardando_pix', 'expirado')
    order by created_at desc`;
  const aberto = rows.find((r) => r.status === "novo" || r.status === "em_teste");
  return { aberto: aberto ? { id: aberto.id, numero: Number(aberto.numero) } : null, usado: rows.length > 0 };
}

/** A equipe pediu outra foto a esta pessoa? Ela refaz mesmo com o teste desligado no site (D95), sem pagar de novo (D96). */
export async function podeRefazer(phone: string, email: string, cpf: string): Promise<{ id: string } | null> {
  // Quem pagou só passa com o mesmo CPF; pedidos de antes da taxa não têm CPF guardado
  const [r] = await sql()<{ id: string }[]>`
    select id from public.free_trials
    where allow_retry and (cpf_hash = ${hashCpf(cpf)} or (cpf_hash is null and (phone_e164 = ${phone} or email = ${email})))
    order by created_at desc limit 1`;
  return r ?? null;
}

const FALHOU_COBRANCA = "Não conseguimos gerar o Pix agora. Tente de novo em alguns minutos.";

export async function createTrial(
  input: TrialInput,
  image: { bytes: Buffer; mime: string } | null,
  ip: string | null,
  ids: TrialDeviceIds,
  /** Taxa do teste; 0 = grátis. */
  valorCents: number,
): Promise<CreateTrialResult> {
  const hash = ipHash(ip);
  const cpfH = hashCpf(input.cpf);
  // Pedidos anteriores sem pagar: se pagou e o aviso não chegou, vale; senão, a cobrança velha é apagada
  const pendentes = await sql()<Pendente[]>`
    select id, provider_payment_id from public.free_trials
    where status = 'aguardando_pix' and (phone_e164 = ${input.phone} or email = ${input.email} or cpf_hash = ${cpfH})`;
  for (const p of pendentes) {
    try {
      await encerrarSemPix(p);
    } catch (e) {
      console.error(`[teste] pedido anterior: ${motivo(e)}`);
      return { ok: false, message: FALHOU_COBRANCA };
    }
  }
  const hist = await trialHistory(input.phone, input.email, input.cpf);
  // Já tem um pedido aberto: não duplica (a equipe já vai chamar)
  if (hist.aberto) return { ok: true, ...hist.aberto, repetido: true, pagar: false };
  if (hist.usado) return { ok: false, jaTestou: true, message: "já testou" };
  // Mesmo aparelho (EID/IMEI), mesmo chip (ICCID) ou mesma imagem, mesmo com outro WhatsApp/e-mail
  const eidHash = ids.eid ? hmac("eid", ids.eid) : null;
  const iccidHash = ids.iccid ? hmac("iccid", ids.iccid) : null;
  const imeiHashes = ids.imeis.map((i) => hmac("imei", i));
  const imageSha = image ? createHash("sha256").update(image.bytes).digest("hex") : null;
  const [mesmo] = await sql()<{ n: number }[]>`
    select count(*)::int as n from public.free_trials t
    where not t.allow_retry and t.status not in ('aguardando_pix', 'expirado')
      and ((${eidHash}::text is not null and t.eid_hash = ${eidHash})
       or (${iccidHash}::text is not null and t.iccid_hash = ${iccidHash})
       or (cardinality(${imeiHashes}::text[]) > 0 and t.imei_hashes && ${imeiHashes}::text[])
       or (${imageSha}::text is not null and exists (select 1 from public.free_trial_images i where i.trial_id = t.id and i.sha256 = ${imageSha})))`;
  if (mesmo && mesmo.n > 0) return { ok: false, jaTestou: true, message: "já testou" };
  if (hash) {
    const [{ n }] = await sql()<{ n: number }[]>`
      select count(*)::int as n from public.free_trials where ip_hash = ${hash} and created_at > now() - interval '1 day'`;
    if (n >= TRIAL_MAX_PER_IP_DAY) return { ok: false, message: "Muitos pedidos de teste a partir desta conexão. Fale com a gente pelo WhatsApp." };
  }
  const refazer = await podeRefazer(input.phone, input.email, input.cpf);
  const pagar = valorCents > 0 && !refazer;
  // Números cifrados, para a equipe copiar no painel (D92)
  const cifra = (v: string | null) => (v ? encryptField(v, env().FIELD_ENCRYPTION_KEY) : null);
  const novo = await sql().begin(async (tx) => {
    const [t] = await tx<{ id: string; numero: string }[]>`
      insert into public.free_trials (full_name, phone_e164, email, sim_type, plan_slug, ip_hash, eid_hash, imei_hashes, iccid_hash,
                                      eid_encrypted, imeis_encrypted, iccid_encrypted, cpf_hash, intencao, status, fee_cents, fee_status)
      values (${input.fullName}, ${input.phone}, ${input.email}, ${input.simType}, ${input.planSlug ?? null}, ${hash},
              ${eidHash}, ${imeiHashes}::text[], ${iccidHash},
              ${cifra(ids.eid)}, ${cifra(ids.imeis.join(",") || null)}, ${cifra(ids.iccid)}, ${cpfH}, ${input.intencao},
              ${pagar ? "aguardando_pix" : "novo"}, ${pagar ? valorCents : null}, ${pagar ? "pendente" : null})
      returning id, numero`;
    if (image) {
      await tx`
        insert into public.free_trial_images (trial_id, mime_type, size_bytes, sha256, content_encrypted)
        values (${t.id}, ${image.mime}, ${image.bytes.length}, ${imageSha},
                ${encryptBytes(image.bytes, env().FIELD_ENCRYPTION_KEY)})`;
    }
    if (refazer) {
      // Foto errada: a taxa já paga passa para o pedido novo, e a liberação só vale uma vez
      const [v] = await tx<{ fee_cents: number | null; fee_status: string | null; pay: string | null; url: string | null; paid_at: Date | null }[]>`
        select fee_cents, fee_status, provider_payment_id as pay, invoice_url as url, paid_at from public.free_trials where id = ${refazer.id} for update`;
      await tx`
        update public.free_trials set provider_payment_id = null, fee_status = null, fee_cents = null, paid_at = null where id = ${refazer.id}`;
      await tx`
        update public.free_trials set provider_payment_id = ${v.pay}, fee_status = ${v.fee_status}, fee_cents = ${v.fee_cents},
               invoice_url = ${v.url}, paid_at = ${v.paid_at} where id = ${t.id}`;
    }
    return { id: t.id, numero: Number(t.numero) };
  });
  if (pagar) {
    let cobranca: string | null = null;
    try {
      const cliente = await asaas.createCustomer({
        name: input.fullName, cpfCnpj: input.cpf, email: input.email, mobilePhone: input.phone.replace(/^\+55/, ""),
        externalReference: refTeste(novo.id), notificationDisabled: true,
      });
      const p = await asaas.createPayment({
        customer: cliente.id, billingType: "PIX", value: centsToReais(valorCents),
        dueDate: amanha(), // é apagada em 24 h, antes de vencer
        description: `Gigachip — teste de ${TRIAL_HOURS} horas nº ${novo.numero} (vira desconto na 1ª mensalidade)`,
        externalReference: refTeste(novo.id),
      });
      cobranca = p.id;
      await sql()`update public.free_trials set provider_payment_id = ${p.id}, invoice_url = ${p.invoiceUrl} where id = ${novo.id}`;
    } catch (e) {
      if (cobranca) await asaas.deletePayment(cobranca).catch(() => undefined);
      await sql()`delete from public.free_trials where id = ${novo.id} and status = 'aguardando_pix'`;
      console.error(`[teste] não gerou a cobrança: ${motivo(e)}`);
      return { ok: false, message: FALHOU_COBRANCA };
    }
  }
  return { ok: true, ...novo, repetido: false, pagar };
}

// ------------------------------------------------------------------ taxa no Pix (D96)

type Pendente = { id: string; provider_payment_id: string | null };
const motivo = (e: unknown) => (e instanceof AsaasError ? `${e.message} ${JSON.stringify(e.errors)}` : e instanceof Error ? e.message : String(e));
const amanha = () => {
  const { year, month, day } = todayInSaoPaulo();
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
};

/**
 * Aplica no teste o que a API do Asaas diz da cobrança (nunca o corpo do aviso). Pago → o pedido aparece
 * para a equipe; estornado → a devolução fica registrada. Devolve um texto se algo precisa de atenção.
 */
export async function aplicarPagamentoTeste(p: AsaasPayment): Promise<string | null> {
  const st = p.deleted ? null : mapAsaasPaymentStatus(p.status);
  if (st === "refunded") {
    await sql()`update public.free_trials set fee_status = 'devolvido' where provider_payment_id = ${p.id} and fee_status in ('pago', 'devolver')`;
    return null;
  }
  if (st !== "confirmed" && st !== "received") return null;
  const [t] = await sql()<{ id: string; numero: string; fee_cents: number; fee_status: string }[]>`
    select id, numero, fee_cents, fee_status from public.free_trials where provider_payment_id = ${p.id}`;
  if (!t) return "atenção: taxa de teste paga, mas o pedido de teste não existe mais";
  if (t.fee_status !== "pendente") return null;
  if (!amountMatches(p, t.fee_cents)) return `valor divergente: Asaas ${p.value} × teste ${t.fee_cents / 100}`;
  const feito = await sql()`
    update public.free_trials set status = 'novo', fee_status = 'pago', paid_at = now()
    where id = ${t.id} and fee_status = 'pendente'`;
  if (!feito.count) return null; // outro aviso chegou junto
  await sql()`
    insert into public.audit_log (action, entity, entity_id, metadata)
    values ('teste_pago', 'free_trials', ${t.id}, ${sql().json({ centavos: t.fee_cents, cobranca: p.id })})`;
  await avisarTesteGratis(Number(t.numero)).catch((e) => console.error(`[teste] aviso: ${motivo(e)}`));
  return null;
}

/** Confere no Asaas: se pagou, libera; se não, apaga a cobrança e os números do aparelho. */
async function encerrarSemPix(p: Pendente): Promise<void> {
  if (p.provider_payment_id) {
    const api = await asaas.getPayment(p.provider_payment_id).catch((e) => {
      if (e instanceof AsaasError && e.status === 404) return null;
      throw e;
    });
    const st = api && !api.deleted ? mapAsaasPaymentStatus(api.status) : null;
    if (api && (st === "confirmed" || st === "received")) {
      const aviso = await aplicarPagamentoTeste(api);
      if (aviso) console.error(`[teste] ${aviso}`);
      return;
    }
    if (st) await asaas.deletePayment(p.provider_payment_id);
  }
  await sql().begin(async (tx) => {
    const r = await tx`
      update public.free_trials set status = 'expirado', closed_at = now(), eid_encrypted = null, imeis_encrypted = null, iccid_encrypted = null
      where id = ${p.id} and status = 'aguardando_pix'`;
    if (r.count) await tx`delete from public.free_trial_images where trial_id = ${p.id}`;
  });
}

/** Rotina: confere as taxas em aberto (o aviso pode não chegar) e encerra as que passaram de 24 h. */
export async function conferirTestes(limit = 20): Promise<{ conferidos: number }> {
  const rows = await sql()<(Pendente & { velho: boolean })[]>`
    select id, provider_payment_id, created_at < now() - make_interval(hours => ${TESTE_PIX_HORAS}) as velho
    from public.free_trials where status = 'aguardando_pix' and created_at < now() - interval '2 minutes'
    order by velho desc, random() limit ${limit}`;
  for (const r of rows) {
    try {
      if (r.velho) await encerrarSemPix(r);
      else if (r.provider_payment_id) {
        const aviso = await aplicarPagamentoTeste(await asaas.getPayment(r.provider_payment_id));
        if (aviso) console.error(`[teste] ${aviso}`);
      }
    } catch (e) {
      console.error(`[teste] conferir ${r.id}: ${motivo(e)}`);
      if (e instanceof AsaasError && (e.status === 401 || e.status === 429)) break;
    }
  }
  return { conferidos: rows.length };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TestePedido = { numero: number; status: TrialStatus; feeCents: number | null; feeStatus: string | null; paymentId: string | null; invoiceUrl: string | null; sim: "esim" | "physical" };

/** Página do pedido de teste (pública, pelo endereço): sem nenhum dado pessoal. */
export async function getTestePedido(id: string): Promise<TestePedido | null> {
  await connection();
  if (!UUID.test(id)) return null;
  const [t] = await sql()<{ numero: string; status: TrialStatus; fee_cents: number | null; fee_status: string | null; pay: string | null; url: string | null; sim: "esim" | "physical" }[]>`
    select numero, status, fee_cents, fee_status, provider_payment_id as pay, invoice_url as url, sim_type as sim from public.free_trials where id = ${id}`;
  return t ? { numero: Number(t.numero), status: t.status, feeCents: t.fee_cents, feeStatus: t.fee_status, paymentId: t.pay, invoiceUrl: t.url, sim: t.sim } : null;
}

/**
 * Números do aparelho ou do chip para a mensagem do WhatsApp da própria pessoa (D96). Só enquanto o teste
 * espera a liberação: depois disso a página não mostra mais os números.
 */
export async function numerosParaChamar(id: string): Promise<TrialDeviceIds | null> {
  if (!UUID.test(id)) return null;
  const [t] = await sql()<NumerosCifrados[]>`
    select eid_encrypted as eid, imeis_encrypted as imeis, iccid_encrypted as iccid
    from public.free_trials where id = ${id} and status = 'novo'`;
  return t ? abreNumeros(t) : null;
}

/** Tocou no botão do WhatsApp depois de pagar: o painel mostra quem já chamou. */
export async function marcarChamou(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  await sql()`update public.free_trials set called_at = now() where id = ${id} and called_at is null and status in ('novo', 'em_teste')`;
}

/**
 * A taxa do teste vira desconto na 1ª mensalidade (só no Pix; no cartão o valor da assinatura é fixo).
 * Vale para o mesmo CPF, uma vez, até 7 dias depois do teste. Se o pedido que usou o desconto expirou ou foi
 * cancelado sem pagar, ele passa para o pedido novo.
 */
export async function aplicarCreditoTeste(orderId: string): Promise<void> {
  const [t] = await sql()<{ id: string; fee_cents: number; antigo: string | null }[]>`
    select t.id, t.fee_cents, t.credit_order_id as antigo
    from public.orders o
    join public.customers c on c.id = o.customer_id
    join public.free_trials t on t.cpf_hash = c.cpf_hash
    left join public.orders u on u.id = t.credit_order_id
    where o.id = ${orderId} and o.status = 'aguardando_pagamento' and t.fee_status = 'pago'
      and coalesce(t.ends_at, t.closed_at, now()) > now() - make_interval(days => ${TESTE_CREDITO_DIAS})
      and (t.credit_order_id is null or (u.status in ('expirado', 'cancelado') and u.payment_status not in ('confirmed', 'received')))
    limit 1`;
  if (!t) return;
  const [p] = await sql()<{ id: string; pay: string; cents: number }[]>`
    select id, provider_payment_id as pay, amount_cents as cents from public.payments
    where order_id = ${orderId} and is_first_payment and provider = 'asaas' and status = 'pending'`;
  if (!p || p.cents - t.fee_cents < TESTE_VALOR_MIN) return;
  // Reserva antes de mexer no Asaas: dois pedidos ao mesmo tempo não usam o mesmo desconto
  const reservou = await sql()`
    update public.free_trials set credit_order_id = ${orderId}, credit_applied_at = null
    where id = ${t.id} and credit_order_id is not distinct from ${t.antigo}`;
  if (!reservou.count) return;
  const novo = p.cents - t.fee_cents;
  try {
    const api = await asaas.getPayment(p.pay);
    await asaas.updatePaymentValue(p.pay, { value: centsToReais(novo), dueDate: api.dueDate, billingType: api.billingType });
  } catch (e) {
    await sql()`update public.free_trials set credit_order_id = ${t.antigo} where id = ${t.id} and credit_order_id = ${orderId}`;
    throw e;
  }
  await sql().begin(async (tx) => {
    await tx`update public.payments set amount_cents = ${novo} where id = ${p.id}`;
    await tx`update public.free_trials set credit_applied_at = now() where id = ${t.id}`;
    await tx`
      insert into public.audit_log (action, entity, entity_id, metadata)
      values ('desconto_teste', 'orders', ${orderId}, ${tx.json({ de: p.cents, para: novo })})`;
  });
}

/** Aviso por e-mail para o dono: chegou pedido de teste (sem telefone, e-mail ou imagem no e-mail). */
export async function avisarTesteGratis(numero: number): Promise<void> {
  if (!emailConfigured()) return;
  const to = await getAlertEmail();
  if (!to) return;
  const [t] = await sql()<{ nome: string; sim: string; pago: boolean; img: boolean }[]>`
    select t.full_name as nome, t.fee_status is not distinct from 'pago' as pago, t.sim_type as sim, exists (select 1 from public.free_trial_images i where i.trial_id = t.id) as img
    from public.free_trials t where t.numero = ${numero}`;
  if (!t) return;
  const tipo = t.sim === "esim" ? "eSIM" : "chip físico";
  await sendEmailNow(
    to,
    renderAvisoInterno({
      title: `Novo pedido de teste${t.pago ? " pago" : ""} (${tipo})`,
      lines: [
        `${t.nome} ${t.pago ? "pagou a taxa e pediu" : "pediu"} o teste de ${TRIAL_HOURS} horas com ${tipo}.`,
        t.img
          ? `Já mandou ${t.sim === "esim" ? "o print do *#06#" : "a foto do chip"}. Chame no WhatsApp e libere a linha (prometemos até 2 horas).`
          : `Ainda não mandou ${t.sim === "esim" ? "o print do *#06#" : "a foto do chip"}: chame no WhatsApp para pedir.`,
      ],
      link: `${env().APP_URL.replace(/\/$/, "")}/painel/teste-gratis`,
      linkLabel: "Abrir no painel",
    }),
  );
}

export type TrialRow = {
  id: string; numero: number; nome: string; phone: string; email: string; sim: "esim" | "physical"; plano: string | null;
  status: TrialStatus; msisdn: string | null; startedAt: Date | null; endsAt: Date | null; closedAt: Date | null;
  note: string | null; createdAt: Date; temImagem: boolean; antes: number; quem: string | null; identificado: boolean;
  /** Números guardados para copiar (D92). */ temNumeros: boolean;
  /** Encerrado porque a foto veio errada: a pessoa pode pedir de novo. */ refazer: boolean;
  intencao: Intencao | null; feeCents: number | null; feeStatus: "pendente" | "pago" | "devolver" | "devolvido" | null;
  /** Tocou no botão do WhatsApp depois de pagar. */ chamou: boolean;
  /** Usou o desconto do teste e pagou a 1ª mensalidade pelo site. */ contratou: boolean;
  cobranca: string | null;
};

export type TrialAba = "novos" | "testando" | "finalizados";

export async function listTrials(aba: TrialAba): Promise<TrialRow[]> {
  const status = aba === "novos" ? ["novo"] : aba === "testando" ? ["em_teste"] : ["convertido", "encerrado"];
  const ordem = aba === "testando" ? "t.ends_at asc" : aba === "novos" ? "coalesce(t.paid_at, t.created_at) asc" : "(t.fee_status is not distinct from 'devolver') desc, t.closed_at desc nulls last";
  const db = sql();
  const rows = await db<{
    id: string; numero: string; full_name: string; phone_e164: string; email: string; sim_type: "esim" | "physical"; plan_slug: string | null;
    status: TrialStatus; test_msisdn: string | null; started_at: Date | null; ends_at: Date | null; closed_at: Date | null; note: string | null;
    created_at: Date; tem_imagem: boolean; antes: number; quem: string | null; identificado: boolean; tem_numeros: boolean; allow_retry: boolean;
    intencao: Intencao | null; fee_cents: number | null; fee_status: TrialRow["feeStatus"]; called_at: Date | null; contratou: boolean; provider_payment_id: string | null;
  }[]>`
    select t.id, t.numero, t.full_name, t.phone_e164, t.email, t.sim_type, t.plan_slug, t.status, t.test_msisdn, t.started_at, t.ends_at,
           t.closed_at, t.note, coalesce(t.paid_at, t.created_at) as created_at, t.intencao, t.fee_cents, t.fee_status, t.called_at, t.provider_payment_id,
           exists (select 1 from public.orders o where o.id = t.credit_order_id and o.payment_status in ('confirmed', 'received')) as contratou,
           exists (select 1 from public.free_trial_images i where i.trial_id = t.id) as tem_imagem,
           (select count(*)::int from public.free_trials x where (x.phone_e164 = t.phone_e164 or x.email = t.email) and x.created_at < t.created_at and not x.allow_retry and x.status not in ('aguardando_pix', 'expirado')) as antes,
           s.name as quem,
           (t.eid_hash is not null or t.iccid_hash is not null or cardinality(t.imei_hashes) > 0) as identificado,
           (t.eid_encrypted is not null or t.imeis_encrypted is not null or t.iccid_encrypted is not null) as tem_numeros, t.allow_retry
    from public.free_trials t left join public.staff s on s.id = t.handled_by
    where t.status = any(${status})
    order by ${db.unsafe(ordem)}
    limit 200`;
  return rows.map((r) => ({
    id: r.id, numero: Number(r.numero), nome: r.full_name, phone: r.phone_e164, email: r.email, sim: r.sim_type, plano: r.plan_slug,
    status: r.status, msisdn: r.test_msisdn, startedAt: r.started_at, endsAt: r.ends_at, closedAt: r.closed_at, note: r.note,
    createdAt: r.created_at, temImagem: r.tem_imagem, antes: r.antes, quem: r.quem, identificado: r.identificado,
    temNumeros: r.tem_numeros, refazer: r.allow_retry, intencao: r.intencao, feeCents: r.fee_cents, feeStatus: r.fee_status,
    chamou: r.called_at !== null, contratou: r.contratou, cobranca: r.provider_payment_id,
  }));
}

export async function trialCounts(): Promise<{ novos: number; testando: number; acabaram: number; convertidos30: number; encerrados30: number; semPix30: number; devolver: number }> {
  const [c] = await sql()<{ novos: number; testando: number; acabaram: number; convertidos30: number; encerrados30: number; semPix30: number; devolver: number }[]>`
    select
      count(*) filter (where status = 'novo')::int as novos,
      count(*) filter (where status = 'em_teste')::int as testando,
      count(*) filter (where status = 'em_teste' and ends_at < now())::int as acabaram,
      count(*) filter (where status = 'convertido' and closed_at > now() - interval '30 days')::int as convertidos30,
      count(*) filter (where status = 'encerrado' and not allow_retry and closed_at > now() - interval '30 days')::int as encerrados30,
      count(*) filter (where status = 'expirado' and created_at > now() - interval '30 days')::int as "semPix30",
      count(*) filter (where fee_status = 'devolver')::int as devolver
    from public.free_trials`;
  return c;
}

/** Imagem do pedido de teste (decifrada na hora) — fica na auditoria. */
export async function readTrialImage(staffId: string, id: string, ip: string | null) {
  const [row] = await sql()<{ mime_type: string; content: Uint8Array }[]>`
    select mime_type, content_encrypted as content from public.free_trial_images where trial_id = ${id}`;
  if (!row) return null;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata, ip)
    values (${staffId}, 'ver_imagem_teste_gratis', 'free_trials', ${id}, '{}'::jsonb, ${ip})`;
  return row;
}

type NumerosCifrados = { eid: Uint8Array | null; imeis: Uint8Array | null; iccid: Uint8Array | null };

function abreNumeros(r: NumerosCifrados): TrialDeviceIds {
  const abre = (v: Uint8Array | null) => (v ? decryptField(v, env().FIELD_ENCRYPTION_KEY) : null);
  return { eid: abre(r.eid), imeis: abre(r.imeis)?.split(",") ?? [], iccid: abre(r.iccid) };
}

/** Números do aparelho/chip para copiar (decifrados na hora) — fica na auditoria, sem os números. */
export async function readTrialNumbers(staffId: string, id: string): Promise<TrialDeviceIds | null> {
  const [r] = await sql()<NumerosCifrados[]>`
    select eid_encrypted as eid, imeis_encrypted as imeis, iccid_encrypted as iccid from public.free_trials where id = ${id}`;
  if (!r || (!r.eid && !r.imeis && !r.iccid)) return null;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id)
    values (${staffId}, 'ver_numeros_teste_gratis', 'free_trials', ${id})`;
  return abreNumeros(r);
}

type Acao = { ok: boolean; message: string };

/** Confere a situação atual antes de mudar (evita duas pessoas mexendo ao mesmo tempo). */
async function situacao(id: string): Promise<TrialStatus | null> {
  const [t] = await sql()<{ status: TrialStatus }[]>`select status from public.free_trials where id = ${id}`;
  return t?.status ?? null;
}

async function auditar(staff: Staff, id: string, acao: string, de: TrialStatus) {
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, ${acao}, 'free_trials', ${id}, ${sql().json({ de })})`;
}

const MUDOU = { ok: false, message: "Este pedido de teste já mudou. Atualize a página." };

/** "Liberei a linha": começa a contar o tempo do teste. */
export async function startTrial(staff: Staff, id: string, msisdn: string | null): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const agora = new Date();
  const feito = await sql()`
    update public.free_trials
    set status = 'em_teste', started_at = ${agora}, ends_at = ${trialEndsAt(agora)}, test_msisdn = ${msisdn}, handled_by = ${staff.id}
    where id = ${id} and status = 'novo'`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_liberado", de);
  return { ok: true, message: `Teste liberado! As ${TRIAL_HOURS} horas começaram agora.` };
}

export async function convertTrial(staff: Staff, id: string): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials set status = 'convertido', closed_at = now(), handled_by = ${staff.id}
    where id = ${id} and status in ('novo', 'em_teste')`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_convertido", de);
  return { ok: true, message: "Marcado como cliente. 🎉" };
}

export async function closeTrial(staff: Staff, id: string, note: string | null): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials set status = 'encerrado', closed_at = now(), note = ${note}, handled_by = ${staff.id},
        eid_encrypted = null, imeis_encrypted = null, iccid_encrypted = null
    where id = ${id} and status in ('novo', 'em_teste')`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_encerrado", de);
  return { ok: true, message: "Teste encerrado. Lembre de cancelar a linha de teste na Vivo." };
}

/** A foto veio errada (D92): encerra este pedido e deixa a pessoa pedir de novo pelo site. */
export async function retryTrial(staff: Staff, id: string): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials
    set status = 'encerrado', closed_at = now(), note = 'Foto errada: pedimos outra', allow_retry = true, handled_by = ${staff.id},
        eid_encrypted = null, imeis_encrypted = null, iccid_encrypted = null
    where id = ${id} and status = 'novo'`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_refazer", de);
  return { ok: true, message: "Pronto: a pessoa já pode refazer o pedido no site." };
}

/** Não deu para liberar (D96): encerra e deixa a devolução da taxa pendente. O sistema nunca devolve dinheiro sozinho. */
export async function refundTrial(staff: Staff, id: string): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials
    set status = 'encerrado', closed_at = now(), note = 'Não deu para liberar: devolver a taxa', fee_status = 'devolver', handled_by = ${staff.id},
        eid_encrypted = null, imeis_encrypted = null, iccid_encrypted = null
    where id = ${id} and status in ('novo', 'em_teste') and fee_status = 'pago' and credit_order_id is null`;
  if (!feito.count) return { ok: false, message: "Este pedido já mudou ou a taxa já virou desconto. Atualize a página." };
  await auditar(staff, id, "teste_devolver_taxa", de);
  return { ok: true, message: "Encerrado. Agora faça o estorno no Asaas: o passo a passo está em Finalizados." };
}
