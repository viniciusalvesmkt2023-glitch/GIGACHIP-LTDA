// Trazido do EngajaHub (mesmo dono) — D48. Puro: sem rede, sem banco.
/**
 * F10.4.3 — Núcleo PURO da gravação manual de áudio (botão 🎙️).
 *
 * Client-safe: nenhuma rede, nenhum banco, nenhum secret, nenhuma referência a
 * MediaRecorder concreto (só a função `isTypeSupported` injetada). Tudo que é
 * decisão — MIME final, limite de tamanho, limite de duração, mensagens de
 * erro, máquina de estados — vive aqui e é testável.
 *
 * A AUTORIDADE de formato e tamanho continua sendo `library-send.ts`
 * (META_MIME_ALLOW / META_MAX_BYTES). Este módulo NÃO inventa limites: ele
 * apenas escolhe, entre o que o navegador consegue gravar, um container que a
 * Meta já aceita no pipeline atual. Nenhuma transcodificação é feita.
 */
import { META_MAX_BYTES, META_MIME_ALLOW, metaCaptionAllowed } from "./meta-media";
import { sanitizeFilename } from "./meta-media";
import type { ChatWindowState } from "./meta-media";

// ---------------------------------------------------------------------------
// Formato
// ---------------------------------------------------------------------------

/**
 * Ordem de preferência de CAPTURA (o que o MediaRecorder vai gravar).
 *
 * F10.4.3.9 — dois conceitos DISTINTOS, nunca misturados:
 *
 *   CAPTURA  (`isRecordableVoiceSourceMime`) = o que o navegador pode gravar
 *            porque o pipeline sabe entregar OU normalizar aquele formato.
 *   FINAL    (`isFinalMetaVoiceMime`)        = o que sai para a Meta.
 *
 * Preferência:
 *   1. audio/ogg;codecs=opus     → Firefox: já é o formato final (voz nativa);
 *   2. audio/webm;codecs=opus    → Chrome/Edge: remux server-side → Ogg/Opus;
 *   3. audio/webm                → Chrome/Edge sem `codecs=`: o container só
 *      carrega Opus na prática; o MIME REAL do recorder é reauditado e o
 *      bitstream é validado no servidor antes de qualquer chamada à Meta;
 *   4. audio/mp4 com AAC         → Safari e Chrome com AAC (fallback F10.4.3.6);
 *   5. audio/mpeg / audio/aac    → raros, aceitos se o navegador oferecer.
 *
 * WebM NUNCA é enviado à Meta: ele só existe como formato de captura.
 */
export const AUDIO_MIME_CANDIDATES: readonly string[] = [
  "audio/ogg;codecs=opus",
  // F10.4.3.8/9 — WebM/Opus é gravável no Chrome/Edge e é REMUXADO no servidor
  // (container apenas) para Ogg/Opus, que habilita a mensagem de voz nativa.
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4;codecs=aac",
  "audio/aac",
  "audio/mpeg",
] as const;



/** Container puro, sem parâmetros de codec. */
export function baseAudioMime(mime: unknown): string {
  return typeof mime === "string" ? mime.split(";")[0].trim().toLowerCase() : "";
}

/** `codecs=` declarado no MIME (minúsculo, sem aspas). "" quando ausente. */
export function audioCodecsParam(mime: unknown): string {
  if (typeof mime !== "string") return "";
  const match = /codecs\s*=\s*"?([^";]+)"?/i.exec(mime);
  return match ? match[1].trim().toLowerCase() : "";
}

/** O container é aceito pela Meta no pipeline atual? */
export function isMetaAudioMime(mime: unknown): boolean {
  const base = baseAudioMime(mime);
  if (!base) return false;
  return META_MIME_ALLOW.audio.some((re) => re.test(base));
}

/**
 * O ARQUIVO REALMENTE PRODUZIDO é entregável pela Meta?
 * Regras por container (causa raiz do 131053):
 *   - audio/ogg  → só Opus (WhatsApp voice note);
 *   - audio/mp4  → só AAC (`mp4a…`); Opus-em-MP4 é recusado na entrega;
 *   - audio/aac / audio/mpeg → codec implícito no container.
 * MIME sem `codecs=` em container ambíguo (ogg/mp4) é tratado como INCERTO e
 * recusado — preferimos bloquear no browser do que gerar mensagem failed.
 */
export function isDeliverableRecordedMime(mime: unknown): boolean {
  const base = baseAudioMime(mime);
  if (!isMetaAudioMime(base)) return false;
  const codecs = audioCodecsParam(mime);
  switch (base) {
    case "audio/ogg":
      return codecs.includes("opus");
    case "audio/mp4":
      return codecs.includes("mp4a") || codecs.includes("aac");
    case "audio/aac":
    case "audio/mpeg":
    case "audio/amr":
      return true;
    default:
      return false;
  }
}

/**
 * F10.4.3.8/9 — MIME que a Meta NÃO aceita, mas que o servidor converte de
 * container (sem recodificar) antes de qualquer chamada à Meta: WebM/Opus →
 * Ogg/Opus. Só vale para gravação de microfone.
 *
 * `audio/webm` SEM `codecs=` também entra: na prática todo MediaRecorder que
 * grava WebM usa Opus para áudio, e o remux valida o bitstream real (OpusHead
 * na trilha) antes de produzir o Ogg. Se não for Opus, o remux falha em
 * segurança no servidor — nada inválido chega à Meta.
 */
export function isRemuxableRecordedMime(mime: unknown): boolean {
  if (baseAudioMime(mime) !== "audio/webm") return false;
  const codecs = audioCodecsParam(mime);
  return codecs === "" || codecs.includes("opus");
}

/**
 * FORMATO DE CAPTURA: o navegador pode gravar neste MIME?
 * Verdadeiro quando o arquivo é entregável direto à Meta OU quando o servidor
 * sabe normalizá-lo (remux de container). NÃO use isto para decidir o que sai
 * para a Meta — para isso existe `isFinalMetaVoiceMime`.
 */
export function isRecordableVoiceSourceMime(mime: unknown): boolean {
  return isDeliverableRecordedMime(mime) || isRemuxableRecordedMime(mime);
}

/**
 * FORMATO FINAL: este MIME pode ser enviado à Meta como áudio/voz?
 * WebM é sempre `false` aqui — ele só existe como formato de captura.
 */
export function isFinalMetaVoiceMime(mime: unknown): boolean {
  return isDeliverableRecordedMime(mime);
}

/** Alias histórico (F10.4.3.8) de `isRecordableVoiceSourceMime`. */
export function isRecordableAudioMime(mime: unknown): boolean {
  return isRecordableVoiceSourceMime(mime);
}


export type AudioRecordingFormat = {
  recordMime: string;
  sendMime: string;
  extension: string;
  /** Precisa de remux server-side (WebM/Opus → Ogg/Opus). */
  remux: boolean;
};

/** Extensão coerente com o container final. */
export function audioExtensionFor(mime: unknown): string {
  switch (baseAudioMime(mime)) {
    case "audio/ogg":
      return "ogg";
    case "audio/webm":
      return "webm";
    case "audio/mp4":
      return "m4a";
    case "audio/mpeg":
      return "mp3";
    case "audio/aac":
      return "aac";
    default:
      return "bin";
  }
}

/** Formato derivado de um MIME de gravação já validado. */
export function audioFormatFor(recordMime: string): AudioRecordingFormat {
  const sendMime = baseAudioMime(recordMime);
  return {
    recordMime,
    sendMime,
    extension: audioExtensionFor(sendMime),
    remux: isRemuxableRecordedMime(recordMime),
  };
}

/**
 * Escolhe o formato de gravação. `isTypeSupported` vem do MediaRecorder do
 * navegador (injetado para permitir teste). `null` = navegador não grava em
 * nenhum container/codec utilizável pelo pipeline.
 */
export function pickAudioRecordingFormat(
  isTypeSupported: ((mime: string) => boolean) | null | undefined,
): AudioRecordingFormat | null {
  for (const candidate of listAudioRecordingFormats(isTypeSupported)) return candidate;
  return null;
}

/** Todos os candidatos suportados, na ordem de preferência (para fallback). */
export function listAudioRecordingFormats(
  isTypeSupported: ((mime: string) => boolean) | null | undefined,
): AudioRecordingFormat[] {
  if (typeof isTypeSupported !== "function") return [];
  const out: AudioRecordingFormat[] = [];
  const seen = new Set<string>();
  for (const candidate of AUDIO_MIME_CANDIDATES) {
    // F10.4.3.9 — critério de CAPTURA, não de entrega à Meta.
    if (!isRecordableVoiceSourceMime(candidate)) continue;
    if (seen.has(candidate)) continue;
    seen.add(candidate);

    let ok = false;
    try {
      ok = !!isTypeSupported(candidate);
    } catch {
      ok = false;
    }
    if (ok) out.push(audioFormatFor(candidate));
  }
  return out;
}

/**
 * F10.4.3.9 — retrato sanitizado da capacidade de CAPTURA do navegador.
 * Só metadados de formato (nada de áudio, nada de identificadores): serve para
 * explicar em log por que a gravação foi liberada ou bloqueada num teste real.
 */
export function describeAudioCaptureSupport(
  isTypeSupported: ((mime: string) => boolean) | null | undefined,
): {
  support: Record<string, boolean>;
  captureCandidates: string[];
  chosen: string | null;
  needsRemux: boolean;
} {
  const support: Record<string, boolean> = {};
  for (const candidate of AUDIO_MIME_CANDIDATES) {
    let ok = false;
    try {
      ok = typeof isTypeSupported === "function" && !!isTypeSupported(candidate);
    } catch {
      ok = false;
    }
    support[candidate] = ok;
  }
  const candidates = listAudioRecordingFormats(isTypeSupported);
  return {
    support,
    captureCandidates: candidates.map((c) => c.recordMime),
    chosen: candidates[0]?.recordMime ?? null,
    needsRemux: !!candidates[0]?.remux,
  };
}




// ---------------------------------------------------------------------------
// Limites
// ---------------------------------------------------------------------------

/** Mesmo limite de bytes já aplicado ao áudio da Biblioteca. */
export const AUDIO_MAX_BYTES = META_MAX_BYTES.audio;

/** Bitrate pedido ao MediaRecorder — voz, mono, econômico. */
export const AUDIO_BITS_PER_SECOND = 32_000;

/**
 * Limite de duração DERIVADO do limite de bytes (nada inventado):
 * bytes/s = bits/s ÷ 8, com margem de segurança de 50% para overhead de
 * container e variação de bitrate.
 */
export function audioSecondsForByteLimit(
  bitsPerSecond: number = AUDIO_BITS_PER_SECOND,
  maxBytes: number = AUDIO_MAX_BYTES,
): number {
  const bytesPerSecond = Math.max(1, bitsPerSecond / 8);
  return Math.max(1, Math.floor((maxBytes / bytesPerSecond) * 0.5));
}

/**
 * Teto prático de UI: 10 minutos. É MENOR que o limite derivado dos bytes
 * (≈ 34 min a 32 kbps), então o corte real continua sendo o tamanho.
 */
export const AUDIO_UI_MAX_SECONDS = 600;

export const AUDIO_RECORD_MAX_SECONDS = Math.min(
  AUDIO_UI_MAX_SECONDS,
  audioSecondsForByteLimit(),
);

// ---------------------------------------------------------------------------
// Mensagens
// ---------------------------------------------------------------------------

export type AudioBlockReason =
  | "unsupported_browser"
  | "unsupported_format"
  | "insecure_context"
  | "permission_denied"
  | "device_unavailable"
  | "empty_recording"
  | "too_large"
  | "window_closed"
  | "generic";

export const AUDIO_MESSAGES: Record<AudioBlockReason, string> = {
  unsupported_browser: "Este navegador não permite gravar áudio. Tente pelo Chrome ou Safari.",
  unsupported_format:
    "Este navegador não grava áudio em um formato aceito pelo WhatsApp. Use o clipe para anexar um arquivo de áudio.",
  insecure_context: "A gravação de áudio só funciona em conexão segura (https).",
  permission_denied: "Permita o acesso ao microfone para gravar áudio.",
  device_unavailable: "Não foi possível acessar o microfone.",
  empty_recording: "A gravação ficou vazia. Tente novamente.",
  too_large: "Áudio maior do que o limite aceito pelo WhatsApp.",
  window_closed:
    "A janela de atendimento de 24 horas está encerrada. Envie um template aprovado para reabrir o atendimento.",
  generic: "Não foi possível enviar o áudio. Tente novamente.",
};

/** Erro cru de `getUserMedia` → motivo amigável. Nunca vaza texto técnico. */
export function describeMicError(error: unknown): AudioBlockReason {
  const name =
    typeof error === "string" ? error : ((error as { name?: string } | null)?.name ?? "");
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "permission_denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "NotReadableError":
    case "TrackStartError":
    case "OverconstrainedError":
      return "device_unavailable";
    default:
      return "device_unavailable";
  }
}

// ---------------------------------------------------------------------------
// Máquina de estados (apenas client-side)
// ---------------------------------------------------------------------------

export type AudioRecorderState =
  | "idle"
  | "requesting_permission"
  | "recording"
  | "preview"
  | "sending"
  | "error";

export type AudioRecorderEvent =
  | "press_mic"
  | "permission_granted"
  | "permission_failed"
  | "stop"
  | "cancel"
  | "send"
  | "send_ok"
  | "send_failed"
  | "reset";

/** Transições permitidas. Qualquer outra combinação mantém o estado atual. */
export function nextAudioState(
  state: AudioRecorderState,
  event: AudioRecorderEvent,
): AudioRecorderState {
  if (event === "cancel" || event === "reset") return "idle";
  switch (state) {
    case "idle":
    case "error":
      return event === "press_mic" ? "requesting_permission" : state;
    case "requesting_permission":
      if (event === "permission_granted") return "recording";
      if (event === "permission_failed") return "error";
      return state;
    case "recording":
      return event === "stop" ? "preview" : state;
    case "preview":
      return event === "send" ? "sending" : state;
    case "sending":
      if (event === "send_ok") return "idle";
      if (event === "send_failed") return "preview";
      return state;
    default:
      return state;
  }
}

export function isRecordingState(state: AudioRecorderState): boolean {
  return state === "recording";
}

// ---------------------------------------------------------------------------
// Blob final
// ---------------------------------------------------------------------------

/** `00:07`, `01:12` — apenas visual. */
export function formatRecordingClock(seconds: unknown): string {
  const total = Math.max(0, Math.floor(typeof seconds === "number" ? seconds : 0));
  const mm = String(Math.floor(total / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** `audio-2026-07-30-145500.ogg` — sanitizado; o nome nunca autoriza nada. */
export function buildVoiceNoteFilename(mime: unknown, at: Date = new Date()): string {
  const stamp =
    `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}` +
    `-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
  return sanitizeFilename(`audio-${stamp}.${audioExtensionFor(mime)}`);
}

export type VoiceNotePlan = {
  kind: "audio";
  mimeType: string;
  filename: string;
  size: number;
  captionAllowed: false;
};

export type VoiceNoteVerdict =
  | { ok: true; plan: VoiceNotePlan }
  | { ok: false; reason: AudioBlockReason; message: string };

function denyVoiceNote(reason: AudioBlockReason): VoiceNoteVerdict {
  return { ok: false, reason, message: AUDIO_MESSAGES[reason] };
}

/**
 * Validação usada no browser (feedback imediato) E no servidor (autoridade
 * final) — mesmos limites, mesmas mensagens. O MIME reportado é a única fonte
 * de tipo; o filename nunca decide nada.
 *
 * F10.4.3.8 — `allowRemux` só é ligado para GRAVAÇÃO de microfone: aí o
 * container WebM/Opus é aceito na ENTRADA porque será convertido para Ogg/Opus
 * antes de qualquer chamada à Meta. Biblioteca e anexo continuam restritos aos
 * containers que a Meta aceita.
 */
export function validateVoiceNote(input: {
  mimeType: unknown;
  size: unknown;
  filename?: unknown;
  now?: Date;
  allowRemux?: boolean;
}): VoiceNoteVerdict {
  const accepted = input.allowRemux
    ? isMetaAudioMime(input.mimeType) || isRemuxableRecordedMime(input.mimeType)
    : isMetaAudioMime(input.mimeType);
  if (!accepted) return denyVoiceNote("unsupported_format");


  const size = typeof input.size === "number" ? input.size : Number(input.size);
  if (!Number.isFinite(size) || size <= 0) return denyVoiceNote("empty_recording");
  if (size > AUDIO_MAX_BYTES) return denyVoiceNote("too_large");

  const mimeType = baseAudioMime(input.mimeType);
  const filename =
    typeof input.filename === "string" && input.filename.trim()
      ? sanitizeFilename(input.filename)
      : buildVoiceNoteFilename(mimeType, input.now ?? new Date());

  return {
    ok: true,
    plan: { kind: "audio", mimeType, filename, size, captionAllowed: false },
  };
}

/** Áudio NUNCA leva legenda — o contrato da Meta já proíbe. */
export const AUDIO_CAPTION_ALLOWED = metaCaptionAllowed("audio");

/** Janela de 24h: mesmo critério do texto e do anexo manual. */
export function canSendVoiceNote(params: {
  windowState: ChatWindowState;
  hasRecording: boolean;
  busy?: boolean;
}): boolean {
  if (!params.hasRecording || params.busy) return false;
  return (
    !!params.windowState && params.windowState !== "closed" && params.windowState !== "unknown"
  );
}
