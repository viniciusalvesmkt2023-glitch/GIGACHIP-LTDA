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
  const json = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string; error_data?: { details?: string } } };
  if (!res.ok || json.error) {
    const err = json.error ?? {};
    const detail = semSegredos([err.code, err.message, err.error_data?.details].filter(Boolean).join(" ")).slice(0, 300);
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

  /** Teste da configuração (Integrações): lê o número conectado. */
  async phoneInfo(): Promise<{ display: string | null; name: string | null; quality: string | null }> {
    const r = await graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
      "GET", `/${env().WHATSAPP_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating`,
    );
    return { display: r.display_phone_number ?? null, name: r.verified_name ?? null, quality: r.quality_rating ?? null };
  },
};
