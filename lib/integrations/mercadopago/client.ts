import "server-only";
import { env } from "@/lib/server/env";

/**
 * Cliente HTTP mínimo do Mercado Pago (só Assinaturas no cartão — D94).
 * O número do cartão NUNCA passa por aqui: o navegador entrega ao Mercado Pago e recebe um token de uso único.
 */

export type MpAssinatura = {
  id: string;
  status: "pending" | "authorized" | "paused" | "cancelled" | string;
  external_reference?: string | null;
  next_payment_date?: string | null;
  auto_recurring?: { transaction_amount?: number | string };
};

export type MpFatura = {
  id: number | string;
  preapproval_id: string;
  status: "scheduled" | "processed" | "recycling" | "cancelled" | string;
  debit_date?: string | null;
  date_created?: string | null;
  transaction_amount: number | string;
  payment?: { id?: number | string | null; status?: string | null } | null;
};

export type MpPagamento = {
  id: number | string;
  status: string;
  status_detail?: string | null;
  currency_id?: string | null;
  transaction_amount: number;
  date_created?: string | null;
  date_approved?: string | null;
  money_release_date?: string | null;
  transaction_details?: { net_received_amount?: number | null } | null;
};

export class MpError extends Error {
  constructor(message: string, readonly status: number, readonly detail: string) {
    super(message);
  }
}

/** As três chaves existem: sem uma delas o cartão não aparece no site. */
export function mercadoPagoConfigured(): boolean {
  const e = env();
  return Boolean(e.MERCADOPAGO_ACCESS_TOKEN && e.MERCADOPAGO_PUBLIC_KEY && e.MERCADOPAGO_WEBHOOK_SECRET);
}

async function request<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const { MERCADOPAGO_API_URL, MERCADOPAGO_ACCESS_TOKEN } = env();
  if (!MERCADOPAGO_ACCESS_TOKEN) throw new MpError("Mercado Pago não configurado", 503, "sem chave");
  const res = await fetch(`${MERCADOPAGO_API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${MERCADOPAGO_ACCESS_TOKEN}`, ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    if (res.ok) throw new MpError(`Mercado Pago ${method} → resposta inválida`, 502, "");
  }
  if (!res.ok) {
    // Só o código e a mensagem do erro: nunca o corpo enviado (tem o e-mail do cliente)
    const detail = [json.code, json.message].filter((x) => typeof x === "string").join(" · ").replace(/\S+@\S+/g, "(e-mail)");
    throw new MpError(`Mercado Pago ${method} ${path.split("?")[0]} → ${res.status}`, res.status, detail.slice(0, 200));
  }
  return json as T;
}

/** Identificação do aparelho, que o Mercado Pago usa contra fraude (melhora a aprovação). */
const aparelho = (device?: string | null): Record<string, string> =>
  device && /^[\w.:-]{8,200}$/.test(device) ? { "X-Meli-Session-Id": device, "X-Device-Session-Id": device } : {};

const enc = encodeURIComponent;

export const mercadoPago = {
  criarAssinatura(
    i: { descricao: string; pedidoId: string; email: string; token: string; valor: number; voltarPara: string; comecaEm?: string },
    device?: string | null,
  ) {
    return request<MpAssinatura>(
      "POST",
      "/preapproval",
      {
        reason: i.descricao,
        external_reference: i.pedidoId,
        payer_email: i.email,
        card_token_id: i.token,
        auto_recurring: {
          frequency: 1,
          frequency_type: "months",
          transaction_amount: i.valor,
          currency_id: "BRL",
          ...(i.comecaEm ? { start_date: i.comecaEm } : {}),
        },
        back_url: i.voltarPara,
        status: "authorized",
      },
      aparelho(device),
    );
  },
  assinatura(id: string) {
    return request<MpAssinatura>("GET", `/preapproval/${enc(id)}`);
  },
  assinaturasDoEmail(email: string) {
    return request<{ results?: MpAssinatura[] }>("GET", `/preapproval/search?${new URLSearchParams({ payer_email: email, status: "authorized", limit: "20" })}`);
  },
  /** Cancelar é definitivo: para cobrar de novo é preciso criar outra assinatura. */
  cancelarAssinatura(id: string) {
    return request<MpAssinatura>("PUT", `/preapproval/${enc(id)}`, { status: "cancelled" });
  },
  reativarAssinatura(id: string) {
    return request<MpAssinatura>("PUT", `/preapproval/${enc(id)}`, { status: "authorized" });
  },
  /** Vale para as cobranças geradas depois da mudança. */
  mudarValor(id: string, valor: number) {
    return request<MpAssinatura>("PUT", `/preapproval/${enc(id)}`, { auto_recurring: { transaction_amount: valor, currency_id: "BRL" } });
  },
  trocarCartao(id: string, token: string, device?: string | null) {
    return request<MpAssinatura>("PUT", `/preapproval/${enc(id)}`, { card_token_id: token }, aparelho(device));
  },
  fatura(id: string) {
    return request<MpFatura>("GET", `/authorized_payments/${enc(id)}`);
  },
  async faturas(filtro: { preapproval_id: string } | { payment_id: string }): Promise<MpFatura[]> {
    const r = await request<{ results?: MpFatura[] }>("GET", `/authorized_payments/search?${new URLSearchParams({ ...filtro, limit: "15" })}`);
    return r.results ?? [];
  },
  /** Pagamentos de um pedido, do mais novo ao mais velho (inclui a cobrança de validação do cartão). */
  async pagamentosDoPedido(pedidoId: string): Promise<MpPagamento[]> {
    const q = new URLSearchParams({ external_reference: pedidoId, sort: "date_created", criteria: "desc", limit: "10" });
    return (await request<{ results?: MpPagamento[] }>("GET", `/v1/payments/search?${q}`)).results ?? [];
  },
  pagamento(id: string) {
    return request<MpPagamento>("GET", `/v1/payments/${enc(id)}`);
  },
};
