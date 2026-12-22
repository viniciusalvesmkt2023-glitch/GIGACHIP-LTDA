import { z } from "zod";
import { normalizeBrMobile } from "./validators";

/**
 * Teste grátis de 24 horas (D78). A pessoa pede pelo site; a equipe libera a linha à mão na Vivo
 * (até 2 horas) e, se ela não contratar, cancela. No chip físico o chip fica inutilizável depois do
 * teste se a pessoa não contratar — o site avisa antes.
 */
export const TRIAL_HOURS = 24;
export const TRIAL_ACTIVATION_HOURS = 2;
/** Pedidos por aparelho/rede por dia (contra robô). */
export const TRIAL_MAX_PER_IP_DAY = 5;

export type TrialStatus = "novo" | "em_teste" | "convertido" | "encerrado";
export const TRIAL_STATUS_LABEL: Record<TrialStatus, string> = {
  novo: "Novo pedido",
  em_teste: "Testando",
  convertido: "Virou cliente",
  encerrado: "Não contratou",
};

export const trialInputSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .transform((v) => v.replace(/\s+/g, " "))
      .pipe(z.string().min(3, "Escreva seu nome.").max(120, "Nome muito longo.").regex(/\S+\s+\S+/, "Escreva nome e sobrenome.")),
    phone: z
      .string()
      .transform((v, ctx) => {
        const e164 = normalizeBrMobile(v);
        if (!e164) {
          ctx.addIssue({ code: "custom", message: "WhatsApp inválido. Use DDD + número." });
          return z.NEVER;
        }
        return e164;
      }),
    email: z.string().trim().toLowerCase().email("E-mail inválido.").max(200),
    simType: z.enum(["esim", "physical"], { message: "Escolha eSIM ou chip físico." }),
    planSlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{1,60}$/)
      .optional()
      .or(z.literal("").transform(() => undefined)),
    // Caixinha obrigatória: entendeu como funciona (e, no chip físico, que o chip se perde se não contratar)
    aceite: z.literal("sim", { message: "Confirme que entendeu como funciona o teste." }),
  })
  .strict();

export type TrialInput = z.infer<typeof trialInputSchema>;

export function parseTrialInput(raw: Record<string, unknown>):
  | { ok: true; data: TrialInput }
  | { ok: false; errors: Partial<Record<keyof TrialInput | "form", string>> } {
  const r = trialInputSchema.safeParse(raw);
  if (r.success) return { ok: true, data: r.data };
  const errors: Partial<Record<keyof TrialInput | "form", string>> = {};
  for (const i of r.error.issues) {
    const k = (i.path[0] as keyof TrialInput | undefined) ?? "form";
    if (!errors[k]) errors[k] = i.message;
  }
  return { ok: false, errors };
}

/** Quando o teste acaba (24 h depois de liberar). */
export const trialEndsAt = (startedAt: Date) => new Date(startedAt.getTime() + TRIAL_HOURS * 3600_000);

/** Texto curto do tempo que falta (ou que passou) até o fim do teste. */
export function trialRemaining(endsAt: Date, now = new Date()): { acabou: boolean; texto: string } {
  const ms = endsAt.getTime() - now.getTime();
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3600_000);
  const m = Math.floor((abs % 3600_000) / 60_000);
  const t = h > 0 ? `${h}h${m ? ` ${m}min` : ""}` : `${m}min`;
  return ms > 0 ? { acabou: false, texto: `faltam ${t}` } : { acabou: true, texto: `acabou há ${t}` };
}

/** Mensagem pronta para a equipe abrir no WhatsApp (sem dados sensíveis). */
export function trialWhatsappText(nome: string, simType: "esim" | "physical"): string {
  const primeiro = nome.trim().split(/\s+/)[0] ?? "";
  return simType === "esim"
    ? `Olá, ${primeiro}! Aqui é da Gigachip 😊 Recebemos seu pedido de teste grátis de 24 horas com eSIM. Já vamos preparar a sua linha e te mandar o QR Code por aqui.`
    : `Olá, ${primeiro}! Aqui é da Gigachip 😊 Recebemos seu pedido de teste grátis de 24 horas com chip físico. Já vamos ativar a linha no seu chip e te aviso por aqui.`;
}
