/**
 * Preço no cartão (D94): o cliente que escolhe cartão paga um valor maior, que cobre a taxa. O valor é
 * mostrado ao lado do preço no Pix ANTES da compra (Lei 13.455/2017), nunca como acréscimo surpresa.
 */

/** Acréscimo padrão, em %. O dono muda em Configurações. */
export const CARTAO_ACRESCIMO_PADRAO = 5;
export const CARTAO_ACRESCIMO_MAX = 15;

export type ConfigCartao = {
  /** O cartão aparece para os clientes no site. */
  ligado: boolean;
  /** Quanto o cartão custa a mais que o Pix, em %. */
  acrescimo: number;
};

export function parseConfigCartao(v: unknown): ConfigCartao {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const a = o.acrescimo;
  const valido = typeof a === "number" && Number.isFinite(a) && a >= 0 && a <= CARTAO_ACRESCIMO_MAX;
  return { ligado: o.ligado === true, acrescimo: valido ? a : CARTAO_ACRESCIMO_PADRAO };
}

/** "4,99" ou "5" → número; null se não for um percentual entre 0 e o máximo. */
export function parseAcrescimo(texto: string): number | null {
  const t = texto.trim().replace("%", "").trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n <= CARTAO_ACRESCIMO_MAX ? n : null;
}

/** Preço no cartão: Pix + acréscimo, arredondado para cima até terminar em ,99 (R$ 124,99 → R$ 131,99). */
export function precoCartaoCents(pixCents: number, acrescimo: number): number {
  if (acrescimo <= 0 || pixCents <= 0) return pixCents;
  // Trabalha em inteiros (centésimos de %) para não errar por casas decimais
  const comTaxa = Math.round((pixCents * (10_000 + Math.round(acrescimo * 100))) / 10_000);
  return Math.ceil((comTaxa + 1) / 100) * 100 - 1;
}
