/**
 * Regras puras da integração com o Mercado Pago — Assinaturas no cartão (D94). Sem rede, testáveis.
 * Documentação: https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentStatus } from "@/lib/domain/order-status";

/**
 * Situação da cobrança a partir do PAGAMENTO consultado na API. O status da fatura não serve: "processed"
 * só diz que terminou de processar, não que foi pago.
 * "recusado" = o cartão não passou nesta tentativa. null = nada a mudar.
 */
export function situacaoPagamento(status: string): PaymentStatus | "recusado" | null {
  switch (status) {
    case "approved":
      return "confirmed";
    case "pending":
    case "in_process":
    case "authorized":
      return "pending";
    case "rejected":
    case "cancelled":
      return "recusado";
    case "refunded":
      return "refunded";
    // Disputa aberta já bloqueia a ativação (conservador, igual ao Asaas)
    case "charged_back":
    case "in_mediation":
      return "chargeback";
    default:
      return null;
  }
}

/**
 * Assinatura do aviso (header `x-signature`: "ts=...,v1=..."). O texto assinado é
 * `id:<data.id da URL>;request-id:<x-request-id>;ts:<ts>;` — o que não veio fica de fora.
 */
export function avisoValido(
  input: { signature: string | null; requestId: string | null; dataId: string | null },
  secret: string,
): boolean {
  if (!input.signature || !secret) return false;
  const partes = new Map(
    input.signature.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
    }),
  );
  const ts = partes.get("ts");
  const v1 = partes.get("v1");
  if (!ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const texto = [
    input.dataId ? `id:${input.dataId.toLowerCase()};` : "",
    input.requestId ? `request-id:${input.requestId};` : "",
    `ts:${ts};`,
  ].join("");
  const esperado = createHmac("sha256", secret).update(texto).digest();
  return timingSafeEqual(esperado, Buffer.from(v1, "hex"));
}

/*
 * Situação da assinatura do cartão, guardada em `subscriptions.provider_subscription_id`:
 *   vazio               → o cliente ainda não digitou o cartão
 *   mp-criando:<uuid>   → cartão enviado, esperando a resposta do Mercado Pago (evita clique duplo)
 *   mp-recusado:<id>    → o cartão não passou; a assinatura foi cancelada lá e pode digitar outro
 *   outro valor         → id da assinatura (preapproval) no Mercado Pago
 */
export const MP_CRIANDO = "mp-criando:";
export const MP_RECUSADO = "mp-recusado:";

export const assinaturaReal = (id: string | null | undefined): id is string =>
  Boolean(id) && !id!.startsWith(MP_CRIANDO) && !id!.startsWith(MP_RECUSADO);

export type EstadoCartao = "digitar" | "recusado" | "confirmando";
export function estadoCartao(providerSubscriptionId: string | null): EstadoCartao {
  if (!providerSubscriptionId) return "digitar";
  return providerSubscriptionId.startsWith(MP_RECUSADO) ? "recusado" : "confirmando";
}

/**
 * O que fazer com uma recusa, em português, para a equipe (nunca para o cliente). Recebe o código do erro da
 * API ("CC_VAL_433 ...") ou o `status_detail` do pagamento ("cc_rejected_...").
 */
export function motivoRecusa(detalhe: string | null | undefined): string {
  const d = (detalhe ?? "").toLowerCase();
  if (/card.?token/.test(d)) return "O Mercado Pago não reconheceu o cartão digitado: confira se a Public Key e o Access Token são da mesma aplicação";
  if (/unauthorized|invalid.{0,12}(access.?token|credential)/.test(d)) return "Access Token inválido: copie de novo a chave de produção";
  if (d.includes("high_risk")) return "Barrado pela proteção contra fraude do Mercado Pago (não foi falta de limite)";
  if (d.includes("insufficient_amount")) return "Cartão sem limite";
  if (d.includes("call_for_authorize")) return "O banco pede que o cliente autorize a compra";
  if (d.includes("bad_filled")) return "Dado do cartão digitado errado";
  if (d.includes("card_disabled")) return "Cartão bloqueado ou não habilitado para compras";
  if (d.includes("duplicated")) return "Pagamento repetido em pouco tempo";
  if (d.includes("max_attempts")) return "Tentativas demais com este cartão";
  if (d.includes("cc_val")) return "O cartão não passou na validação (banco recusou, dado errado ou não aceita cobrança mensal)";
  if (d.includes("cc_rejected")) return "O banco recusou sem dizer o motivo";
  return "Motivo não identificado";
}

/** Ids das cobranças do cartão no nosso banco: não se confundem com as do Asaas ("pay_..."). */
export const cobrancaMp = (faturaId: number | string) => `mp:${faturaId}`;
/** 1ª mensalidade antes de o Mercado Pago gerar a fatura. */
export const cobrancaMpNova = (orderId: string) => `mp:novo:${orderId}`;
export const ehCobrancaMp = (id: string | null | undefined): boolean => Boolean(id?.startsWith("mp:"));
export const clienteMp = (customerId: string) => `mp:${customerId}`;

/** "2027-01-29T11:12:25.892-04:00" → "2027-01-29" no horário de São Paulo; null se não for data. */
export function diaSp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
}

/** O Mercado Pago aceita até 60 letras na descrição da assinatura. */
export const descricaoAssinatura = (plano: string, tv: boolean, pedido: string) => {
  const fim = `${tv ? " + Watch TV" : ""} - pedido ${pedido.replace(/^#/, "")}`;
  return `${`Gigachip ${plano}`.slice(0, 60 - fim.length)}${fim}`;
};
