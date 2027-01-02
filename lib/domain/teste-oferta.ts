import { formatBRL } from "./money";

/**
 * Oferta do teste no site (D95 e D96): ligado ou não e quanto custa. A taxa existe para afastar quem só quer
 * usar de graça; ela vira desconto na 1ª mensalidade. Com valor 0, o teste volta a ser grátis.
 */
export type OfertaTeste = { ligado: boolean; valorCents: number };

export const TESTE_VALOR_PADRAO = 990;
/** O Asaas não cria cobrança menor que R$ 5. */
export const TESTE_VALOR_MIN = 500;
export const TESTE_VALOR_MAX = 5000;
/** Dias, depois do fim do teste, para contratar com o desconto. */
export const TESTE_CREDITO_DIAS = 7;
/** Horas para pagar o Pix antes de o pedido de teste ser apagado. */
export const TESTE_PIX_HORAS = 24;

export const valorTesteValido = (c: number) => c === 0 || (Number.isInteger(c) && c >= TESTE_VALOR_MIN && c <= TESTE_VALOR_MAX);

export function parseOfertaTeste(v: unknown): OfertaTeste {
  if (typeof v === "boolean") return { ligado: v, valorCents: TESTE_VALOR_PADRAO }; // formato da D95
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const c = o.valorCents;
  return { ligado: o.ligado === true, valorCents: typeof c === "number" && valorTesteValido(c) ? c : TESTE_VALOR_PADRAO };
}

/** Palavras do site: nunca dizer "grátis" quando há taxa. */
export function textosTeste(valorCents: number) {
  const gratis = valorCents === 0;
  const preco = formatBRL(valorCents);
  return { gratis, preco, botao: gratis ? "Quero testar grátis" : `Quero testar por ${preco}` };
}

export type Intencao = "agora" | "mes" | "pesquisando";
export const INTENCAO_LABEL: Record<Intencao, string> = {
  agora: "Quer contratar agora",
  mes: "Quer contratar neste mês",
  pesquisando: "Só pesquisando",
};

/** Referência da cobrança do teste no Asaas: separa do que é pedido de linha (inadimplência e auditoria). */
export const refTeste = (id: string) => `teste:${id}`;
export const ehRefTeste = (ref: string | null | undefined) => Boolean(ref?.startsWith("teste:"));
