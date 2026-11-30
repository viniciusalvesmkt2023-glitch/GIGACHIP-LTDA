// Trazido do EngajaHub (mesmo dono) — D48. Puro: sem rede, sem banco.
/**
 * F10.4.3.3 DIAGNOSTIC ONLY — helper CENTRAL de diagnóstico do áudio gravado.
 *
 * Objetivo desta fase: capturar PROVA técnica de qual container/codec o
 * navegador realmente produziu, correlacionando browser → servidor → Meta →
 * webhook. NÃO corrige nada, NÃO transcodifica, NÃO muda MIME, NÃO altera o
 * comportamento funcional do envio.
 *
 * Regras de segurança (invioláveis):
 *   - nunca aceita/retorna binário, base64, Blob, texto do cliente, token,
 *     Authorization, service_role ou signed URL;
 *   - só metadados técnicos (MIME, tamanho, container, codec, ids mascarados).
 *
 * REMOÇÃO: quando a causa raiz estiver confirmada, apagar este arquivo e as
 * chamadas marcadas com `F10.4.3.3 DIAGNOSTIC ONLY`.
 */

export const AUDIO_DIAGNOSTIC_TAG = "AUDIO_DIAGNOSTIC";
export const META_STATUS_DIAGNOSTIC_TAG = "META_STATUS_DIAGNOSTIC";

/** Prefixo curto para reconhecer a origem do id nos logs. */
export function newAudioDiagnosticId(
  randomUUID: (() => string) | null | undefined = typeof crypto !== "undefined"
    ? crypto.randomUUID?.bind(crypto)
    : undefined,
): string {
  if (typeof randomUUID === "function") {
    try {
      return randomUUID();
    } catch {
      /* fallback abaixo */
    }
  }
  // Fallback determinístico o bastante para correlação de log.
  return `diag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** `abcd…wxyz` — nunca o id completo em log. */
export function maskId(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (v.length <= 10) return `${v.slice(0, 2)}…${v.slice(-2)}`;
  return `${v.slice(0, 6)}…${v.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Metadados do browser
// ---------------------------------------------------------------------------

export type ClientAudioDiagnostic = {
  diagnosticId: string;
  requestedMime: string;
  mediaRecorderMimeType: string;
  chunkMimeTypes: string[];
  blobType: string;
  fileType: string;
  filename: string;
  fileSize: number;
};

function safeMime(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 120) : "";
}

/**
 * Normaliza os metadados capturados no navegador. Aceita apenas campos
 * escalares: qualquer Blob/ArrayBuffer/objeto é descartado por construção,
 * porque só lemos as chaves conhecidas e as convertemos para string/number.
 */
export function buildClientAudioDiagnostic(input: {
  diagnosticId?: unknown;
  requestedMime?: unknown;
  mediaRecorderMimeType?: unknown;
  chunkMimeTypes?: unknown;
  blobType?: unknown;
  fileType?: unknown;
  filename?: unknown;
  fileSize?: unknown;
}): ClientAudioDiagnostic {
  const chunks = Array.isArray(input.chunkMimeTypes)
    ? Array.from(new Set(input.chunkMimeTypes.map(safeMime).filter(Boolean))).slice(0, 5)
    : [];
  const size = Number(input.fileSize);
  return {
    diagnosticId:
      typeof input.diagnosticId === "string" && input.diagnosticId.trim()
        ? input.diagnosticId.trim().slice(0, 64)
        : newAudioDiagnosticId(),
    requestedMime: safeMime(input.requestedMime),
    mediaRecorderMimeType: safeMime(input.mediaRecorderMimeType),
    chunkMimeTypes: chunks,
    blobType: safeMime(input.blobType),
    fileType: safeMime(input.fileType),
    filename: typeof input.filename === "string" ? input.filename.slice(0, 120) : "",
    fileSize: Number.isFinite(size) && size > 0 ? Math.floor(size) : 0,
  };
}

/** Chaves proibidas em qualquer payload de diagnóstico. */
const FORBIDDEN_KEY_RE =
  /(token|authorization|secret|service_role|apikey|api_key|password|signed|bearer|base64|blob|binary|bytes_content|payload|body|text)/i;

/** Guarda de teste/execução: prova que nenhum campo sensível vazou no log. */
export function isSafeDiagnosticPayload(payload: unknown): boolean {
  if (payload === null || typeof payload !== "object") return false;
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (FORBIDDEN_KEY_RE.test(key)) return false;
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) return false;
    if (typeof value === "function") return false;
    if (Array.isArray(value)) {
      if (value.some((v) => typeof v === "object" && v !== null)) return false;
      continue;
    }
    if (typeof value === "object" && value !== null && !isSafeDiagnosticPayload(value)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Inspeção de bytes (container)
// ---------------------------------------------------------------------------

export type AudioContainer = "ogg" | "mp4" | "mp3" | "adts" | "webm" | "wav" | "unknown";

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let out = "";
  for (let i = start; i < Math.min(bytes.length, start + length); i += 1) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Detecção por ASSINATURA (magic bytes) — sem dependência nova, sem decodificar
 * áudio, lendo apenas o cabeçalho.
 */
export function detectAudioContainer(bytes: Uint8Array | null | undefined): AudioContainer {
  if (!bytes || bytes.length < 12) return "unknown";
  if (ascii(bytes, 0, 4) === "OggS") return "ogg";
  if (ascii(bytes, 4, 4) === "ftyp") return "mp4";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WAVE") return "wav";
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  if (ascii(bytes, 0, 3) === "ID3") return "mp3";
  if (bytes[0] === 0xff && (bytes[1] === 0xf1 || bytes[1] === 0xf9)) return "adts";
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return "mp3";
  return "unknown";
}

// ---------------------------------------------------------------------------
// Inspeção de bytes (codec)
// ---------------------------------------------------------------------------

export type AudioCodec = "opus" | "aac" | "vorbis" | "mp3" | "pcm" | "unknown";

export type AudioCodecDetection = {
  container: AudioContainer;
  codec: AudioCodec;
  /** `signature` = prova direta no cabeçalho; `container` = implícito; `none`. */
  confidence: "signature" | "container" | "none";
  /** Marcador ASCII encontrado (para auditoria). Nunca conteúdo de áudio. */
  marker: string | null;
};

function findAscii(bytes: Uint8Array, needle: string, limit: number): number {
  const end = Math.min(bytes.length, limit);
  const first = needle.charCodeAt(0);
  for (let i = 0; i + needle.length <= end; i += 1) {
    if (bytes[i] !== first) continue;
    let match = true;
    for (let j = 1; j < needle.length; j += 1) {
      if (bytes[i + j] !== needle.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

/** Janela de varredura: o `moov`/`stsd` do MP4 e o header do Ogg cabem aqui. */
const CODEC_SCAN_BYTES = 65_536;

/**
 * Codec REAL a partir de marcadores padronizados do container:
 *   - OGG : `OpusHead` (Opus) / `vorbis` (Vorbis) na primeira página;
 *   - MP4 : nome do sample entry no `stsd` → `mp4a` (AAC) ou `Opus` (Opus);
 *   - WebM: `A_OPUS` / `A_VORBIS` no Tracks;
 *   - ADTS/MP3/WAV: codec implícito no container.
 *
 * LIMITAÇÃO ACEITA: se o marcador não estiver na janela varrida, devolvemos
 * `unknown` com confidence `none`. NÃO adivinhamos por heurística e NÃO usamos
 * ffmpeg (proibido nesta fase).
 */
export function detectAudioCodec(bytes: Uint8Array | null | undefined): AudioCodecDetection {
  const container = detectAudioContainer(bytes);
  if (!bytes || bytes.length === 0) {
    return { container, codec: "unknown", confidence: "none", marker: null };
  }

  const has = (needle: string) => findAscii(bytes, needle, CODEC_SCAN_BYTES) >= 0;

  switch (container) {
    case "ogg":
      if (has("OpusHead")) return { container, codec: "opus", confidence: "signature", marker: "OpusHead" };
      if (has("vorbis")) return { container, codec: "vorbis", confidence: "signature", marker: "vorbis" };
      return { container, codec: "unknown", confidence: "none", marker: null };
    case "mp4":
      // `Opus` como sample entry só existe em MP4 com Opus (caso do Chromium).
      if (has("Opus") || has("dOps"))
        return { container, codec: "opus", confidence: "signature", marker: "Opus/dOps" };
      if (has("mp4a") || has("esds"))
        return { container, codec: "aac", confidence: "signature", marker: "mp4a/esds" };
      return { container, codec: "unknown", confidence: "none", marker: null };
    case "webm":
      if (has("A_OPUS")) return { container, codec: "opus", confidence: "signature", marker: "A_OPUS" };
      if (has("A_VORBIS"))
        return { container, codec: "vorbis", confidence: "signature", marker: "A_VORBIS" };
      return { container, codec: "unknown", confidence: "none", marker: null };
    case "adts":
      return { container, codec: "aac", confidence: "container", marker: "adts_syncword" };
    case "mp3":
      return { container, codec: "mp3", confidence: "container", marker: "mpeg_frame" };
    case "wav":
      return { container, codec: "pcm", confidence: "container", marker: "RIFF/WAVE" };
    default:
      return { container, codec: "unknown", confidence: "none", marker: null };
  }
}

/**
 * Combinação container+codec ENTREGÁVEL pela Meta, segundo a evidência da
 * F10.4.3.2. Aqui é usado APENAS para rotular o log — não bloqueia envio.
 */
export function describeDeliverability(detection: AudioCodecDetection): string {
  if (detection.container === "ogg" && detection.codec === "opus") return "expected_ok";
  if (detection.container === "mp4" && detection.codec === "aac") return "expected_ok";
  if (detection.container === "mp4" && detection.codec === "opus") return "expected_reject_131053";
  if (detection.codec === "unknown") return "undetermined";
  return "unverified";
}

// ---------------------------------------------------------------------------
// F10.4.3.5 — estrutura ISO BMFF (DIAGNÓSTICO SOMENTE)
// ---------------------------------------------------------------------------

export type Mp4Class = "classic_mp4" | "fragmented_mp4" | "unknown_mp4" | "not_mp4";

export type Mp4Box = { type: string; offset: number; size: number };

export type Mp4Structure = {
  isMp4: boolean;
  majorBrand: string | null;
  minorVersion: number | null;
  compatibleBrands: string[];
  /** Boxes de topo + os filhos relevantes do `moov`, na ordem encontrada. */
  boxes: Mp4Box[];
  moovOffset: number | null;
  mdatOffset: number | null;
  hasMoof: boolean;
  hasMvex: boolean;
  hasMvhd: boolean;
  moovBeforeMdat: boolean | null;
  timescale: number | null;
  durationUnits: number | null;
  mp4Class: Mp4Class;
};

const MP4_SCAN_LIMIT = 1_000_000;
const MP4_CONTAINER_BOXES = new Set([
  "moov",
  "trak",
  "mdia",
  "minf",
  "stbl",
  "stsd",
  "mvex",
  "edts",
  "moof",
  "traf",
]);

function u32(bytes: Uint8Array, at: number): number {
  if (at + 4 > bytes.length) return 0;
  return (
    ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
  );
}

/**
 * Varredura DEFENSIVA de boxes ISO BMFF: só lê cabeçalhos (size + type), nunca
 * amostras de áudio, nunca devolve bytes. Para na primeira inconsistência.
 */
export function readMp4Boxes(
  bytes: Uint8Array | null | undefined,
  start = 0,
  end?: number,
  depth = 0,
): Mp4Box[] {
  if (!bytes || bytes.length < 8) return [];
  const limit = Math.min(end ?? bytes.length, bytes.length, MP4_SCAN_LIMIT);
  const out: Mp4Box[] = [];
  let off = start;
  let guard = 0;
  while (off + 8 <= limit && guard < 512) {
    guard += 1;
    let size = u32(bytes, off);
    let header = 8;
    const type = ascii(bytes, off + 4, 4);
    if (!/^[\x20-\x7e]{4}$/.test(type)) break;
    if (size === 1) {
      // 64-bit largesize: só aceitamos a parte baixa (arquivos < 4GB).
      if (u32(bytes, off + 8) !== 0) break;
      size = u32(bytes, off + 12);
      header = 16;
    } else if (size === 0) {
      size = limit - off;
    }
    if (size < header || off + size > limit + 8) break;
    out.push({ type, offset: off, size });
    if (depth < 6 && MP4_CONTAINER_BOXES.has(type)) {
      // `stsd` tem 8 bytes de version/flags+entry_count antes das sample entries.
      const inner = off + header + (type === "stsd" ? 8 : 0);
      out.push(...readMp4Boxes(bytes, inner, Math.min(off + size, limit), depth + 1));
    }
    off += size;
  }
  return out;
}

/** Classificação estrutural — NUNCA usa filename nem MIME. */
export function classifyMp4(boxes: Mp4Box[]): Mp4Class {
  const has = (t: string) => boxes.some((b) => b.type === t);
  if (!has("ftyp") && !has("moov")) return "not_mp4";
  if (has("moof") || has("mvex")) return "fragmented_mp4";
  if (has("moov") && has("mdat")) return "classic_mp4";
  return "unknown_mp4";
}

/**
 * Leitura estrutural completa usada no log `server_received`. Só metadados.
 */
export function inspectMp4Structure(bytes: Uint8Array | null | undefined): Mp4Structure {
  const empty: Mp4Structure = {
    isMp4: false,
    majorBrand: null,
    minorVersion: null,
    compatibleBrands: [],
    boxes: [],
    moovOffset: null,
    mdatOffset: null,
    hasMoof: false,
    hasMvex: false,
    hasMvhd: false,
    moovBeforeMdat: null,
    timescale: null,
    durationUnits: null,
    mp4Class: "not_mp4",
  };
  if (detectAudioContainer(bytes) !== "mp4" || !bytes) return empty;

  const boxes = readMp4Boxes(bytes);
  const find = (t: string) => boxes.find((b) => b.type === t) ?? null;
  const ftyp = find("ftyp");
  const moov = find("moov");
  const mdat = find("mdat");
  const mvhd = find("mvhd");

  const compatibleBrands: string[] = [];
  let majorBrand: string | null = null;
  let minorVersion: number | null = null;
  if (ftyp) {
    majorBrand = ascii(bytes, ftyp.offset + 8, 4).trim() || null;
    minorVersion = u32(bytes, ftyp.offset + 12);
    for (let at = ftyp.offset + 16; at + 4 <= ftyp.offset + ftyp.size; at += 4) {
      const brand = ascii(bytes, at, 4).trim();
      if (brand) compatibleBrands.push(brand);
    }
  }

  let timescale: number | null = null;
  let durationUnits: number | null = null;
  if (mvhd) {
    const version = bytes[mvhd.offset + 8];
    // v0: [version+flags 4][created 4][modified 4][timescale 4][duration 4]
    // v1: [version+flags 4][created 8][modified 8][timescale 4][duration 8]
    const base = mvhd.offset + 8 + 4 + (version === 1 ? 16 : 8);
    timescale = u32(bytes, base) || null;
    durationUnits = version === 1 ? u32(bytes, base + 8) : u32(bytes, base + 4);
  }

  return {
    isMp4: true,
    majorBrand,
    minorVersion,
    compatibleBrands,
    boxes,
    moovOffset: moov?.offset ?? null,
    mdatOffset: mdat?.offset ?? null,
    hasMoof: boxes.some((b) => b.type === "moof"),
    hasMvex: boxes.some((b) => b.type === "mvex"),
    hasMvhd: Boolean(mvhd),
    moovBeforeMdat: moov && mdat ? moov.offset < mdat.offset : null,
    timescale,
    durationUnits: durationUnits || null,
    mp4Class: classifyMp4(boxes),
  };
}

/** Lista compacta e ordenada de tipos de box para o log (sem offsets). */
export function summarizeMp4Boxes(boxes: Mp4Box[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of boxes) {
    if (seen.has(b.type)) continue;
    seen.add(b.type);
    out.push(b.type);
  }
  return out;
}



// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

export type AudioDiagnosticLog = {
  diagnosticId: string;
  stage: "client_recorded" | "server_received" | "meta_uploaded" | "meta_sent" | "meta_failed";
  kind: string;
  requestedMime?: string;
  recorderMime?: string;
  chunkMimes?: string[];
  /**
   * F10.4.3.5: renomeado de `blobMime`/`fileMime` (o termo "blob" é barrado pelo guarda; usamos "stream"). A chave antiga colidia com
   * FORBIDDEN_KEY_RE (`blob`) e o guarda descartava TODO o log `server_received`
   * em silêncio. O guarda continua intacto — só os nomes mudaram.
   */
  recordedStreamMimeType?: string;
  recordedFileMimeType?: string;
  declaredMime?: string;
  filename?: string;
  bytes?: number;
  container?: AudioContainer;
  codec?: AudioCodec;
  codecConfidence?: string;
  codecMarker?: string | null;
  deliverability?: string;
  /** Estrutura ISO BMFF (só MP4): classe, brands e boxes presentes. */
  mp4Class?: Mp4Class;
  mp4MajorBrand?: string | null;
  mp4MinorVersion?: number | null;
  mp4CompatibleBrands?: string[];
  mp4Boxes?: string[];
  mp4MoovOffset?: number | null;
  mp4MdatOffset?: number | null;
  mp4HasMoof?: boolean;
  mp4HasMvex?: boolean;
  mp4MoovBeforeMdat?: boolean | null;
  mp4Timescale?: number | null;
  mp4DurationUnits?: number | null;
  /** F10.4.3.6 — normalização server-side (remux fMP4 → MP4 clássico). */
  normalized?: boolean;
  normalizeReason?: string;
  sourceBytes?: number;
  sourceMp4Class?: string | null;
  sourceHasMoof?: boolean | null;
  /**
   * F10.4.3.8 — trilha origem → arquivo final do remux de container
   * (WebM/Opus → Ogg/Opus). Só metadados escalares; nunca binário.
   */
  audioSource?: string;
  sourceContainer?: AudioContainer | null;
  sourceCodec?: AudioCodec | null;
  finalContainer?: AudioContainer | null;
  finalCodec?: AudioCodec | null;
  finalBytes?: number;
  normalizationType?: string;
  voice?: boolean;
  voiceReason?: string;
  durationSeconds?: number | null;
  packets?: number | null;

  mediaId?: string | null;
  waMessageId?: string | null;
  httpStatus?: number | null;
  metaCode?: number | null;
  metaType?: string | null;
};


/** Emite o log só com metadados; recusa qualquer payload não sanitizado. */
export function logAudioDiagnostic(
  entry: AudioDiagnosticLog,
  sink: (tag: string, payload: unknown) => void = (tag, payload) => console.info(tag, payload),
): boolean {
  if (!isSafeDiagnosticPayload(entry)) return false;
  sink(AUDIO_DIAGNOSTIC_TAG, entry);
  return true;
}

// ---------------------------------------------------------------------------
// Webhook (status da Meta)
// ---------------------------------------------------------------------------

export type RawMetaStatusError = {
  code?: unknown;
  title?: unknown;
  message?: unknown;
  href?: unknown;
  details?: unknown;
  error_subcode?: unknown;
  error_data?: { details?: unknown } | unknown;
  fbtrace_id?: unknown;
};

export type SanitizedMetaStatusError = {
  code: number | null;
  title: string | null;
  message: string | null;
  details: string | null;
  href: string | null;
  errorSubcode: number | null;
  fbtraceId: string | null;
};

function textField(value: unknown, max = 300): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v ? v.slice(0, max) : null;
}

function numField(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Achata o erro do webhook em metadados técnicos. Textos da Meta são
 * truncados; nada do conteúdo da conversa entra aqui.
 */
export function sanitizeMetaStatusError(raw: RawMetaStatusError | null | undefined): SanitizedMetaStatusError {
  const data = (raw?.error_data ?? null) as { details?: unknown } | null;
  return {
    code: numField(raw?.code),
    title: textField(raw?.title, 200),
    message: textField(raw?.message, 300),
    details: textField(data?.details ?? raw?.details, 300),
    href: textField(raw?.href, 200),
    errorSubcode: numField(raw?.error_subcode),
    fbtraceId: textField(raw?.fbtrace_id, 60),
  };
}

export type MetaStatusDiagnosticLog = {
  correlation: string | null;
  waMessageId: string | null;
  status: string | null;
  errors: SanitizedMetaStatusError[];
};

export function buildMetaStatusDiagnostic(input: {
  waMessageId?: unknown;
  status?: unknown;
  errors?: RawMetaStatusError[] | null;
}): MetaStatusDiagnosticLog {
  return {
    correlation: maskId(input.waMessageId),
    waMessageId: maskId(input.waMessageId),
    status: textField(input.status, 30),
    errors: (input.errors ?? []).slice(0, 5).map(sanitizeMetaStatusError),
  };
}

/** Só logamos status de falha: é a única tentativa que interessa diagnosticar. */
export function logMetaStatusDiagnostic(
  entry: MetaStatusDiagnosticLog,
  sink: (tag: string, payload: unknown) => void = (tag, payload) => console.error(tag, payload),
): boolean {
  const flat = { ...entry, errors: entry.errors.map((e) => JSON.stringify(e)) };
  if (!isSafeDiagnosticPayload(flat)) return false;
  sink(META_STATUS_DIAGNOSTIC_TAG, entry);
  return true;
}
