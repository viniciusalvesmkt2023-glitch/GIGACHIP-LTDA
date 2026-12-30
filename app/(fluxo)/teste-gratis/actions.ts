"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { MAX_DEVICE_ORIGINAL_BYTES, sniffDeviceImage } from "@/lib/domain/image-check";
import { checkTrialDevice, cleanDeviceIds, parseTrialInput, type TrialInput } from "@/lib/domain/teste-gratis";
import { normalizeBrMobile } from "@/lib/domain/validators";
import { avisarTesteGratis, createTrial, podeRefazer, trialHistory } from "@/lib/server/teste-gratis";
import { testeNoSite } from "@/lib/server/teste-site";

export type PedirTesteState =
  | { ok: true; numero: number; repetido: boolean }
  | { ok: false; message?: string; jaTestou?: boolean; errors?: Partial<Record<keyof TrialInput | "form" | "imagem", string>> };

/**
 * Primeira etapa (D79): este WhatsApp ou e-mail já fez o teste? Avisa logo, antes de a pessoa
 * preencher o resto. Pedido ainda aberto volta o número dele.
 */
export async function checarTesteAction(phone: string, email: string): Promise<{ jaTestou: boolean; aberto: number | null }> {
  const fone = normalizeBrMobile(String(phone ?? ""));
  const mail = String(email ?? "").trim().toLowerCase().slice(0, 200);
  if (!fone || !mail.includes("@")) return { jaTestou: false, aberto: null };
  const h = await trialHistory(fone, mail);
  return { jaTestou: h.usado && !h.aberto, aberto: h.aberto };
}

/** Pedido de teste grátis pelo site (D78). Público: valida tudo, anti-robô e limite por conexão. */
export async function pedirTesteAction(fd: FormData): Promise<PedirTesteState> {
  // Campo escondido: pessoa de verdade não preenche (robô costuma preencher tudo)
  if (String(fd.get("site") ?? "")) return { ok: false, message: "Não foi possível enviar. Tente de novo." };
  const parsed = parseTrialInput({
    fullName: String(fd.get("fullName") ?? ""),
    phone: String(fd.get("phone") ?? ""),
    email: String(fd.get("email") ?? ""),
    simType: String(fd.get("simType") ?? ""),
    planSlug: String(fd.get("planSlug") ?? ""),
    aceite: String(fd.get("aceite") ?? ""),
  });
  if (!parsed.ok) return { ok: false, errors: parsed.errors };

  if (!(await testeNoSite()) && !(await podeRefazer(parsed.data.phone, parsed.data.email))) {
    return { ok: false, message: "O teste grátis não está disponível no momento. Veja os planos ou fale com a gente pelo WhatsApp." };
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
  const r = await createTrial(parsed.data, image, ip, ids);
  if (!r.ok) return r.jaTestou ? { ok: false, jaTestou: true } : { ok: false, message: r.message };
  if (!r.repetido) after(() => avisarTesteGratis(r.numero).catch((e) => console.error(`[teste grátis] aviso: ${e instanceof Error ? e.message : e}`)));
  return r;
}
