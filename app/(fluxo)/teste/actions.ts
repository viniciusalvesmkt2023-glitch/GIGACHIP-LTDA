"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { MAX_DEVICE_ORIGINAL_BYTES, sniffDeviceImage } from "@/lib/domain/image-check";
import { checkTrialDevice, cleanDeviceIds, parseTrialInput, type TrialInput } from "@/lib/domain/teste-gratis";
import { isValidCpf, normalizeBrMobile, onlyDigits } from "@/lib/domain/validators";
import { avisarTesteGratis, createTrial, marcarChamou, podeRefazer, trialHistory } from "@/lib/server/teste-gratis";
import { ofertaTeste } from "@/lib/server/teste-site";

export type PedirTesteState =
  | { ok: true; id: string; numero: number; repetido: boolean; pagar: boolean }
  | { ok: false; message?: string; jaTestou?: boolean; errors?: Partial<Record<keyof TrialInput | "form" | "imagem", string>> };

/**
 * Primeira etapa (D79): este WhatsApp, e-mail ou CPF já fez o teste? Avisa logo, antes de a pessoa
 * preencher o resto. Pedido ainda aberto volta o número dele.
 */
export async function checarTesteAction(phone: string, email: string, cpf: string): Promise<{ jaTestou: boolean; aberto: { id: string; numero: number } | null }> {
  const fone = normalizeBrMobile(String(phone ?? ""));
  const mail = String(email ?? "").trim().toLowerCase().slice(0, 200);
  const doc = onlyDigits(String(cpf ?? ""));
  if (!fone || !mail.includes("@") || !isValidCpf(doc)) return { jaTestou: false, aberto: null };
  const h = await trialHistory(fone, mail, doc);
  return { jaTestou: h.usado && !h.aberto, aberto: h.aberto };
}

/** Pedido de teste pelo site (D78; com taxa no Pix desde a D96). Público: valida tudo, anti-robô e limite por conexão. */
export async function pedirTesteAction(fd: FormData): Promise<PedirTesteState> {
  // Campo escondido: pessoa de verdade não preenche (robô costuma preencher tudo)
  if (String(fd.get("site") ?? "")) return { ok: false, message: "Não foi possível enviar. Tente de novo." };
  const parsed = parseTrialInput({
    fullName: String(fd.get("fullName") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    email: String(fd.get("email") ?? ""),
    cpf: String(fd.get("cpf") ?? ""),
    birthDate: String(fd.get("birthDate") ?? ""),
    intencao: String(fd.get("intencao") ?? ""),
    simType: String(fd.get("simType") ?? ""),
    planSlug: String(fd.get("planSlug") ?? ""),
    aceite: String(fd.get("aceite") ?? ""),
  });
  if (!parsed.ok) return { ok: false, errors: parsed.errors };

  const oferta = await ofertaTeste();
  if (!oferta.ligado && !(await podeRefazer(parsed.data.phone, parsed.data.email, parsed.data.cpf))) {
    return { ok: false, message: "O teste não está disponível no momento. Veja os planos ou fale com a gente pelo WhatsApp." };
  }

  let image: { bytes: Buffer; mime: string } | null = null;
  const f = fd.get("imagem");
  if (f instanceof File && f.size > 0) {
    if (f.size > MAX_DEVICE_ORIGINAL_BYTES) return { ok: false, errors: { imagem: "Imagem muito grande. Tire um print da tela e envie o print." } };
    const bytes = Buffer.from(await f.arrayBuffer());
    const mime = sniffDeviceImage(bytes);
    if (!mime) return { ok: false, errors: { imagem: "Envie uma foto ou print (JPG, PNG ou WEBP)." } };
    image = { bytes, mime };
  }

  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  // Números lidos da imagem no navegador (OCR): viram "impressão digital" para o bloqueio (D79)
  const ids = cleanDeviceIds({ eid: String(fd.get("eid") ?? ""), imeis: String(fd.get("imeis") ?? ""), iccid: String(fd.get("iccid") ?? "") });
  // Sem EID não tem eSIM, e print do passo a passo não vale (D92). Confere aqui também, não só na tela.
  const aparelho = checkTrialDevice(parsed.data.simType, ids);
  if (!aparelho.ok) return { ok: false, errors: { imagem: aparelho.message } };
  if (parsed.data.simType === "esim" && !image) return { ok: false, errors: { imagem: "Envie o print da tela do *#06#." } };
  const r = await createTrial(parsed.data, image, ip, ids, oferta.valorCents);
  if (!r.ok) return r.jaTestou ? { ok: false, jaTestou: true } : { ok: false, message: r.message };
  // Com taxa, o aviso sai só quando o Pix é confirmado
  if (!r.repetido && !r.pagar) after(() => avisarTesteGratis(r.numero).catch((e) => console.error(`[teste grátis] aviso: ${e instanceof Error ? e.message : e}`)));
  return r;
}

/** Tocou em "Chamar no WhatsApp" depois do pedido (D96): o painel mostra quem já chamou. */
export async function chamouWhatsappAction(id: string): Promise<void> {
  await marcarChamou(String(id));
}
