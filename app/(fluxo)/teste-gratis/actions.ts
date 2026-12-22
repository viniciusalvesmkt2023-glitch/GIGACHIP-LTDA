"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { MAX_DEVICE_ORIGINAL_BYTES, sniffDeviceImage } from "@/lib/domain/image-check";
import { parseTrialInput, type TrialInput } from "@/lib/domain/teste-gratis";
import { avisarTesteGratis, createTrial } from "@/lib/server/teste-gratis";

export type PedirTesteState =
  | { ok: true; numero: number; repetido: boolean }
  | { ok: false; message?: string; errors?: Partial<Record<keyof TrialInput | "form" | "imagem", string>> };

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
  const r = await createTrial(parsed.data, image, ip);
  if (!r.ok) return { ok: false, message: r.message };
  if (!r.repetido) after(() => avisarTesteGratis(r.numero).catch((e) => console.error(`[teste grátis] aviso: ${e instanceof Error ? e.message : e}`)));
  return r;
}
