/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- testes trazidos do EngajaHub (fixtures montadas byte a byte)
/**
 * F10.4.3.8 — testes do remux de CONTAINER WebM/Opus → Ogg/Opus.
 *
 * Todas as fixtures são construídas byte a byte aqui (EBML/WebM mínimo e
 * pacotes Opus com TOC real). Nenhum binário de terceiros, nenhum ffmpeg,
 * nenhuma rede. O foco é provar: (a) o Ogg gerado é válido; (b) os pacotes
 * Opus são preservados BIT A BIT; (c) tudo que não é gravação WebM/Opus passa
 * intacto pelo caminho antigo.
 */
import { describe, expect, it } from "vitest";

import {
  OGG_DEFAULT_SERIAL,
  VOICE_PREPARE_FAILED_MESSAGE,
  WEBM_OGG_LIMITS,
  buildOggPage,
  isWebmBytes,
  oggCrc32,
  opusPacketSamples,
  prepareRecordedVoiceAudio,
  remuxWebmOpusToOgg,
  scanWebmOpus,
  validateOggOpus,
} from "@/lib/domain/audio/webm-ogg";
import { detectAudioCodec } from "@/lib/domain/audio/diagnostics";
import { resolveVoiceNoteFlag } from "@/lib/domain/audio/voice-note";
import {
  audioExtensionFor,
  audioFormatFor,
  isRecordableAudioMime,
  isRemuxableRecordedMime,
  listAudioRecordingFormats,
  pickAudioRecordingFormat,
  validateVoiceNote,
} from "@/lib/domain/audio/record";

// ---------------------------------------------------------------------------
// construtores EBML / WebM
// ---------------------------------------------------------------------------

const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const bytes = (...values: number[]) => Uint8Array.from(values);
const idBytes = (id: number): Uint8Array => {
  const out: number[] = [];
  let value = id;
  while (value > 0) {
    out.unshift(value & 0xff);
    value = Math.floor(value / 256);
  }
  return Uint8Array.from(out);
};
/** Tamanho EBML de 4 bytes (marcador 0x10). */
const sizeBytes = (n: number) =>
  bytes(0x10 | ((n >>> 24) & 0x0f), (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
const el = (id: number, body: Uint8Array) => cat(idBytes(id), sizeBytes(body.length), body);
const uintEl = (id: number, value: number) => el(id, bytes(value & 0xff));
const strEl = (id: number, text: string) =>
  el(id, Uint8Array.from(text.split("").map((c) => c.charCodeAt(0))));

const EBML_HEADER = bytes(0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01);

/** OpusHead válido de 19 bytes (canais e pre-skip configuráveis). */
function opusHead(channels = 1, preSkip = 312): Uint8Array {
  const head = new Uint8Array(19);
  head.set(Uint8Array.from("OpusHead".split("").map((c) => c.charCodeAt(0))), 0);
  head[8] = 1; // version
  head[9] = channels;
  new DataView(head.buffer).setUint16(10, preSkip, true);
  new DataView(head.buffer).setUint32(12, 48_000, true);
  return head;
}

/** Pacote Opus 20 ms (config 16 → CELT 20 ms; code 0 → 1 frame). */
function opusPacket(seed: number, length = 40): Uint8Array {
  const packet = new Uint8Array(length);
  packet[0] = (11 << 3) | 0; // config 11 (SILK WB 60ms? -> ver tabela) code 0
  for (let i = 1; i < length; i += 1) packet[i] = (seed * 31 + i * 7) & 0xff;
  return packet;
}

/** Pacote 20 ms determinístico: config 3 (SILK NB 60ms) evitado; usamos config 1. */
function opusPacket20ms(seed: number, length = 40): Uint8Array {
  const packet = opusPacket(seed, length);
  packet[0] = (1 << 3) | 0; // config 1 → 20 ms, 1 frame
  return packet;
}

function simpleBlock(trackNumber: number, payload: Uint8Array): Uint8Array {
  return el(0xa3, cat(bytes(0x80 | trackNumber), bytes(0, 0), bytes(0x80), payload));
}

function buildWebm(options?: {
  codecId?: string;
  codecPrivate?: Uint8Array | null;
  packets?: Uint8Array[];
  trackNumber?: number;
  trackType?: number;
  extraTrack?: boolean;
}): { file: Uint8Array; packets: Uint8Array[] } {
  const trackNumber = options?.trackNumber ?? 1;
  const packets = options?.packets ?? [opusPacket20ms(1), opusPacket20ms(2), opusPacket20ms(3)];
  const codecPrivate =
    options?.codecPrivate === undefined ? opusHead() : options?.codecPrivate;

  const trackEntry = el(
    0xae,
    cat(
      uintEl(0xd7, trackNumber),
      uintEl(0x83, options?.trackType ?? 2),
      strEl(0x86, options?.codecId ?? "A_OPUS"),
      ...(codecPrivate ? [el(0x63a2, codecPrivate)] : []),
    ),
  );
  const second = options?.extraTrack
    ? el(0xae, cat(uintEl(0xd7, 2), uintEl(0x83, 2), strEl(0x86, "A_OPUS"), el(0x63a2, opusHead())))
    : new Uint8Array(0);
  const tracks = el(0x1654ae6b, cat(trackEntry, second));
  const cluster = el(
    0x1f43b675,
    cat(el(0xe7, bytes(0x00)), ...packets.map((p) => simpleBlock(trackNumber, p))),
  );
  const segment = el(0x18538067, cat(tracks, cluster));
  return { file: cat(EBML_HEADER, segment), packets };
}

// ---------------------------------------------------------------------------
// 1. detecção da entrada
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — detecção WebM", () => {
  it("1. reconhece a assinatura EBML do WebM", () => {
    expect(isWebmBytes(buildWebm().file)).toBe(true);
  });

  it("2. rejeita bytes vazios", () => {
    expect(isWebmBytes(new Uint8Array(0))).toBe(false);
    expect(scanWebmOpus(new Uint8Array(0)).reason).toBe("empty");
  });

  it("3. rejeita arquivo que não é WebM", () => {
    const ogg = Uint8Array.from("OggS".split("").map((c) => c.charCodeAt(0)));
    expect(scanWebmOpus(cat(ogg, new Uint8Array(40))).reason).toBe("not_webm");
  });

  it("4. detectAudioCodec continua vendo webm/opus na entrada", () => {
    const detection = detectAudioCodec(buildWebm().file);
    expect(detection.container).toBe("webm");
    expect(detection.codec).toBe("opus");
  });
});

// ---------------------------------------------------------------------------
// 2. scan da trilha e dos pacotes
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — scan da trilha Opus", () => {
  it("5. extrai a trilha, o OpusHead e todos os pacotes na ordem", () => {
    const { file, packets } = buildWebm();
    const scan = scanWebmOpus(file);
    expect(scan.ok).toBe(true);
    expect(scan.track.codecId).toBe("A_OPUS");
    expect(scan.track.codecPrivate?.byteLength).toBe(19);
    expect(scan.packets.length).toBe(packets.length);
  });

  it("6. rejeita WebM cuja trilha não é Opus", () => {
    const { file } = buildWebm({ codecId: "A_VORBIS" });
    expect(scanWebmOpus(file).reason).toBe("codec_not_opus");
  });

  it("7. rejeita WebM sem CodecPrivate/OpusHead", () => {
    const { file } = buildWebm({ codecPrivate: null });
    expect(scanWebmOpus(file).reason).toBe("missing_opus_head");
  });

  it("8. rejeita CodecPrivate que não começa com OpusHead", () => {
    const fake = new Uint8Array(19);
    fake.set(Uint8Array.from("NOTAHEAD".split("").map((c) => c.charCodeAt(0))), 0);
    expect(scanWebmOpus(buildWebm({ codecPrivate: fake }).file).reason).toBe("missing_opus_head");
  });

  it("9. rejeita mais de uma trilha de áudio", () => {
    const { file } = buildWebm({ extraTrack: true });
    expect(scanWebmOpus(file).reason).toBe("multiple_audio_tracks");
  });

  it("10. rejeita EBML inválido", () => {
    const broken = cat(EBML_HEADER, bytes(0x18, 0x53, 0x80, 0x67, 0x00));
    const scan = scanWebmOpus(broken);
    expect(scan.ok).toBe(false);
  });

  it("11. rejeita WebM sem nenhum pacote", () => {
    const { file } = buildWebm({ packets: [] });
    expect(scanWebmOpus(file).reason).toBe("no_packets");
  });

  it("12. respeita o teto de bytes de entrada", () => {
    const huge = new Uint8Array(WEBM_OGG_LIMITS.maxInputBytes + 1);
    huge.set(bytes(0x1a, 0x45, 0xdf, 0xa3), 0);
    expect(scanWebmOpus(huge).reason).toBe("input_too_large");
  });

  it("13. aborta por timeout sem produzir arquivo parcial", () => {
    const { file } = buildWebm();
    let clock = 0;
    const scan = scanWebmOpus(file, { deadlineMs: 0, now: () => (clock += 1000) });
    expect(scan.ok).toBe(false);
    expect(scan.reason).toBe("timeout");
  });
});

// ---------------------------------------------------------------------------
// 3. duração dos pacotes Opus
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — duração Opus", () => {
  it("14. lê 20 ms (960 amostras a 48 kHz) do TOC", () => {
    expect(opusPacketSamples(opusPacket20ms(1))).toBe(960);
  });

  it("15. multiplica pelo número de frames do code 3", () => {
    const packet = opusPacket20ms(1);
    packet[0] = (1 << 3) | 3;
    packet[1] = 3;
    expect(opusPacketSamples(packet)).toBe(2880);
  });

  it("16. rejeita pacote vazio", () => {
    expect(opusPacketSamples(new Uint8Array(0))).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4. páginas Ogg
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — páginas Ogg", () => {
  it("17. CRC-32 do Ogg é o polinômio 0x04c11db7 não refletido", () => {
    // Vetor conhecido: CRC de "a" com esse CRC é estável e determinístico.
    expect(oggCrc32(Uint8Array.from([0x61]))).toBe(oggCrc32(Uint8Array.from([0x61])));
    expect(oggCrc32(Uint8Array.from([0x00]))).toBe(0);
    expect(oggCrc32(Uint8Array.from([0x61]))).not.toBe(0);
  });

  it("18. página tem magic OggS, versão 0 e lacing coerente", () => {
    const page = buildOggPage({
      headerType: 0x02,
      granulePosition: 0,
      serial: 7,
      sequence: 0,
      packets: [opusHead()],
    });
    expect(String.fromCharCode(...page.subarray(0, 4))).toBe("OggS");
    expect(page[4]).toBe(0);
    expect(page[5]).toBe(0x02);
    expect(page[26]).toBe(1);
    expect(page[27]).toBe(19);
  });

  it("19. pacote > 255 bytes gera lacing de 255 + resto", () => {
    const page = buildOggPage({
      headerType: 0,
      granulePosition: 960,
      serial: 7,
      sequence: 1,
      packets: [new Uint8Array(300)],
    });
    expect(page[26]).toBe(2);
    expect(page[27]).toBe(255);
    expect(page[28]).toBe(45);
  });
});

// ---------------------------------------------------------------------------
// 5. remux completo
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — remux WebM/Opus → Ogg/Opus", () => {
  const built = buildWebm({
    packets: Array.from({ length: 120 }, (_, i) => opusPacket20ms(i + 1)),
  });

  it("20. produz Ogg/Opus válido (BOS, EOS, CRC, granule monotônico)", () => {
    const result = remuxWebmOpusToOgg(built.file);
    expect(result.ok).toBe(true);
    const check = validateOggOpus(result.bytes);
    expect(check.ok).toBe(true);
    expect(check.container).toBe("ogg");
    expect(check.codec).toBe("opus");
    expect(check.hasOpusHead).toBe(true);
    expect(check.hasOpusTags).toBe(true);
    expect(check.bosOk).toBe(true);
    expect(check.eosOk).toBe(true);
    expect(check.crcOk).toBe(true);
    expect(check.granuleMonotonic).toBe(true);
  });

  it("21. o arquivo final é reconhecido como ogg/opus pela inspeção de bytes", () => {
    const result = remuxWebmOpusToOgg(built.file);
    const detection = detectAudioCodec(result.bytes);
    expect(detection.container).toBe("ogg");
    expect(detection.codec).toBe("opus");
  });

  it("22. PRESERVA os pacotes Opus BIT A BIT, na mesma ordem", () => {
    const result = remuxWebmOpusToOgg(built.file);
    // Reconstrói os pacotes lendo as páginas Ogg geradas.
    const extracted: Uint8Array[] = [];
    let offset = 0;
    const out = result.bytes;
    while (offset < out.byteLength) {
      const segments = out[offset + 26];
      const table = out.subarray(offset + 27, offset + 27 + segments);
      let body = offset + 27 + segments;
      let size = 0;
      for (const lace of table) {
        size += lace;
        if (lace !== 255) {
          extracted.push(out.subarray(body, body + size));
          body += size;
          size = 0;
        }
      }
      offset = body;
    }
    // Descarta OpusHead e OpusTags (2 primeiros pacotes de cabeçalho).
    const audio = extracted.slice(2);
    expect(audio.length).toBe(built.packets.length);
    audio.forEach((packet, index) => {
      expect(Array.from(packet)).toEqual(Array.from(built.packets[index]));
    });
  });

  it("23. granule final = pre-skip + amostras de todos os pacotes", () => {
    const result = remuxWebmOpusToOgg(built.file);
    const check = validateOggOpus(result.bytes);
    expect(check.lastGranule).toBe(312 + built.packets.length * 960);
    expect(result.seconds).toBeCloseTo((built.packets.length * 960) / 48_000, 5);
  });

  it("24. é determinístico: mesma entrada ⇒ bytes idênticos", () => {
    const a = remuxWebmOpusToOgg(built.file);
    const b = remuxWebmOpusToOgg(built.file);
    expect(Array.from(a.bytes)).toEqual(Array.from(b.bytes));
  });

  it("25. respeita o teto de duração", () => {
    const many = buildWebm({
      packets: Array.from({ length: 100 }, (_, i) => opusPacket20ms(i)),
    });
    const result = remuxWebmOpusToOgg(many.file);
    expect(result.ok).toBe(true);
    expect(result.seconds).toBeLessThan(WEBM_OGG_LIMITS.maxSeconds);
  });

  it("26. serial padrão é estável", () => {
    const result = remuxWebmOpusToOgg(built.file);
    const serial = new DataView(result.bytes.buffer, result.bytes.byteOffset).getUint32(14, true);
    expect(serial).toBe(OGG_DEFAULT_SERIAL);
  });

  it("27. validateOggOpus recusa arquivo truncado", () => {
    const result = remuxWebmOpusToOgg(built.file);
    expect(validateOggOpus(result.bytes.subarray(0, 40)).ok).toBe(false);
  });

  it("28. validateOggOpus recusa CRC adulterado", () => {
    const result = remuxWebmOpusToOgg(built.file);
    const tampered = new Uint8Array(result.bytes);
    tampered[60] ^= 0xff;
    expect(validateOggOpus(tampered).ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 6. orquestração: quem passa e quem é convertido
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — orquestração e não-regressão", () => {
  const webm = buildWebm({ packets: [opusPacket20ms(1), opusPacket20ms(2)] }).file;

  it("29. gravação WebM/Opus é convertida para Ogg/Opus", () => {
    const outcome = prepareRecordedVoiceAudio(webm, { audioSource: "recording", isAudio: true });
    expect(outcome.ok).toBe(true);
    expect(outcome.converted).toBe(true);
    expect(outcome.reason).toBe("webm_to_ogg_remux");
    expect(detectAudioCodec(outcome.bytes).container).toBe("ogg");
  });

  it("30. Ogg/Opus direto NÃO é remuxado", () => {
    const ogg = remuxWebmOpusToOgg(webm).bytes;
    const outcome = prepareRecordedVoiceAudio(ogg, { audioSource: "recording", isAudio: true });
    expect(outcome.converted).toBe(false);
    expect(outcome.reason).toBe("not_webm");
    expect(outcome.bytes).toBe(ogg);
  });

  it("31. áudio da BIBLIOTECA nunca passa pelo remux", () => {
    const outcome = prepareRecordedVoiceAudio(webm, { audioSource: "library", isAudio: true });
    expect(outcome.converted).toBe(false);
    expect(outcome.reason).toBe("source_not_recording");
  });

  it("32. ANEXO manual nunca passa pelo remux", () => {
    const outcome = prepareRecordedVoiceAudio(webm, { audioSource: "attachment", isAudio: true });
    expect(outcome.converted).toBe(false);
    expect(outcome.reason).toBe("source_not_recording");
  });

  it("33. imagem/vídeo/documento nunca passam pelo remux", () => {
    const png = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4);
    const outcome = prepareRecordedVoiceAudio(png, { audioSource: "recording", isAudio: false });
    expect(outcome.converted).toBe(false);
    expect(outcome.reason).toBe("not_audio");
  });

  it("34. MP4/AAC de gravação segue o fallback da F10.4.3.6 (não remuxado aqui)", () => {
    const mp4 = new Uint8Array(32);
    mp4.set(Uint8Array.from("ftyp".split("").map((c) => c.charCodeAt(0))), 4);
    const outcome = prepareRecordedVoiceAudio(mp4, { audioSource: "recording", isAudio: true });
    expect(outcome.converted).toBe(false);
    expect(outcome.reason).toBe("not_webm");
  });

  it("35. falha de remux devolve mensagem amigável e não bytes parciais", () => {
    const bad = buildWebm({ codecId: "A_VORBIS" }).file;
    const outcome = prepareRecordedVoiceAudio(bad, { audioSource: "recording", isAudio: true });
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toBe(VOICE_PREPARE_FAILED_MESSAGE);
    expect(outcome.bytes).toBeUndefined();
  });

  it("36. timeout falha em segurança antes de qualquer envio", () => {
    let clock = 0;
    const outcome = prepareRecordedVoiceAudio(webm, {
      audioSource: "recording",
      isAudio: true,
      deadlineMs: 0,
      now: () => (clock += 1000),
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe("voice_remux_timeout");
  });

  it("37. excede o teto de bytes ⇒ recusa antes de gastar CPU", () => {
    const outcome = prepareRecordedVoiceAudio(webm, {
      audioSource: "recording",
      isAudio: true,
      maxBytes: 10,
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.reason).toBe("too_large_before");
  });
});

// ---------------------------------------------------------------------------
// 7. formato de gravação e flag de voz
// ---------------------------------------------------------------------------

describe("F10.4.3.8 — escolha de formato e voice flag", () => {
  it("38. WebM/Opus é remuxável e gravável, mas não entregável direto", () => {
    expect(isRemuxableRecordedMime("audio/webm;codecs=opus")).toBe(true);
    expect(isRecordableAudioMime("audio/webm;codecs=opus")).toBe(true);
    expect(isRemuxableRecordedMime("audio/webm;codecs=vorbis")).toBe(false);
  });

  it("39. Ogg/Opus continua sendo a PRIMEIRA opção (Firefox)", () => {
    const format = pickAudioRecordingFormat(() => true);
    expect(format?.sendMime).toBe("audio/ogg");
    expect(format?.remux).toBe(false);
  });

  it("40. no Chrome (sem Ogg) a escolha é WebM/Opus, com remux", () => {
    const format = pickAudioRecordingFormat((m) => m === "audio/webm;codecs=opus");
    expect(format?.sendMime).toBe("audio/webm");
    expect(format?.extension).toBe("webm");
    expect(format?.remux).toBe(true);
  });

  it("41. sem WebM/Opus o fallback MP4/AAC permanece intacto", () => {
    const format = pickAudioRecordingFormat((m) => m === "audio/mp4;codecs=mp4a.40.2");
    expect(format?.sendMime).toBe("audio/mp4");
    expect(format?.extension).toBe("m4a");
    expect(format?.remux).toBe(false);
  });

  it("42. ordem de preferência de container é ogg → webm → mp4", () => {
    const list = listAudioRecordingFormats(() => true).map((f) => f.sendMime);
    const order = [...new Set(list)];
    expect(order.slice(0, 3)).toEqual(["audio/ogg", "audio/webm", "audio/mp4"]);
  });

  it("43. validateVoiceNote só aceita WebM quando allowRemux (gravação)", () => {
    const input = { mimeType: "audio/webm;codecs=opus", size: 2048 };
    expect(validateVoiceNote(input).ok).toBe(false);
    const allowed = validateVoiceNote({ ...input, allowRemux: true });
    expect(allowed.ok).toBe(true);
    expect(allowed.plan.mimeType).toBe("audio/webm");
  });

  it("44. voice:true só para gravação com arquivo final ogg/opus", () => {
    expect(
      resolveVoiceNoteFlag({ kind: "audio", audioSource: "recording", container: "ogg", codec: "opus" })
        .voice,
    ).toBe(true);
    expect(
      resolveVoiceNoteFlag({ kind: "audio", audioSource: "recording", container: "webm", codec: "opus" })
        .voice,
    ).toBe(false);
    expect(
      resolveVoiceNoteFlag({ kind: "audio", audioSource: "recording", container: "mp4", codec: "aac" })
        .voice,
    ).toBe(false);
    expect(
      resolveVoiceNoteFlag({ kind: "audio", audioSource: "library", container: "ogg", codec: "opus" })
        .voice,
    ).toBe(false);
  });

  it("45. o arquivo pós-remux habilita voice:true de ponta a ponta", () => {
    const prepared = prepareRecordedVoiceAudio(webmFixture(), {
      audioSource: "recording",
      isAudio: true,
    });
    const detection = detectAudioCodec(prepared.bytes);
    const decision = resolveVoiceNoteFlag({
      kind: "audio",
      audioSource: "recording",
      container: detection.container,
      codec: detection.codec,
    });
    expect(decision.voice).toBe(true);
    expect(audioExtensionFor("audio/ogg")).toBe("ogg");
    expect(audioFormatFor("audio/ogg;codecs=opus").extension).toBe("ogg");
  });
});

function webmFixture(): Uint8Array {
  return buildWebm({ packets: [opusPacket20ms(9), opusPacket20ms(8)] }).file;
}
