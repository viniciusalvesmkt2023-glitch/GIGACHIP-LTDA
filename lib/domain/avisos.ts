/** Valida o e-mail de avisos digitado em Configurações (D76). Vazio = desligar os avisos. */
export function parseAlertEmail(raw: string): { ok: true; email: string | null } | { ok: false } {
  const v = raw.trim().toLowerCase();
  if (!v) return { ok: true, email: null };
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 200 ? { ok: true, email: v } : { ok: false };
}
