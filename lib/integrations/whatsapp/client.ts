import "server-only";
import { env } from "@/lib/server/env";
import type { MetaTemplateRaw, TemplateComponentPayload } from "@/lib/domain/whatsapp-templates";

/**
 * Cliente mínimo da Cloud API da Meta (Graph API). Credenciais só nas variáveis da Vercel.
 * Nunca colocar o token nem o conteúdo das mensagens nas mensagens de erro/log.
 */

export class WhatsAppError extends Error {
  constructor(message: string, readonly code: number | null) {
    super(message);
  }
}

export function whatsappConfigured(): boolean {
  const e = env();
  return Boolean(e.WHATSAPP_ACCESS_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID);
}

const semSegredos = (s: string) => s.replace(/EAA[A-Za-z0-9]+/g, "EAA…").replace(/Bearer\s+\S+/gi, "Bearer …");

async function graph<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const e = env();
  if (!e.WHATSAPP_ACCESS_TOKEN) throw new Error("WhatsApp não configurado");
  const res = await fetch(`${e.WHATSAPP_GRAPH_URL.replace(/\/$/, "")}${path}`, {
    method,
    headers: { Authorization: `Bearer ${e.WHATSAPP_ACCESS_TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    error?: { code?: number; message?: string; error_data?: { details?: string }; error_user_title?: string; error_user_msg?: string };
  };
  if (!res.ok || json.error) {
    const err = json.error ?? {};
    // error_user_msg traz o motivo em linguagem simples (ex.: regra do texto do modelo)
    const detail = semSegredos([err.code, err.message, err.error_data?.details, err.error_user_title, err.error_user_msg].filter(Boolean).join(" · ")).slice(0, 400);
    throw new WhatsAppError(`Meta ${method} → ${res.status}: ${detail}`, err.code ?? null);
  }
  return json as T;
}

type SendResult = { messages?: { id?: string }[] };
const idOf = (r: SendResult) => {
  const id = r.messages?.[0]?.id;
  if (!id) throw new WhatsAppError("a Meta não devolveu o id da mensagem", null);
  return id;
};

let rawCache: { at: number; list: MetaTemplateRaw[] } | null = null;

export const whatsapp = {
  /** Texto livre (só dentro da janela de 24 h). */
  async sendText(to: string, text: string): Promise<string> {
    const r = await graph<SendResult>("POST", `/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text, preview_url: false },
    });
    return idOf(r);
  },

  /** Modelo aprovado (funciona fora da janela de 24 h). */
  async sendTemplate(to: string, name: string, language: string, components: TemplateComponentPayload[]): Promise<string> {
    const r = await graph<SendResult>("POST", `/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp", recipient_type: "individual", to, type: "template",
      template: { name, language: { code: language }, ...(components.length ? { components } : {}) },
    });
    return idOf(r);
  },

  /** Sobe um arquivo para a Meta e devolve o id (vale ~30 dias, só para enviar). */
  async uploadMedia(bytes: Uint8Array, mime: string, filename: string): Promise<string> {
    const e = env();
    if (!e.WHATSAPP_ACCESS_TOKEN) throw new Error("WhatsApp não configurado");
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", mime);
    form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), filename);
    const res = await fetch(`${e.WHATSAPP_GRAPH_URL.replace(/\/$/, "")}/${e.WHATSAPP_PHONE_NUMBER_ID}/media`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.WHATSAPP_ACCESS_TOKEN}` },
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { code?: number; message?: string } };
    if (!res.ok || !json.id) {
      throw new WhatsAppError(`Meta upload → ${res.status}: ${semSegredos([json.error?.code, json.error?.message].filter(Boolean).join(" ")).slice(0, 300)}`, json.error?.code ?? null);
    }
    return json.id;
  },

  /** Envia foto, áudio, vídeo ou documento já enviado com uploadMedia. */
  async sendMedia(
    to: string,
    type: "image" | "audio" | "video" | "document",
    mediaId: string,
    opts: { caption?: string | null; filename?: string | null; voice?: boolean } = {},
  ): Promise<string> {
    const media: Record<string, unknown> = { id: mediaId };
    if (opts.caption && type !== "audio") media.caption = opts.caption;
    if (opts.filename && type === "document") media.filename = opts.filename;
    if (opts.voice && type === "audio") media.voice = true;
    const r = await graph<SendResult>("POST", `/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp", recipient_type: "individual", to, type, [type]: media,
    });
    return idOf(r);
  },

  /** Imagem ou PDF com texto e até 3 botões de resposta (só dentro da janela de 24 h). */
  async sendMediaButtons(
    to: string,
    media: { kind: "image" | "document"; id: string; filename?: string },
    body: string,
    buttons: { id: string; title: string }[],
  ): Promise<string> {
    const header =
      media.kind === "document"
        ? { type: "document", document: { id: media.id, filename: media.filename ?? "arquivo.pdf" } }
        : { type: "image", image: { id: media.id } };
    const r = await graph<SendResult>("POST", `/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      messaging_product: "whatsapp", recipient_type: "individual", to, type: "interactive",
      interactive: {
        type: "button",
        header,
        body: { text: body.slice(0, 1024) },
        action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: b.title.slice(0, 20) } })) },
      },
    });
    return idOf(r);
  },

  /** Baixa um arquivo recebido (o link da Meta só funciona com o token e vence em minutos). */
  async downloadMedia(mediaId: string, maxBytes: number): Promise<{ bytes: Uint8Array; mime: string } | { tooLarge: true; mime: string; size: number }> {
    const info = await graph<{ url?: string; mime_type?: string; file_size?: number }>("GET", `/${mediaId}`);
    const mime = info.mime_type ?? "application/octet-stream";
    if (!info.url) throw new WhatsAppError("a Meta não devolveu o link do arquivo", null);
    if (info.file_size && info.file_size > maxBytes) return { tooLarge: true, mime, size: info.file_size };
    const res = await fetch(info.url, {
      headers: { Authorization: `Bearer ${env().WHATSAPP_ACCESS_TOKEN}` },
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new WhatsAppError(`download do arquivo → ${res.status}`, null);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength > maxBytes) return { tooLarge: true, mime, size: bytes.byteLength };
    return { bytes, mime };
  },

  /** Marca a mensagem recebida como lida (tique azul para o cliente). */
  async markRead(waMessageId: string): Promise<void> {
    await graph("POST", `/${env().WHATSAPP_PHONE_NUMBER_ID}/messages`, { messaging_product: "whatsapp", status: "read", message_id: waMessageId });
  },

  /** Modelos da conta (WABA), com paginação (até 10 páginas). */
  async listTemplates(): Promise<MetaTemplateRaw[]> {
    const waba = env().WHATSAPP_WABA_ID;
    if (!waba) throw new Error("WHATSAPP_WABA_ID não configurado");
    const out: MetaTemplateRaw[] = [];
    let path: string | null = `/${waba}/message_templates?limit=100&fields=name,language,status,category,parameter_format,quality_score,components`;
    for (let page = 0; path && page < 10; page++) {
      const r: { data?: MetaTemplateRaw[]; paging?: { next?: string } } = await graph("GET", path);
      out.push(...(r.data ?? []));
      const next = r.paging?.next;
      path = next ? next.slice(next.indexOf("/", next.indexOf("//") + 2)).replace(/^\/v\d+\.\d+/, "") : null;
    }
    return out;
  },

  /** Lista de modelos guardada por 2 minutos (rotina dos funis). */
  async listTemplatesCached(force = false): Promise<MetaTemplateRaw[]> {
    if (!force && rawCache && Date.now() - rawCache.at < 2 * 60_000) return rawCache.list;
    const list = await this.listTemplates();
    rawCache = { at: Date.now(), list };
    return list;
  },

  /** Cria um modelo na conta (vai para a análise da Meta). */
  async createTemplate(payload: Record<string, unknown>): Promise<{ id: string | null; status: string | null }> {
    const waba = env().WHATSAPP_WABA_ID;
    if (!waba) throw new Error("WHATSAPP_WABA_ID não configurado");
    const r = await graph<{ id?: string; status?: string }>("POST", `/${waba}/message_templates`, payload);
    rawCache = null;
    return { id: r.id ?? null, status: r.status ?? null };
  },

  /** Teste da configuração (Integrações): lê o número conectado. */
  async phoneInfo(): Promise<{ display: string | null; name: string | null; quality: string | null }> {
    const r = await graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
      "GET", `/${env().WHATSAPP_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating`,
    );
    return { display: r.display_phone_number ?? null, name: r.verified_name ?? null, quality: r.quality_rating ?? null };
  },
};
