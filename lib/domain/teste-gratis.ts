import { z } from "zod";
import { TRIAL_HOURS } from "./teste-gratis-prazo";
import { isExemplo } from "./numeros-exemplo";
import { birthDateSchema } from "./checkout-input";
import { checkEid, checkIccid, isValidCpf, isValidImei, normalizeBrMobile, onlyDigits } from "./validators";

/**
 * Teste grátis (D78; 6 horas desde a D96). A pessoa pede pelo site; a equipe libera a linha à mão na Vivo
 * (até 2 horas) e, se ela não contratar, cancela. No chip físico o chip fica inutilizável depois do
 * teste se a pessoa não contratar — o site avisa antes.
 */
export { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "./teste-gratis-prazo";
/** Pedidos por aparelho/rede por dia (contra robô). */
export const TRIAL_MAX_PER_IP_DAY = 5;

/** aguardando_pix: pediu e ainda não pagou a taxa (a equipe não vê) · expirado: não pagou em 24 h (D96). */
export type TrialStatus = "aguardando_pix" | "expirado" | "novo" | "em_teste" | "convertido" | "encerrado";
export const TRIAL_STATUS_LABEL: Record<TrialStatus, string> = {
  aguardando_pix: "Esperando o Pix",
  expirado: "Não pagou",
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
    cpf: z.string().transform(onlyDigits).refine(isValidCpf, "CPF inválido."),
    birthDate: birthDateSchema(),
    intencao: z.enum(["agora", "mes", "pesquisando"], { message: "Escolha uma opção." }),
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

/** Quando o teste acaba (TRIAL_HOURS depois de liberar). */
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

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

/** Linha liberada: passo a passo para instalar o eSIM (com o QR code) ou o chip físico. */
export function trialStepsText(nome: string, simType: "esim" | "physical"): string {
  const nome1 = primeiroNome(nome);
  const fim =
    `⏱️ O teste dura *${TRIAL_HOURS} horas*, contando da hora em que a linha foi liberada.\n\n` +
    "Deu certo? Me manda um *OK* aqui. Se travar em algum passo, me envia um print da tela que eu te ajudo.";
  if (simType === "esim") {
    return (
      `Olá, ${nome1}! Aqui é da Gigachip 😊\n\n📲 *Seu eSIM de teste está pronto!*\nO QR code vai aqui na conversa.\n\n` +
      "*Antes:* conecte no Wi-Fi e salve a imagem do QR code na galeria (ou abra em outro aparelho).\n\n" +
      "*No iPhone*\n1. Abra Ajustes › Celular › Adicionar eSIM\n2. Toque em Usar QR Code\n3. Aponte a câmera para o QR code ou toque em Abrir Fotos e escolha a imagem\n4. Toque em Continuar até terminar\n\n" +
      "*No Android*\n1. Abra Configurações › Conexões › Gerenciador de SIM (em alguns, Rede e internet › Chips)\n2. Toque em Adicionar eSIM e em Ler QR code\n3. Aponte a câmera para o QR code ou escolha a imagem da galeria\n4. Confirme e espere ativar\n\n" +
      "*Para usar a internet*\nEm Dados móveis, escolha a linha nova da *Vivo* e desligue o Wi-Fi.\n\n" +
      "⚠️ Não apague o eSIM durante o teste: o QR code pode não funcionar uma segunda vez.\n\n" +
      fim
    );
  }
  return (
    `Olá, ${nome1}! Aqui é da Gigachip 😊\n\n✅ *A linha de teste já está ativa no seu chip!*\n\n` +
    "*Como instalar*\n1. Desligue o celular\n2. Solte o chip do cartão, no tamanho do seu aparelho\n3. Abra a gavetinha com a chavinha, encaixe o chip e feche\n4. Ligue o celular e espere até 2 minutos aparecer o sinal da *Vivo*\n\n" +
    "*Para usar a internet*\nEm Dados móveis, escolha a linha da *Vivo* e desligue o Wi-Fi.\n\n" +
    "Não apareceu sinal? Ligue e desligue o modo avião, ou reinicie o celular.\n\n" +
    fim
  );
}

/** A foto veio errada: pede outra e manda o link para refazer o pedido. */
export function trialRetryText(nome: string, simType: "esim" | "physical", link: string): string {
  const comeco = `Olá, ${primeiroNome(nome)}! Aqui é da Gigachip 😊\n\n`;
  return simType === "esim"
    ? `${comeco}A imagem que chegou no seu pedido de teste não mostra os números do *seu celular*.\n\nPara liberar, faça assim:\n1. Abra o app de *ligações* do seu celular\n2. Digite *#06#\n3. Tire um print da tela que abrir (com *EID* e *IMEI*)\n4. Refaça o pedido aqui: ${link}\n\nSe não aparecer *EID*, o seu celular não aceita eSIM. Nesse caso, escolha *chip físico*.`
    : `${comeco}Na foto que chegou no seu pedido de teste não dá para ver o número do *chip*.\n\nTire uma foto nítida do *verso da embalagem*, onde aparece o número que começa com *8955*, e refaça o pedido aqui: ${link}`;
}

/**
 * Mensagem que a própria pessoa manda no WhatsApp de atendimento depois do pedido (D96). Leva o IMEI e o EID
 * (eSIM) ou o número do chip dela, a pedido do dono, para a equipe não precisar procurar. Nunca leva CPF.
 */
export function trialCallText(numero: number, pago: boolean, simType: "esim" | "physical", n: TrialDeviceIds | null): string {
  const inicio = `Olá! ${pago ? "Paguei o teste" : "Pedi o teste"} nº ${numero} da Gigachip e quero liberar a minha linha.`;
  const numeros = simType === "esim" ? [n?.imeis[0] && `IMEI: ${n.imeis[0]}`, n?.eid && `EID: ${n.eid}`] : [n?.iccid && `Número do meu chip: ${n.iccid}`];
  const fim = numeros.filter(Boolean).join("\n") || `Vou mandar aqui ${simType === "esim" ? "o print do *#06#" : "a foto do verso do chip"}.`;
  return `${inicio}\n\n${fim}`;
}

/** Texto do botão "Copiar para a equipe": nome + EID e IMEI (eSIM) ou nome + número do chip (físico). */
export function trialTeamText(nome: string, simType: "esim" | "physical", n: TrialDeviceIds): string {
  const linhas =
    simType === "esim"
      ? ["Tipo: eSIM", n.eid && `EID: ${n.eid}`, n.imeis[0] && `IMEI: ${n.imeis[0]}`]
      : ["Tipo: Chip físico", n.iccid && `Número do chip: ${n.iccid}`];
  return [`Nome: ${nome.trim()}`, ...linhas].filter(Boolean).join("\n");
}

/**
 * Confere os números do aparelho antes de aceitar o pedido (D92). No eSIM, sem EID não tem teste:
 * celular que não mostra EID não aceita eSIM. Print do nosso passo a passo também é recusado.
 */
export function checkTrialDevice(simType: "esim" | "physical", ids: TrialDeviceIds): { ok: true } | { ok: false; message: string } {
  if (isExemplo([...ids.imeis, ids.iccid ?? ""].join(" "))) return { ok: false, message: TRIAL_EXAMPLE_IMAGE };
  if (simType === "physical") return { ok: true };
  if (!ids.eid) return { ok: false, message: "Não encontramos o EID do seu aparelho. Sem EID, o celular não aceita eSIM." };
  if (!ids.imeis.length) return { ok: false, message: "Falta o IMEI do seu aparelho. São os 15 números que aparecem na tela do *#06#." };
  return { ok: true };
}

export const TRIAL_EXAMPLE_IMAGE = "Essa imagem é o exemplo do nosso passo a passo. Envie a do seu próprio aparelho.";

/** Números do aparelho/chip lidos da imagem (OCR no navegador): só os que passam na conferência. */
export type TrialDeviceIds = { eid: string | null; imeis: string[]; iccid: string | null };

export function cleanDeviceIds(raw: { eid?: string; imeis?: string; iccid?: string }): TrialDeviceIds {
  const so = (v?: string) => (v ?? "").replace(/\D/g, "");
  const eid = so(raw.eid);
  const iccid = so(raw.iccid);
  const imeis = [...new Set((raw.imeis ?? "").split(",").map(so).filter((i) => isValidImei(i)))].slice(0, 4);
  return {
    eid: checkEid(eid).ok ? eid : null,
    imeis,
    iccid: checkIccid(iccid).ok ? iccid : null,
  };
}

/** Mensagem para quem já fez o teste grátis (um por pessoa). */
export const TRIAL_ALREADY_USED =
  "O teste é um por pessoa, e já encontramos um teste seu. Gostou da Gigachip? Escolha seu plano ou fale com a gente no WhatsApp.";
