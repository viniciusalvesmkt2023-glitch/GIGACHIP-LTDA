// Trazido do EngajaHub (mesmo dono) — D48. Puro: sem rede, sem banco.
/**
 * F10.4.3.7 — Decisão PURA de "mensagem de voz nativa" (PTT) x "áudio comum".
 *
 * EVIDÊNCIA OFICIAL (WhatsApp Cloud API — "Audio messages", atualizado
 * 2026-07-02, Graph v21+/v25):
 *
 *   POST /<PHONE_NUMBER_ID>/messages
 *   { messaging_product:"whatsapp", type:"audio",
 *     audio: { id:"<MEDIA_ID>", voice: true } }
 *
 *   - `audio.voice` (boolean, OPCIONAL) é o ÚNICO campo suportado para indicar
 *     mensagem de voz. Omitir ou `false` = áudio comum. Não existe `ptt`,
 *     `is_voice` nem `voice_message` na Cloud API — não inventar campo.
 *   - "Voice messages require .ogg files encoded with the OPUS codec. If you
 *     send a different file type or a file encoded with a different codec,
 *     voice message transcription will fail."
 *   - Um .ogg/OPUS enviado até como áudio comum já ganha o ícone de microfone;
 *     MP4/AAC (.m4a) é sempre renderizado como ARQUIVO de áudio (ícone de
 *     música + download), porque o cliente WhatsApp decide pelo container.
 *
 * Consequência desta fase: o flag `voice` só é enviado quando os BYTES REAIS
 * (após a normalização da F10.4.3.6) forem OGG/Opus. Em MP4/AAC o flag é
 * OMITIDO — mandar `voice:true` num container não suportado quebraria a
 * entrega já conquistada na F10.4.3.6 (e a transcrição falharia).
 *
 * Client-safe: sem rede, sem banco, sem secret.
 */

/** Origem do binário no pipeline de envio. Vive só na requisição. */
export type AudioSource = "recording" | "library" | "attachment";

export const AUDIO_SOURCES: readonly AudioSource[] = [
  "recording",
  "library",
  "attachment",
] as const;

/** Nunca confia no cliente: valor desconhecido cai em `attachment` (áudio comum). */
export function parseAudioSource(raw: unknown): AudioSource {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return (AUDIO_SOURCES as readonly string[]).includes(value)
    ? (value as AudioSource)
    : "attachment";
}

export type VoiceNoteDecisionReason =
  | "not_audio"
  | "source_not_recording"
  | "container_not_ogg_opus"
  | "ogg_opus_recording";

export type VoiceNoteDecision = { voice: boolean; reason: VoiceNoteDecisionReason };

/**
 * `voice: true` somente para gravação de microfone cujo arquivo final seja
 * OGG/Opus. Qualquer outra combinação → áudio comum (flag omitido).
 */
export function resolveVoiceNoteFlag(input: {
  kind: string;
  audioSource: AudioSource;
  container?: string | null;
  codec?: string | null;
}): VoiceNoteDecision {
  if (input.kind !== "audio") return { voice: false, reason: "not_audio" };
  if (input.audioSource !== "recording") {
    return { voice: false, reason: "source_not_recording" };
  }
  const container = (input.container ?? "").toLowerCase();
  const codec = (input.codec ?? "").toLowerCase();
  if (container === "ogg" && codec === "opus") {
    return { voice: true, reason: "ogg_opus_recording" };
  }
  return { voice: false, reason: "container_not_ogg_opus" };
}
