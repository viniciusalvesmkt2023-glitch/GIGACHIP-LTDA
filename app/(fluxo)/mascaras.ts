/** Máscaras dos campos da compra e do teste. */
export const digits = (v: string) => v.replace(/\D/g, "");

export function maskCpf(v: string) {
  const d = digits(v).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** Vai colocando as barras sozinho: 2 dígitos → "dd/", 4 → "dd/mm/". */
export function maskDate(v: string, apagando: boolean) {
  const d = digits(v).slice(0, 8);
  let out = d.slice(0, 2);
  if (d.length > 2 || (d.length === 2 && !apagando)) out += "/";
  out += d.slice(2, 4);
  if (d.length > 4 || (d.length === 4 && !apagando)) out += "/";
  out += d.slice(4, 8);
  return out;
}

export function maskPhone(v: string) {
  const d = digits(v).replace(/^55(?=\d{11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
