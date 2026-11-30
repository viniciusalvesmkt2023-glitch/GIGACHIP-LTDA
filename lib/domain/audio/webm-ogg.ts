// Trazido do EngajaHub (mesmo dono) — D48. Puro: sem rede, sem banco.
/**
 * F10.4.3.8 — REMUX WebM/Opus → Ogg/Opus (container only, sem transcodificar).
 *
 * PROVA que motivou esta fase (auditoria em Chromium real, headless):
 *   MediaRecorder.isTypeSupported("audio/webm;codecs=opus") === true
 *   rec.mimeType                                            === "audio/webm;codecs=opus"
 *   magic bytes                                             === 1a 45 df a3 (EBML)
 *   Tracks/TrackEntry/CodecID                               === "A_OPUS"
 *   CodecPrivate                                            === "OpusHead…"
 *
 * A Meta exige `.ogg` + OPUS para renderizar/transcrever MENSAGEM DE VOZ
 * NATIVA (`audio.voice = true`). O Chrome não grava Ogg. Então trocamos APENAS
 * o container: os pacotes Opus extraídos do WebM são escritos BIT A BIT dentro
 * de páginas Ogg. Nenhuma recodificação, nenhum ffmpeg, nenhum binário nativo,
 * nenhum filesystem — roda no runtime serverless e é 100% testável.
 *
 * Client-safe/PURO: sem rede, sem banco, sem secret, sem I/O.
 */

// ---------------------------------------------------------------------------
// Limites defensivos (arquivo hostil/corrompido nunca vira loop nem OOM)
// ---------------------------------------------------------------------------

export const WEBM_OGG_LIMITS = {
  /** Teto de pacotes Opus (20 ms → ~55 min). */
  maxPackets: 200_000,
  /** Duração máxima processável, em segundos. */
  maxSeconds: 3_600,
  /** Tamanho máximo de entrada (o teto real é o META_MAX_BYTES.audio). */
  maxInputBytes: 32 * 1024 * 1024,
  /** Orçamento de CPU do remux. */
  timeoutMs: 5_000,
  /** Guarda contra árvore EBML patológica. */
  maxElements: 2_000_000,
} as const;

export type WebmOggFailure =
  | "empty"
  | "not_webm"
  | "input_too_large"
  | "invalid_ebml"
  | "no_audio_track"
  | "codec_not_opus"
  | "missing_opus_head"
  | "multiple_audio_tracks"
  | "no_packets"
  | "too_many_packets"
  | "too_long"
  | "unsupported_lacing"
  | "timeout"
  | "parse_error";

// ---------------------------------------------------------------------------
// EBML mínimo
// ---------------------------------------------------------------------------

const ID_SEGMENT = 0x18538067;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_NUMBER = 0xd7;
const ID_TRACK_TYPE = 0x83;
const ID_CODEC_ID = 0x86;
const ID_CODEC_PRIVATE = 0x63a2;
const ID_CLUSTER = 0x1f43b675;
const ID_SIMPLE_BLOCK = 0xa3;
const ID_BLOCK_GROUP = 0xa0;
const ID_BLOCK = 0xa1;

/** Containers que precisamos descer para achar Tracks/Clusters. */
const EBML_CONTAINERS = new Set<number>([ID_SEGMENT, ID_TRACKS, ID_TRACK_ENTRY, ID_CLUSTER, ID_BLOCK_GROUP]);

const LATIN1 = new TextDecoder("latin1");

export function isWebmBytes(bytes: Uint8Array | null | undefined): boolean {
  return (
    !!bytes &&
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  );
}

type Vint = { value: number; length: number };

/** Id de elemento: mantém os bits marcadores (é assim que os IDs são escritos). */
function readId(bytes: Uint8Array, at: number): Vint | null {
  if (at >= bytes.length) return null;
  const first = bytes[at];
  if (first === 0) return null;
  let length = 1;
  for (let mask = 0x80; mask && !(first & mask); mask >>= 1) length += 1;
  if (length > 4 || at + length > bytes.length) return null;
  let value = 0;
  for (let i = 0; i < length; i += 1) value = value * 256 + bytes[at + i];
  return { value, length };
}

/** Tamanho de elemento: remove os bits marcadores. `-1` = tamanho desconhecido. */
function readSize(bytes: Uint8Array, at: number): Vint | null {
  if (at >= bytes.length) return null;
  const first = bytes[at];
  if (first === 0) return null;
  let length = 1;
  for (let mask = 0x80; mask && !(first & mask); mask >>= 1) length += 1;
  if (length > 8 || at + length > bytes.length) return null;
  let value = first & (0xff >> length);
  let unknown = value === (0xff >> length);
  for (let i = 1; i < length; i += 1) {
    const byte = bytes[at + i];
    if (byte !== 0xff) unknown = false;
    value = value * 256 + byte;
  }
  return { value: unknown ? -1 : value, length };
}

function readUint(bytes: Uint8Array, at: number, size: number): number {
  let value = 0;
  for (let i = 0; i < size && at + i < bytes.length; i += 1) value = value * 256 + bytes[at + i];
  return value;
}

export type WebmAudioTrack = {
  trackNumber: number;
  codecId: string;
  codecPrivate: Uint8Array | null;
};

export type WebmScan = {
  ok: true;
  track: WebmAudioTrack;
  /** Pacotes Opus na ordem original, referenciando os bytes de entrada. */
  packets: Uint8Array[];
  audioTracks: number;
};

export type WebmScanResult = WebmScan | { ok: false; reason: WebmOggFailure };

/**
 * Percorre a árvore EBML coletando (a) a TrackEntry de áudio e (b) os frames
 * de Block/SimpleBlock daquela trilha, na ordem de arquivo. Nenhuma cópia dos
 * pacotes: apenas `subarray` sobre o buffer original (prova de bit a bit).
 */
export function scanWebmOpus(
  input: Uint8Array,
  options?: { deadlineMs?: number; now?: () => number },
): WebmScanResult {
  if (!input || input.byteLength === 0) return { ok: false, reason: "empty" };
  if (input.byteLength > WEBM_OGG_LIMITS.maxInputBytes) {
    return { ok: false, reason: "input_too_large" };
  }
  if (!isWebmBytes(input)) return { ok: false, reason: "not_webm" };

  const now = options?.now ?? (() => Date.now());
  const budget = options?.deadlineMs ?? WEBM_OGG_LIMITS.timeoutMs;
  const deadline = now() + budget;

  const audioTracks: WebmAudioTrack[] = [];
  const packets: Uint8Array[] = [];
  let elements = 0;
  let lacingUnsupported = false;

  type Frame = { at: number; end: number; parent: number };
  const stack: Frame[] = [{ at: 0, end: input.byteLength, parent: 0 }];

  try {
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.at + 2 > frame.end) {
        stack.pop();
        continue;
      }
      if ((elements & 0xff) === 0 && now() > deadline) return { ok: false, reason: "timeout" };
      elements += 1;
      if (elements > WEBM_OGG_LIMITS.maxElements) return { ok: false, reason: "invalid_ebml" };

      const id = readId(input, frame.at);
      if (!id) return { ok: false, reason: "invalid_ebml" };
      const size = readSize(input, frame.at + id.length);
      if (!size) return { ok: false, reason: "invalid_ebml" };

      const dataStart = frame.at + id.length + size.length;
      const dataEnd = size.value < 0 ? frame.end : Math.min(frame.end, dataStart + size.value);
      if (dataStart > frame.end) return { ok: false, reason: "invalid_ebml" };
      frame.at = dataEnd;

      if (id.value === ID_TRACK_ENTRY) {
        // TrackEntry é lida inteira aqui (campos escalares curtos).
        const entry: WebmAudioTrack & { trackType: number } = {
          trackNumber: 0,
          codecId: "",
          codecPrivate: null,
          trackType: 0,
        };
        let cursor = dataStart;
        while (cursor + 2 <= dataEnd) {
          const cid = readId(input, cursor);
          if (!cid) break;
          const csize = readSize(input, cursor + cid.length);
          if (!csize) break;
          const cData = cursor + cid.length + csize.length;
          const cEnd = csize.value < 0 ? dataEnd : Math.min(dataEnd, cData + csize.value);
          switch (cid.value) {
            case ID_TRACK_NUMBER:
              entry.trackNumber = readUint(input, cData, cEnd - cData);
              break;
            case ID_TRACK_TYPE:
              entry.trackType = readUint(input, cData, cEnd - cData);
              break;
            case ID_CODEC_ID:
              entry.codecId = LATIN1.decode(input.subarray(cData, cEnd)).replace(/\0+$/, "");
              break;
            case ID_CODEC_PRIVATE:
              entry.codecPrivate = input.subarray(cData, cEnd);
              break;
            default:
              break;
          }
          cursor = cEnd;
        }
        // trackType 2 = áudio (o Chromium também respeita isso).
        if (entry.trackType === 2 || /^A_/.test(entry.codecId)) {
          audioTracks.push({
            trackNumber: entry.trackNumber,
            codecId: entry.codecId,
            codecPrivate: entry.codecPrivate,
          });
        }
        continue;
      }

      if (id.value === ID_SIMPLE_BLOCK || id.value === ID_BLOCK) {
        const track = audioTracks[0];
        if (!track) continue;
        const blockTrack = readSize(input, dataStart);
        if (!blockTrack) return { ok: false, reason: "invalid_ebml" };
        if (blockTrack.value !== track.trackNumber) continue;
        let cursor = dataStart + blockTrack.length + 2; // + timestamp int16
        if (cursor >= dataEnd) continue;
        const flags = input[cursor];
        cursor += 1;
        const lacing = (flags >> 1) & 0x03;
        if (lacing === 0) {
          if (cursor < dataEnd) packets.push(input.subarray(cursor, dataEnd));
        } else if (lacing === 2) {
          // fixed-size lacing
          const count = input[cursor] + 1;
          cursor += 1;
          const total = dataEnd - cursor;
          if (count <= 0 || total <= 0 || total % count !== 0) {
            return { ok: false, reason: "invalid_ebml" };
          }
          const each = total / count;
          for (let i = 0; i < count; i += 1) {
            packets.push(input.subarray(cursor + i * each, cursor + (i + 1) * each));
          }
        } else if (lacing === 1) {
          // Xiph lacing
          const count = input[cursor] + 1;
          cursor += 1;
          const sizes: number[] = [];
          for (let i = 0; i < count - 1; i += 1) {
            let value = 0;
            for (;;) {
              if (cursor >= dataEnd) return { ok: false, reason: "invalid_ebml" };
              const byte = input[cursor];
              cursor += 1;
              value += byte;
              if (byte !== 0xff) break;
            }
            sizes.push(value);
          }
          for (const each of sizes) {
            if (cursor + each > dataEnd) return { ok: false, reason: "invalid_ebml" };
            packets.push(input.subarray(cursor, cursor + each));
            cursor += each;
          }
          if (cursor < dataEnd) packets.push(input.subarray(cursor, dataEnd));
        } else {
          // EBML lacing: não produzido pelo MediaRecorder; falhamos em segurança.
          lacingUnsupported = true;
          break;
        }
        if (packets.length > WEBM_OGG_LIMITS.maxPackets) {
          return { ok: false, reason: "too_many_packets" };
        }
        continue;
      }

      if (EBML_CONTAINERS.has(id.value) && dataEnd > dataStart) {
        stack.push({ at: dataStart, end: dataEnd, parent: id.value });
      }
    }
  } catch {
    return { ok: false, reason: "parse_error" };
  }

  if (lacingUnsupported) return { ok: false, reason: "unsupported_lacing" };
  if (!audioTracks.length) return { ok: false, reason: "no_audio_track" };
  if (audioTracks.length > 1) return { ok: false, reason: "multiple_audio_tracks" };
  const track = audioTracks[0];
  if (track.codecId !== "A_OPUS") return { ok: false, reason: "codec_not_opus" };
  if (!track.codecPrivate || track.codecPrivate.byteLength < 19) {
    return { ok: false, reason: "missing_opus_head" };
  }
  if (LATIN1.decode(track.codecPrivate.subarray(0, 8)) !== "OpusHead") {
    return { ok: false, reason: "missing_opus_head" };
  }
  if (!packets.length) return { ok: false, reason: "no_packets" };

  return { ok: true, track, packets, audioTracks: audioTracks.length };
}

// ---------------------------------------------------------------------------
// Duração dos pacotes Opus (RFC 6716 §3.1) — usada no granule position
// ---------------------------------------------------------------------------

/** Amostras a 48 kHz por frame, por `config` do TOC. */
const OPUS_FRAME_SAMPLES: readonly number[] = [
  // 0-11: SILK/hybrid — 10, 20, 40, 60 ms
  480, 960, 1920, 2880, 480, 960, 1920, 2880, 480, 960, 1920, 2880,
  // 12-15: hybrid — 10, 20 ms
  480, 960, 480, 960,
  // 16-31: CELT — 2.5, 5, 10, 20 ms
  120, 240, 480, 960, 120, 240, 480, 960, 120, 240, 480, 960, 120, 240, 480, 960,
];

/** Amostras a 48 kHz de UM pacote Opus. 0 = pacote inválido. */
export function opusPacketSamples(packet: Uint8Array | null | undefined): number {
  if (!packet || packet.byteLength < 1) return 0;
  const toc = packet[0];
  const perFrame = OPUS_FRAME_SAMPLES[toc >> 3] ?? 0;
  if (!perFrame) return 0;
  const code = toc & 0x03;
  let frames = 1;
  if (code === 1 || code === 2) frames = 2;
  else if (code === 3) {
    if (packet.byteLength < 2) return 0;
    frames = packet[1] & 0x3f;
  }
  if (frames <= 0 || frames > 48) return 0;
  return perFrame * frames;
}

// ---------------------------------------------------------------------------
// Escrita Ogg
// ---------------------------------------------------------------------------

const OGG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i << 24;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 0x80000000 ? ((value << 1) ^ 0x04c11db7) >>> 0 : (value << 1) >>> 0;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

/** CRC-32 do Ogg: poly 0x04c11db7, sem reflexão, init 0, sem xor final. */
export function oggCrc32(bytes: Uint8Array): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = ((crc << 8) ^ OGG_CRC_TABLE[((crc >>> 24) ^ bytes[i]) & 0xff]) >>> 0;
  }
  return crc >>> 0;
}

export type OggPageInput = {
  /** 0x02 = BOS, 0x04 = EOS, 0x01 = continuação. */
  headerType: number;
  granulePosition: number;
  serial: number;
  sequence: number;
  /** Pacotes COMPLETOS da página (lacing derivado dos tamanhos). */
  packets: Uint8Array[];
};

/** Monta UMA página Ogg válida (lacing + CRC calculados aqui). */
export function buildOggPage(input: OggPageInput): Uint8Array {
  const lacing: number[] = [];
  for (const packet of input.packets) {
    let remaining = packet.byteLength;
    while (remaining >= 255) {
      lacing.push(255);
      remaining -= 255;
    }
    lacing.push(remaining);
  }
  if (lacing.length > 255) throw new Error("ogg_page_overflow");

  const bodyLength = input.packets.reduce((total, p) => total + p.byteLength, 0);
  const page = new Uint8Array(27 + lacing.length + bodyLength);
  const view = new DataView(page.buffer);

  page[0] = 0x4f; // O
  page[1] = 0x67; // g
  page[2] = 0x67; // g
  page[3] = 0x53; // S
  page[4] = 0x00; // version
  page[5] = input.headerType & 0xff;
  // granule position: int64 little-endian.
  view.setBigInt64(6, BigInt(Math.max(0, Math.floor(input.granulePosition))), true);
  view.setUint32(14, input.serial >>> 0, true);
  view.setUint32(18, input.sequence >>> 0, true);
  view.setUint32(22, 0, true); // CRC placeholder
  page[26] = lacing.length;
  page.set(lacing, 27);
  let offset = 27 + lacing.length;
  for (const packet of input.packets) {
    page.set(packet, offset);
    offset += packet.byteLength;
  }
  view.setUint32(22, oggCrc32(page), true);
  return page;
}

function opusTagsPacket(vendor = "engajahub"): Uint8Array {
  const vendorBytes = new Uint8Array(vendor.length);
  for (let i = 0; i < vendor.length; i += 1) vendorBytes[i] = vendor.charCodeAt(i) & 0x7f;
  const out = new Uint8Array(8 + 4 + vendorBytes.length + 4);
  const view = new DataView(out.buffer);
  out.set([0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73], 0); // "OpusTags"
  view.setUint32(8, vendorBytes.length, true);
  out.set(vendorBytes, 12);
  view.setUint32(12 + vendorBytes.length, 0, true); // user comment list length
  return out;
}

// ---------------------------------------------------------------------------
// Remux completo
// ---------------------------------------------------------------------------

export type WebmToOggResult =
  | {
      ok: true;
      bytes: Uint8Array;
      packets: number;
      samples: number;
      seconds: number;
      channels: number;
      preSkip: number;
      sourceBytes: number;
      pages: number;
    }
  | { ok: false; reason: WebmOggFailure };

/** Serial determinístico: mesma entrada ⇒ mesmo arquivo (teste determinístico). */
export const OGG_DEFAULT_SERIAL = 0x45484142; // "EHAB"

/**
 * WebM/Opus → Ogg/Opus. Os pacotes Opus são copiados BIT A BIT, na ordem, sem
 * recodificação. O OpusHead vem do `CodecPrivate` do WebM (idem bit a bit).
 */
export function remuxWebmOpusToOgg(
  input: Uint8Array,
  options?: { serial?: number; deadlineMs?: number; now?: () => number },
): WebmToOggResult {
  const scan = scanWebmOpus(input, { deadlineMs: options?.deadlineMs, now: options?.now });
  if (!scan.ok) return { ok: false, reason: scan.reason };

  const head = scan.track.codecPrivate as Uint8Array;
  const headView = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const channels = head[9];
  const preSkip = headView.getUint16(10, true);
  const serial = options?.serial ?? OGG_DEFAULT_SERIAL;

  let totalSamples = 0;
  for (const packet of scan.packets) {
    const samples = opusPacketSamples(packet);
    if (!samples) return { ok: false, reason: "codec_not_opus" };
    totalSamples += samples;
    if (totalSamples / 48_000 > WEBM_OGG_LIMITS.maxSeconds) {
      return { ok: false, reason: "too_long" };
    }
  }
  if (totalSamples <= 0) return { ok: false, reason: "no_packets" };

  const pages: Uint8Array[] = [];
  let sequence = 0;

  // Página 1 (BOS): OpusHead sozinho, granule 0.
  pages.push(
    buildOggPage({
      headerType: 0x02,
      granulePosition: 0,
      serial,
      sequence: sequence++,
      packets: [head],
    }),
  );
  // Página 2: OpusTags sozinho, granule 0.
  pages.push(
    buildOggPage({
      headerType: 0x00,
      granulePosition: 0,
      serial,
      sequence: sequence++,
      packets: [opusTagsPacket()],
    }),
  );

  // Páginas de áudio: primeiro AGRUPAMOS (respeitando 255 segmentos de lacing
  // e ~1 s por página) e só depois emitimos — assim a ÚLTIMA página é conhecida
  // e recebe o EOS, sem página vazia no fim.
  const batches: Array<{ packets: Uint8Array[]; granule: number }> = [];
  let granule = preSkip;
  let batch: Uint8Array[] = [];
  let segments = 0;

  const closeBatch = () => {
    if (!batch.length) return;
    batches.push({ packets: batch, granule });
    batch = [];
    segments = 0;
  };

  for (const packet of scan.packets) {
    const need = Math.floor(packet.byteLength / 255) + 1;
    if (segments + need > 255) closeBatch();
    batch.push(packet);
    segments += need;
    granule += opusPacketSamples(packet);
    // ~50 pacotes por página (≈1 s de áudio) mantém o arquivo bem paginado.
    if (batch.length >= 50) closeBatch();
  }
  closeBatch();
  if (!batches.length) return { ok: false, reason: "no_packets" };

  batches.forEach((entry, index) => {
    pages.push(
      buildOggPage({
        headerType: index === batches.length - 1 ? 0x04 : 0x00,
        granulePosition: entry.granule,
        serial,
        sequence: sequence++,
        packets: entry.packets,
      }),
    );
  });


  const total = pages.reduce((sum, page) => sum + page.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const page of pages) {
    out.set(page, offset);
    offset += page.byteLength;
  }

  return {
    ok: true,
    bytes: out,
    packets: scan.packets.length,
    samples: totalSamples,
    seconds: totalSamples / 48_000,
    channels,
    preSkip,
    sourceBytes: input.byteLength,
    pages: pages.length,
  };
}

// ---------------------------------------------------------------------------
// Validação do RESULTADO (nada parcial chega à Meta)
// ---------------------------------------------------------------------------

export type OggValidation = {
  ok: boolean;
  container: "ogg" | "unknown";
  codec: "opus" | "unknown";
  hasOpusHead: boolean;
  hasOpusTags: boolean;
  bosOk: boolean;
  eosOk: boolean;
  granuleMonotonic: boolean;
  crcOk: boolean;
  pages: number;
  lastGranule: number;
  reason: string | null;
};

/** Relê o arquivo gerado página por página: magic, BOS/EOS, CRC e granule. */
export function validateOggOpus(bytes: Uint8Array | null | undefined): OggValidation {
  const base: OggValidation = {
    ok: false,
    container: "unknown",
    codec: "unknown",
    hasOpusHead: false,
    hasOpusTags: false,
    bosOk: false,
    eosOk: false,
    granuleMonotonic: false,
    crcOk: false,
    pages: 0,
    lastGranule: 0,
    reason: "empty",
  };
  if (!bytes || bytes.byteLength < 28) return base;
  if (LATIN1.decode(bytes.subarray(0, 4)) !== "OggS") return { ...base, reason: "not_ogg" };

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let pages = 0;
  let previousGranule = -1;
  let monotonic = true;
  let crcOk = true;
  let bosOk = false;
  let eosOk = false;
  let hasOpusHead = false;
  let hasOpusTags = false;
  let lastGranule = 0;

  while (offset + 27 <= bytes.byteLength) {
    if (LATIN1.decode(bytes.subarray(offset, offset + 4)) !== "OggS") {
      return { ...base, pages, reason: "bad_page_magic" };
    }
    const headerType = bytes[offset + 5];
    const granule = Number(view.getBigInt64(offset + 6, true));
    const segments = bytes[offset + 26];
    const tableEnd = offset + 27 + segments;
    if (tableEnd > bytes.byteLength) return { ...base, pages, reason: "truncated_page" };
    let bodyLength = 0;
    for (let i = 0; i < segments; i += 1) bodyLength += bytes[tableEnd - segments + i];
    const pageEnd = tableEnd + bodyLength;
    if (pageEnd > bytes.byteLength) return { ...base, pages, reason: "truncated_body" };

    const page = bytes.slice(offset, pageEnd);
    const declared = new DataView(page.buffer, page.byteOffset, page.byteLength).getUint32(22, true);
    new DataView(page.buffer, page.byteOffset, page.byteLength).setUint32(22, 0, true);
    if (oggCrc32(page) !== declared) crcOk = false;

    if (pages === 0) bosOk = (headerType & 0x02) === 0x02;
    if (granule < previousGranule) monotonic = false;
    previousGranule = granule;
    lastGranule = granule;
    eosOk = (headerType & 0x04) === 0x04;

    const body = LATIN1.decode(bytes.subarray(tableEnd, Math.min(pageEnd, tableEnd + 16)));
    if (body.startsWith("OpusHead")) hasOpusHead = true;
    if (body.startsWith("OpusTags")) hasOpusTags = true;

    pages += 1;
    offset = pageEnd;
  }

  const ok =
    pages >= 3 && bosOk && eosOk && monotonic && crcOk && hasOpusHead && hasOpusTags && lastGranule > 0;
  return {
    ok,
    container: "ogg",
    codec: hasOpusHead ? "opus" : "unknown",
    hasOpusHead,
    hasOpusTags,
    bosOk,
    eosOk,
    granuleMonotonic: monotonic,
    crcOk,
    pages,
    lastGranule,
    reason: ok ? null : "invalid_ogg",
  };
}

// ---------------------------------------------------------------------------
// Orquestração pura (usada pela server function)
// ---------------------------------------------------------------------------

export const VOICE_PREPARE_FAILED_MESSAGE =
  "Não foi possível preparar a mensagem de voz. Tente novamente.";

export type PrepareVoiceOutcome =
  | { ok: true; converted: false; bytes: Uint8Array; reason: string }
  | {
      ok: true;
      converted: true;
      bytes: Uint8Array;
      reason: "webm_to_ogg_remux";
      sourceBytes: number;
      packets: number;
      seconds: number;
      pages: number;
    }
  | { ok: false; reason: string; message: string };

/**
 * Ponto único: só toca no binário quando ele é WebM/Opus de GRAVAÇÃO. Qualquer
 * outra coisa (Ogg direto, MP4/AAC, imagem, vídeo, documento, Biblioteca,
 * anexo) passa intacta para o caminho já existente.
 */
export function prepareRecordedVoiceAudio(
  bytes: Uint8Array,
  options: {
    audioSource: string;
    isAudio: boolean;
    maxBytes?: number;
    deadlineMs?: number;
    now?: () => number;
  },
): PrepareVoiceOutcome {
  if (!options.isAudio) return { ok: true, converted: false, bytes, reason: "not_audio" };
  if (options.audioSource !== "recording") {
    return { ok: true, converted: false, bytes, reason: "source_not_recording" };
  }
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, reason: "empty", message: VOICE_PREPARE_FAILED_MESSAGE };
  }
  if (!isWebmBytes(bytes)) return { ok: true, converted: false, bytes, reason: "not_webm" };
  if (options.maxBytes && bytes.byteLength > options.maxBytes) {
    return { ok: false, reason: "too_large_before", message: VOICE_PREPARE_FAILED_MESSAGE };
  }

  const remux = remuxWebmOpusToOgg(bytes, {
    deadlineMs: options.deadlineMs,
    now: options.now,
  });
  if (!remux.ok) {
    return {
      ok: false,
      reason: remux.reason === "timeout" ? "voice_remux_timeout" : `voice_remux_${remux.reason}`,
      message: VOICE_PREPARE_FAILED_MESSAGE,
    };
  }

  const check = validateOggOpus(remux.bytes);
  if (!check.ok) {
    return { ok: false, reason: `voice_invalid_${check.reason}`, message: VOICE_PREPARE_FAILED_MESSAGE };
  }
  if (remux.seconds <= 0) {
    return { ok: false, reason: "voice_zero_duration", message: VOICE_PREPARE_FAILED_MESSAGE };
  }
  if (options.maxBytes && remux.bytes.byteLength > options.maxBytes) {
    return { ok: false, reason: "too_large_after", message: VOICE_PREPARE_FAILED_MESSAGE };
  }

  return {
    ok: true,
    converted: true,
    bytes: remux.bytes,
    reason: "webm_to_ogg_remux",
    sourceBytes: bytes.byteLength,
    packets: remux.packets,
    seconds: remux.seconds,
    pages: remux.pages,
  };
}
