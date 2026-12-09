import { isValidCpf, normalizeBrMobile, onlyDigits } from "./validators";

/**
 * Indicação (D72): cada amigo que ativa a linha pelo link vale R$ 50 para quem indicou, liberados
 * 7 dias depois da ativação (se a linha do amigo continuar ativa). Quem indicou escolhe usar como
 * desconto na mensalidade ou receber por Pix. O amigo paga o valor cheio.
 * As mesmas regras de saldo estão no banco (gc_referral_balance / gc_referral_redemption_guard).
 */
export const REFERRAL_REWARD = {
  cents: 5000,
  waitDays: 7,
  /** O Asaas não aceita cobrança abaixo de R$ 5: o desconto deixa pelo menos isso na fatura. */
  minInvoiceCents: 500,
} as const;

/** Quando a recompensa de uma ativação fica liberada. */
export const availableAt = (activatedAt: Date) => new Date(activatedAt.getTime() + REFERRAL_REWARD.waitDays * 86_400_000);

/** Saldo = recompensas liberadas − resgates (menos os cancelados). */
export function referralBalance(
  rewards: { status: string; amountCents: number | null }[],
  redemptions: { status: string; amountCents: number }[],
): number {
  const ganho = rewards.filter((r) => r.status === "disponivel").reduce((n, r) => n + (r.amountCents ?? 0), 0);
  const usado = redemptions.filter((r) => r.status !== "cancelado").reduce((n, r) => n + r.amountCents, 0);
  return ganho - usado;
}

/** Quanto do saldo entra numa fatura (deixa pelo menos R$ 5 nela). */
export function discountForInvoice(invoiceCents: number, wantedCents: number): number {
  return Math.max(0, Math.min(wantedCents, invoiceCents - REFERRAL_REWARD.minInvoiceCents));
}

export const PIX_KEY_TYPES = ["cpf", "celular", "email", "aleatoria"] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];
export const PIX_KEY_LABEL: Record<PixKeyType, string> = { cpf: "CPF", celular: "Celular", email: "E-mail", aleatoria: "Chave aleatória" };

/** Confere e padroniza a chave Pix. null = inválida. */
export function normalizePixKey(type: string, raw: string): { type: PixKeyType; key: string } | null {
  const v = raw.trim();
  switch (type) {
    case "cpf": {
      const d = onlyDigits(v);
      return isValidCpf(d) ? { type, key: d } : null;
    }
    case "celular": {
      const p = normalizeBrMobile(v);
      return p ? { type, key: p } : null;
    }
    case "email": {
      const e = v.toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120 ? { type, key: e } : null;
    }
    case "aleatoria": {
      const a = v.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(a) ? { type, key: a } : null;
    }
    default:
      return null;
  }
}

/** Chave Pix com o meio escondido (tela do cliente e listas). */
export function maskPixKey(type: PixKeyType, key: string): string {
  if (type === "email") {
    const [u, d] = key.split("@");
    return `${u!.slice(0, 2)}***@${d}`;
  }
  if (type === "aleatoria") return `${key.slice(0, 4)}…${key.slice(-4)}`;
  return `${"•".repeat(Math.max(0, key.length - 4))}${key.slice(-4)}`.replace(/^•+/, "•••");
}
