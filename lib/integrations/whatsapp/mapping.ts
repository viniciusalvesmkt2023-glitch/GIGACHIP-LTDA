/**
 * Regras puras do WhatsApp (API oficial da Meta — Cloud API), testáveis sem rede (D47).
 * Partes vieram do EngajaHub (conferência do HMAC, ordem dos status, janela de 24 h).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Confere "X-Hub-Signature-256: sha256=<hex>" (HMAC SHA256 do corpo cru com o App Secret). */
export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !appSecret) return false;
  const got = header.trim().replace(/^sha256=/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(got)) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

/**
 * Número brasileiro no formato da Meta (só dígitos, com 55).
 * A Meta às vezes manda celular SEM o 9 (ex.: 55 85 81290832); aqui guardamos sempre COM o 9
 * para não abrir duas conversas para a mesma pessoa.
 */
export function waIdBrasil(raw: string | null | undefined): string | null {
  let d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  if (!d.startsWith("55")) return d.length >= 8 && d.length <= 15 ? d : null; // número de fora do Brasil
  const ddd = Number(d.slice(2, 4));
  if (ddd < 11 || ddd > 99) return null;
  const resto = d.slice(4);
  if (resto.length === 8 && /^[6-9]/.test(resto)) return `55${d.slice(2, 4)}9${resto}`; // celular sem o 9
  if (resto.length === 9 || resto.length === 8) return d;
  return null;
}

/** "+5585981290832" / "5585981290832" → mesmo wa_id. */
export const sameWaId = (a: string | null | undefined, b: string | null | undefined) => {
  const x = waIdBrasil(a);
  return x !== null && x === waIdBrasil(b);
};

export type WindowState = "aberta" | "acabando" | "fechada";

/** Janela de 24 h desde a última mensagem do cliente: livre para escrever enquanto aberta. */
export function windowState(expiresAt: Date | null, now = new Date()): WindowState {
  if (!expiresAt || expiresAt.getTime() <= now.getTime()) return "fechada";
  return expiresAt.getTime() - now.getTime() < 60 * 60_000 ? "acabando" : "aberta";
}

export type OurStatus = "pendente" | "enviada" | "entregue" | "lida" | "falhou";
const META_STATUS: Record<string, OurStatus> = { sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" };
const RANK: Record<OurStatus, number> = { pendente: 0, enviada: 1, entregue: 2, lida: 3, falhou: 9 };

export const metaStatus = (s: string | null | undefined): OurStatus | null => META_STATUS[(s ?? "").toLowerCase()] ?? null;

/** Avisos chegam fora de ordem: só avança (falhou só vale antes de entregue). */
export function shouldApplyStatus(current: string, next: OurStatus): boolean {
  if (current === next) return false;
  if (next === "falhou") return current === "pendente" || current === "enviada";
  if (current === "falhou") return false;
  return (RANK[next] ?? 0) > (RANK[current as OurStatus] ?? 0);
}

export type InboundMessage = {
  waMessageId: string;
  from: string;
  profileName: string | null;
  type: string;
  text: string | null;
  timestamp: Date;
  media: Record<string, unknown>;
};
export type StatusUpdate = { waMessageId: string; status: OurStatus; error: string | null; timestamp: Date };

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" ? (v as Raw) : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const ts = (v: unknown) => new Date((Number(v) || Date.now() / 1000) * 1000);

/** Texto legível de mensagens que não são texto (botão, lista, mídia, localização...). */
function textOf(m: Raw, type: string): string | null {
  if (type === "text") return str(obj(m.text).body);
  if (type === "button") return str(obj(m.button).text);
  if (type === "interactive") {
    const i = obj(m.interactive);
    return str(obj(i.button_reply).title) ?? str(obj(i.list_reply).title);
  }
  if (type === "reaction") return str(obj(m.reaction).emoji);
  const media = obj(m[type]);
  const caption = str(media.caption);
  const label: Record<string, string> = { image: "📷 Foto", audio: "🎤 Áudio", video: "🎬 Vídeo", document: "📄 Documento", sticker: "Figurinha", location: "📍 Localização", contacts: "👤 Contato" };
  return label[type] ? (caption ? `${label[type]}: ${caption}` : label[type]) : `(${type})`;
}

/** Tipos de mensagem com arquivo que o painel baixa e mostra. */
export const MEDIA_TYPES = new Set(["image", "audio", "video", "document", "sticker"]);

/** Lê o aviso (webhook) da Meta: mensagens recebidas e mudanças de status das enviadas. */
export function parseMetaWebhook(body: unknown, phoneNumberId?: string | null): { messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const messages: InboundMessage[] = [];
  const statuses: StatusUpdate[] = [];
  const entries = Array.isArray(obj(body).entry) ? (obj(body).entry as unknown[]) : [];
  for (const entry of entries) {
    const changes = Array.isArray(obj(entry).changes) ? (obj(entry).changes as unknown[]) : [];
    for (const change of changes) {
      const value = obj(obj(change).value);
      if (phoneNumberId && str(obj(value.metadata).phone_number_id) && obj(value.metadata).phone_number_id !== phoneNumberId) continue;
      const contacts = Array.isArray(value.contacts) ? (value.contacts as unknown[]) : [];
      const names = new Map<string, string>();
      for (const c of contacts) {
        const wa = str(obj(c).wa_id);
        const name = str(obj(obj(c).profile).name);
        if (wa && name) names.set(wa, name);
      }
      for (const raw of Array.isArray(value.messages) ? (value.messages as unknown[]) : []) {
        const m = obj(raw);
        const id = str(m.id);
        const from = str(m.from);
        if (!id || !from) continue;
        const type = str(m.type) ?? "unknown";
        const part = obj(m[type]);
        const mediaId = str(part.id);
        const media: Record<string, unknown> =
          mediaId && MEDIA_TYPES.has(type)
            ? {
                kind: type,
                id: mediaId,
                mime: str(part.mime_type),
                filename: str(part.filename),
                caption: str(part.caption),
                voice: part.voice === true,
                download: "pendente",
              }
            : {};
        messages.push({ waMessageId: id, from, profileName: names.get(from) ?? null, type, text: textOf(m, type), timestamp: ts(m.timestamp), media });
      }
      for (const raw of Array.isArray(value.statuses) ? (value.statuses as unknown[]) : []) {
        const s = obj(raw);
        const id = str(s.id);
        const status = metaStatus(str(s.status));
        if (!id || !status) continue;
        const errors = Array.isArray(s.errors) ? (s.errors as unknown[]) : [];
        const error = errors.map((e) => [obj(e).code, str(obj(e).title) ?? str(obj(e).message)].filter(Boolean).join(" ")).join("; ") || null;
        statuses.push({ waMessageId: id, status, error, timestamp: ts(s.timestamp) });
      }
    }
  }
  return { messages, statuses };
}

/** Pedido para parar de receber ("SAIR", "PARAR", "STOP"...). */
export function isOptOut(text: string | null | undefined): boolean {
  const t = (text ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return ["sair", "parar", "pare", "stop", "cancelar mensagens", "nao quero mais receber"].includes(t);
}

/** Pedido para voltar a receber. */
export function isOptIn(text: string | null | undefined): boolean {
  const t = (text ?? "").trim().toLowerCase();
  return ["voltar", "receber", "start"].includes(t);
}

/** Mensagem amigável para os erros mais comuns da Meta. */
export function friendlyMetaError(error: string | null | undefined): string | null {
  if (!error) return null;
  if (error.includes("131047")) return "Passaram mais de 24 h desde a última mensagem do cliente: use um modelo aprovado.";
  if (error.includes("131026")) return "Não foi possível entregar: o número pode não ter WhatsApp.";
  if (error.includes("131053")) return "A Meta não conseguiu processar o arquivo.";
  if (error.includes("131049")) return "A Meta segurou a mensagem para não cansar o cliente (muitas mensagens de marketing). Tente depois.";
  if (error.includes("470") || error.includes("re-engagement")) return "Fora da janela de 24 h: use um modelo aprovado.";
  return null;
}
