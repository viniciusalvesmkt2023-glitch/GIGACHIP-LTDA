/**
 * Regras da Meta para mídia no WhatsApp (tipos e tamanhos aceitos) — D48.
 * Trazido do EngajaHub (library-send / library-core), mesmo dono.
 */
export type WhatsAppMediaType = "image" | "video" | "document" | "audio";

/** Formatos aceitos pela Cloud API. */
export const META_MIME_ALLOW: Record<WhatsAppMediaType, RegExp[]> = {
  image: [/^image\/(jpeg|png)$/i],
  video: [/^video\/(mp4|3gpp)$/i],
  audio: [/^audio\/(aac|amr|mpeg|mp4|ogg)$/i],
  document: [
    /^application\/pdf$/i,
    /^application\/msword$/i,
    /^application\/vnd\.openxmlformats-officedocument\..+$/i,
    /^application\/vnd\.ms-.+$/i,
    /^application\/vnd\.oasis\.opendocument\..+$/i,
    /^text\/(plain|csv)$/i,
  ],
};

/** Limites oficiais da Meta, em bytes. */
export const META_MAX_BYTES: Record<WhatsAppMediaType, number> = {
  image: 5 * 1024 * 1024,
  video: 16 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  document: 100 * 1024 * 1024,
};

/** Legenda só existe em imagem, vídeo e documento. Áudio nunca. */
export function metaCaptionAllowed(type: WhatsAppMediaType): boolean {
  return type === "image" || type === "video" || type === "document";
}

export const META_MAX_CAPTION = 1024;

/** Tipo de envio pelo MIME do arquivo (null = a Meta não aceita). */
export function mediaTypeForMime(mime: string): WhatsAppMediaType | null {
  const base = mime.split(";")[0]!.trim().toLowerCase();
  for (const t of ["image", "video", "audio", "document"] as const) {
    if (META_MIME_ALLOW[t].some((re) => re.test(base))) return t;
  }
  return null;
}

/** Nome de arquivo seguro (sem pastas, acentos ou caracteres estranhos). */
export function sanitizeFilename(raw: unknown): string {
  const base = String(raw ?? "").split(/[\\/]/).pop();
  let s = (base ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // tira os acentos ("ção" → "cao")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/\.{2,}/g, ".")
    .replace(/^[._-]+/, "");
  if (s.length > 120) {
    const dot = s.lastIndexOf(".");
    const ext = dot > 0 && s.length - dot <= 12 ? s.slice(dot) : "";
    s = s.slice(0, 120 - ext.length) + ext;
  }
  s = s.replace(/^[._-]+/, "");
  return s || "arquivo";
}

export type ChatWindowState = "open" | "expiring" | "closing" | "closed" | "unknown" | undefined;
