/**
 * Números que aparecem no NOSSO passo a passo do *#06# (são de exemplo, não são de ninguém). Teve
 * cliente que tirou print do passo a passo em vez da tela do próprio celular (D92): a leitura da
 * imagem compara com estes números e recusa. O desenho do guia usa estas mesmas constantes.
 */
export const EXEMPLO_IMEIS = ["352099001761481", "352099001761499"] as const;
export const EXEMPLO_ICCID = "8955109300000000000";

/** 352099001761481 → "35 209900 176148 1" (do jeito que o celular mostra). */
export const imeiComEspacos = (i: string) => `${i.slice(0, 2)} ${i.slice(2, 8)} ${i.slice(8, 14)} ${i.slice(14)}`;

function parecido(digitos: string, alvo: string, erros: number): boolean {
  for (let i = 0; i + alvo.length <= digitos.length; i++) {
    let dif = 0;
    for (let k = 0; k < alvo.length && dif <= erros; k++) if (digitos[i + k] !== alvo[k]) dif++;
    if (dif <= erros) return true;
  }
  return false;
}

/** O texto lido da imagem é do nosso passo a passo? Tolera até 2 números lidos errado. */
export function isExemplo(texto: string): boolean {
  if (/passo\s+\d\s+de\s+\d/i.test(texto) || /\bexemplo\b/i.test(texto)) return true;
  const d = texto.replace(/\D/g, "");
  return EXEMPLO_IMEIS.some((e) => parecido(d, e, 2)) || parecido(d, EXEMPLO_ICCID, 1);
}
