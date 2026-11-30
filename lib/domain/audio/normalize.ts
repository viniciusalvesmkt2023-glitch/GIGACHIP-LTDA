// Trazido do EngajaHub (mesmo dono) — D48. Puro: sem rede, sem banco.
/**
 * F10.4.3.6 — NORMALIZAÇÃO SERVER-SIDE DO ÁUDIO GRAVADO.
 *
 * Causa raiz fechada na F10.4.3.5: o MediaRecorder do Chromium produz
 * **MP4 fragmentado (fMP4)** — `moov` sem tabelas de amostra + `mvex` +
 * pares `moof`/`mdat` — e `mvhd.duration = 0`. A Meta aceita o `/media` e o
 * `/messages`, mas o processamento assíncrono não identifica o container e
 * devolve 131053 ("on processing it is of type application/octet-stream").
 *
 * Este módulo faz REMUX (não transcodificação): reordena o mesmo áudio
 * comprimido — AAC ou Opus, bit a bit idêntico — para um MP4 CLÁSSICO com
 * `moov` completo (`stts`/`stsc`/`stsz`/`stco` populados), sem `moof`/`mvex`
 * e com durações reais. O codec NÃO é tocado.
 *
 * Restrições respeitadas:
 *   - PURO: sem rede, sem banco, sem ffmpeg, sem child_process, sem
 *     filesystem, sem dependência nova. Roda no runtime serverless do worker
 *     (que não tem binários) e é 100% testável.
 *   - Sem arquivos temporários: tudo em memória, limitado pelo teto de bytes
 *     já existente (`META_MAX_BYTES.audio`).
 *   - Sem ffmpeg.wasm no browser e sem processamento no cliente.
 */

// ---------------------------------------------------------------------------
// Leitura de boxes ISO BMFF (local, mínima — a inspeção diagnóstica completa
// continua em audio-diagnostics.ts)
// ---------------------------------------------------------------------------

type RawBox = { type: string; start: number; size: number; dataStart: number };

const ASCII = new TextDecoder("latin1");

function readBoxes(bytes: Uint8Array, start: number, end: number): RawBox[] {
  const out: RawBox[] = [];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = start;
  while (off + 8 <= end) {
    let size = dv.getUint32(off);
    const type = ASCII.decode(bytes.subarray(off + 4, off + 8));
    let header = 8;
    if (size === 1) {
      if (off + 16 > end) break;
      size = Number(dv.getBigUint64(off + 8));
      header = 16;
    } else if (size === 0) {
      size = end - off;
    }
    if (size < header || off + size > end) break;
    out.push({ type, start: off, size, dataStart: off + header });
    off += size;
  }
  return out;
}

const pick = (boxes: RawBox[], type: string) => boxes.find((b) => b.type === type);

// ---------------------------------------------------------------------------
// Escrita de boxes
// ---------------------------------------------------------------------------

function u32(value: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0);
  return out;
}

function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function makeBox(type: string, ...parts: Uint8Array[]): Uint8Array {
  const body = parts.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(body + 8);
  out.set(u32(body + 8), 0);
  out.set(ascii(type), 4);
  let offset = 8;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Detecção: precisa normalizar?
// ---------------------------------------------------------------------------

export type NormalizationDecision =
  | { normalize: false; reason: "not_mp4" | "classic_mp4" | "not_audio" | "empty" }
  | { normalize: true; reason: "fragmented_mp4" };

/**
 * Decide normalização a partir da estrutura REAL dos bytes — nunca do MIME
 * declarado. Só fMP4 é normalizado:
 *   - OGG/Opus válido  → passa direto;
 *   - MP4 clássico AAC → passa direto;
 *   - MP3/AAC cru      → passa direto.
 */
export function decideAudioNormalization(
  bytes: Uint8Array | null | undefined,
  options?: { isAudio?: boolean },
): NormalizationDecision {
  if (options?.isAudio === false) return { normalize: false, reason: "not_audio" };
  if (!bytes || bytes.byteLength === 0) return { normalize: false, reason: "empty" };
  const top = readBoxes(bytes, 0, bytes.byteLength);
  const isMp4 = top.some((b) => b.type === "ftyp") && top.some((b) => b.type === "moov");
  if (!isMp4) return { normalize: false, reason: "not_mp4" };
  const fragmented =
    top.some((b) => b.type === "moof") ||
    (() => {
      const moov = pick(top, "moov");
      if (!moov) return false;
      return readBoxes(bytes, moov.dataStart, moov.start + moov.size).some(
        (b) => b.type === "mvex",
      );
    })();
  return fragmented
    ? { normalize: true, reason: "fragmented_mp4" }
    : { normalize: false, reason: "classic_mp4" };
}

// ---------------------------------------------------------------------------
// Remux fMP4 → MP4 clássico
// ---------------------------------------------------------------------------

export type RemuxResult =
  | {
      ok: true;
      bytes: Uint8Array;
      samples: number;
      timescale: number;
      durationUnits: number;
      seconds: number;
    }
  | { ok: false; reason: string };

/** Teto de amostras: evita loop patológico em arquivo corrompido/hostil. */
const MAX_SAMPLES = 400_000;

/**
 * Reescreve um fMP4 de UMA trilha de áudio como MP4 clássico.
 * Reaproveita `stsd` (portanto `esds`/`dOps` e o codec) sem tocar no áudio.
 *
 * `deadlineMs` fecha o requisito de timeout: o laço de amostras verifica o
 * relógio periodicamente e aborta como falha CONFIRMADA (antes da Meta).
 */
export function remuxFragmentedMp4ToClassic(
  input: Uint8Array,
  options?: { deadlineMs?: number; now?: () => number },
): RemuxResult {
  const now = options?.now ?? (() => Date.now());
  const deadline = options?.deadlineMs ? now() + options.deadlineMs : null;
  const expired = () => deadline !== null && now() > deadline;

  try {
    const dv = new DataView(input.buffer, input.byteOffset, input.byteLength);
    const top = readBoxes(input, 0, input.byteLength);
    const moov = pick(top, "moov");
    if (!moov) return { ok: false, reason: "missing_moov" };

    const moovChildren = readBoxes(input, moov.dataStart, moov.start + moov.size);
    const mvhd = pick(moovChildren, "mvhd");
    const traks = moovChildren.filter((b) => b.type === "trak");
    if (!mvhd) return { ok: false, reason: "missing_mvhd" };
    if (traks.length !== 1) return { ok: false, reason: "unsupported_track_count" };
    const trak = traks[0];

    const trakChildren = readBoxes(input, trak.dataStart, trak.start + trak.size);
    const tkhd = pick(trakChildren, "tkhd");
    const mdia = pick(trakChildren, "mdia");
    if (!tkhd || !mdia) return { ok: false, reason: "missing_track_header" };

    const mdiaChildren = readBoxes(input, mdia.dataStart, mdia.start + mdia.size);
    const mdhd = pick(mdiaChildren, "mdhd");
    const hdlr = pick(mdiaChildren, "hdlr");
    const minf = pick(mdiaChildren, "minf");
    if (!mdhd || !hdlr || !minf) return { ok: false, reason: "missing_media_header" };

    const minfChildren = readBoxes(input, minf.dataStart, minf.start + minf.size);
    const smhd = pick(minfChildren, "smhd");
    const dinf = pick(minfChildren, "dinf");
    const stbl = pick(minfChildren, "stbl");
    if (!smhd || !dinf || !stbl) return { ok: false, reason: "missing_minf" };
    const stsd = pick(readBoxes(input, stbl.dataStart, stbl.start + stbl.size), "stsd");
    if (!stsd) return { ok: false, reason: "missing_stsd" };

    const mdhdVersion = input[mdhd.dataStart];
    const mediaTimescale =
      mdhdVersion === 1 ? dv.getUint32(mdhd.dataStart + 20) : dv.getUint32(mdhd.dataStart + 12);
    const mvhdVersion = input[mvhd.dataStart];
    const movieTimescale =
      mvhdVersion === 1 ? dv.getUint32(mvhd.dataStart + 20) : dv.getUint32(mvhd.dataStart + 12);
    if (!mediaTimescale || !movieTimescale) return { ok: false, reason: "invalid_timescale" };

    // ------------------------------------------------- amostras dos fragmentos
    const sizes: number[] = [];
    const durations: number[] = [];
    const slices: Array<[number, number]> = [];

    for (const moof of top) {
      if (moof.type !== "moof") continue;
      if (expired()) return { ok: false, reason: "timeout" };
      const traf = pick(readBoxes(input, moof.dataStart, moof.start + moof.size), "traf");
      if (!traf) continue;
      const trafChildren = readBoxes(input, traf.dataStart, traf.start + traf.size);
      const tfhd = pick(trafChildren, "tfhd");
      const trun = pick(trafChildren, "trun");
      if (!tfhd || !trun) continue;

      const tfhdFlags = dv.getUint32(tfhd.dataStart) & 0xffffff;
      let cursor = tfhd.dataStart + 8; // version+flags, track_ID
      if (tfhdFlags & 0x1) cursor += 8; // base_data_offset
      if (tfhdFlags & 0x2) cursor += 4; // sample_description_index
      let defaultDuration = 0;
      let defaultSize = 0;
      if (tfhdFlags & 0x8) {
        defaultDuration = dv.getUint32(cursor);
        cursor += 4;
      }
      if (tfhdFlags & 0x10) {
        defaultSize = dv.getUint32(cursor);
        cursor += 4;
      }

      const trunFlags = dv.getUint32(trun.dataStart) & 0xffffff;
      const count = dv.getUint32(trun.dataStart + 4);
      let q = trun.dataStart + 8;
      let dataOffset = moof.start;
      if (trunFlags & 0x1) {
        dataOffset = moof.start + dv.getInt32(q);
        q += 4;
      }
      if (trunFlags & 0x4) q += 4; // first_sample_flags

      let samplePos = dataOffset;
      for (let i = 0; i < count; i++) {
        if (sizes.length >= MAX_SAMPLES) return { ok: false, reason: "too_many_samples" };
        if ((i & 0x3ff) === 0 && expired()) return { ok: false, reason: "timeout" };
        let duration = defaultDuration;
        let size = defaultSize;
        if (trunFlags & 0x100) {
          duration = dv.getUint32(q);
          q += 4;
        }
        if (trunFlags & 0x200) {
          size = dv.getUint32(q);
          q += 4;
        }
        if (trunFlags & 0x400) q += 4; // sample_flags
        if (trunFlags & 0x800) q += 4; // composition offset
        if (!size || !duration) return { ok: false, reason: "incomplete_sample_table" };
        if (samplePos + size > input.byteLength) return { ok: false, reason: "sample_out_of_range" };
        sizes.push(size);
        durations.push(duration);
        slices.push([samplePos, samplePos + size]);
        samplePos += size;
      }
    }

    if (!sizes.length) return { ok: false, reason: "no_samples" };
    const durationUnits = durations.reduce((total, value) => total + value, 0);
    if (durationUnits <= 0) return { ok: false, reason: "zero_duration" };
    const movieDuration = Math.max(
      1,
      Math.round((durationUnits / mediaTimescale) * movieTimescale),
    );

    // ------------------------------------------------------------- novo moov
    const runs: Array<[number, number]> = [];
    for (const duration of durations) {
      const last = runs[runs.length - 1];
      if (last && last[1] === duration) last[0] += 1;
      else runs.push([1, duration]);
    }
    const stts = makeBox(
      "stts",
      u32(0),
      u32(runs.length),
      ...runs.flatMap(([count, duration]) => [u32(count), u32(duration)]),
    );
    const stsz = makeBox("stsz", u32(0), u32(0), u32(sizes.length), ...sizes.map(u32));
    const stsc = makeBox("stsc", u32(0), u32(1), u32(1), u32(sizes.length), u32(1));
    const stsdCopy = input.slice(stsd.start, stsd.start + stsd.size);
    const smhdCopy = input.slice(smhd.start, smhd.start + smhd.size);
    const dinfCopy = input.slice(dinf.start, dinf.start + dinf.size);
    const hdlrCopy = input.slice(hdlr.start, hdlr.start + hdlr.size);

    const mdhdCopy = input.slice(mdhd.start, mdhd.start + mdhd.size);
    {
      const view = new DataView(mdhdCopy.buffer, mdhdCopy.byteOffset, mdhdCopy.byteLength);
      if (mdhdCopy[8] === 1) view.setBigUint64(32, BigInt(durationUnits));
      else view.setUint32(24, durationUnits);
    }
    const tkhdCopy = input.slice(tkhd.start, tkhd.start + tkhd.size);
    {
      const view = new DataView(tkhdCopy.buffer, tkhdCopy.byteOffset, tkhdCopy.byteLength);
      if (tkhdCopy[8] === 1) view.setBigUint64(36, BigInt(movieDuration));
      else view.setUint32(28, movieDuration);
    }
    const mvhdCopy = input.slice(mvhd.start, mvhd.start + mvhd.size);
    {
      const view = new DataView(mvhdCopy.buffer, mvhdCopy.byteOffset, mvhdCopy.byteLength);
      if (mvhdCopy[8] === 1) view.setBigUint64(32, BigInt(movieDuration));
      else view.setUint32(24, movieDuration);
    }

    const ftyp = makeBox("ftyp", ascii("M4A "), u32(512), ascii("M4A mp42isomiso2"));

    const buildMoov = (chunkOffset: number) => {
      const stco = makeBox("stco", u32(0), u32(1), u32(chunkOffset));
      const newStbl = makeBox("stbl", stsdCopy, stts, stsc, stsz, stco);
      const newMinf = makeBox("minf", smhdCopy, dinfCopy, newStbl);
      const newMdia = makeBox("mdia", mdhdCopy, hdlrCopy, newMinf);
      return makeBox("moov", mvhdCopy, makeBox("trak", tkhdCopy, newMdia));
    };

    // stco depende do tamanho final do moov; o tamanho do moov não depende do
    // VALOR do offset (u32 fixo), então uma passada de medição basta.
    const measured = buildMoov(0);
    const mdatOffset = ftyp.length + measured.length + 8;
    const moovOut = buildMoov(mdatOffset);
    if (moovOut.length !== measured.length) return { ok: false, reason: "moov_size_drift" };

    const mdatBody = new Uint8Array(sizes.reduce((total, size) => total + size, 0));
    {
      let offset = 0;
      for (const [from, to] of slices) {
        mdatBody.set(input.subarray(from, to), offset);
        offset += to - from;
      }
    }
    const mdat = makeBox("mdat", mdatBody);

    const out = new Uint8Array(ftyp.length + moovOut.length + mdat.length);
    out.set(ftyp, 0);
    out.set(moovOut, ftyp.length);
    out.set(mdat, ftyp.length + moovOut.length);

    return {
      ok: true,
      bytes: out,
      samples: sizes.length,
      timescale: mediaTimescale,
      durationUnits,
      seconds: durationUnits / mediaTimescale,
    };
  } catch {
    return { ok: false, reason: "parse_error" };
  }
}

// ---------------------------------------------------------------------------
// Orquestração pura (usada pela server function)
// ---------------------------------------------------------------------------

/** Mensagem única e amigável — nunca stderr, nunca detalhe técnico. */
export const AUDIO_NORMALIZE_FAILED_MESSAGE =
  "Não foi possível preparar o áudio para envio. Tente novamente.";

/** Orçamento de CPU da normalização (falha confirmada ANTES da Meta). */
export const AUDIO_NORMALIZE_TIMEOUT_MS = 5_000;

export type NormalizeAudioOutcome =
  | { ok: true; bytes: Uint8Array; normalized: false; reason: NormalizationDecision["reason"] }
  | {
      ok: true;
      bytes: Uint8Array;
      normalized: true;
      reason: "fragmented_mp4";
      sourceBytes: number;
      samples: number;
      seconds: number;
    }
  | { ok: false; reason: string; message: string };

/**
 * Ponto único de entrada: decide, remuxa, revalida e devolve os bytes que
 * DEVEM seguir para storage + Meta. Nada de fMP4 passa daqui em diante.
 */
export function normalizeOutboundAudio(
  bytes: Uint8Array,
  options?: {
    isAudio?: boolean;
    maxBytes?: number;
    deadlineMs?: number;
    now?: () => number;
  },
): NormalizeAudioOutcome {
  const decision = decideAudioNormalization(bytes, { isAudio: options?.isAudio });
  if (!decision.normalize) return { ok: true, bytes, normalized: false, reason: decision.reason };

  // 8. limite ANTES de gastar CPU.
  const maxBytes = options?.maxBytes;
  if (maxBytes && bytes.byteLength > maxBytes) {
    return { ok: false, reason: "too_large_before", message: AUDIO_NORMALIZE_FAILED_MESSAGE };
  }

  const remux = remuxFragmentedMp4ToClassic(bytes, {
    deadlineMs: options?.deadlineMs ?? AUDIO_NORMALIZE_TIMEOUT_MS,
    now: options?.now,
  });
  if (!remux.ok) {
    return {
      ok: false,
      reason: remux.reason === "timeout" ? "normalize_timeout" : "normalize_failed",
      message: AUDIO_NORMALIZE_FAILED_MESSAGE,
    };
  }

  // 9. verificação do RESULTADO: clássico, sem moof, com duração e dentro do teto.
  const verify = decideAudioNormalization(remux.bytes, { isAudio: true });
  if (verify.reason !== "classic_mp4") {
    return { ok: false, reason: "normalize_not_classic", message: AUDIO_NORMALIZE_FAILED_MESSAGE };
  }
  if (remux.seconds <= 0) {
    return { ok: false, reason: "normalize_zero_duration", message: AUDIO_NORMALIZE_FAILED_MESSAGE };
  }
  if (maxBytes && remux.bytes.byteLength > maxBytes) {
    return { ok: false, reason: "too_large_after", message: AUDIO_NORMALIZE_FAILED_MESSAGE };
  }

  return {
    ok: true,
    bytes: remux.bytes,
    normalized: true,
    reason: "fragmented_mp4",
    sourceBytes: bytes.byteLength,
    samples: remux.samples,
    seconds: remux.seconds,
  };
}
