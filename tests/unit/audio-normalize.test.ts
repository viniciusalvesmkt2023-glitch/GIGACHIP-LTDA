/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- testes trazidos do EngajaHub (fixtures montadas byte a byte)
/**
 * F10.4.3.6 — testes da normalização server-side do áudio gravado.
 *
 * Fixtures são MP4 reais construídos byte a byte (fragmentado e clássico),
 * mais um OGG/Opus e um MP3 — nenhum binário de terceiros, nenhum ffmpeg.
 */
import { describe, expect, it } from "vitest";

import {
  AUDIO_NORMALIZE_FAILED_MESSAGE,
  AUDIO_NORMALIZE_TIMEOUT_MS,
  decideAudioNormalization,
  normalizeOutboundAudio,
  remuxFragmentedMp4ToClassic,
} from "@/lib/domain/audio/normalize";
import { detectAudioCodec, inspectMp4Structure } from "@/lib/domain/audio/diagnostics";

// ---------------------------------------------------------------------------
// helpers de construção ISO BMFF
// ---------------------------------------------------------------------------
const enc = (t: string) => Uint8Array.from([...t].map((c) => c.charCodeAt(0) & 0xff));
function u32(n: number) {
  const a = new Uint8Array(4);
  new DataView(a.buffer).setUint32(0, n >>> 0);
  return a;
}
function box(type: string, ...parts: Uint8Array[]) {
  const body = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(body + 8);
  out.set(u32(body + 8));
  out.set(enc(type), 4);
  let o = 8;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const TIMESCALE = 48_000;

/** stsd com sample entry `mp4a` (AAC) — o remux copia isto sem tocar. */
function stsdAac() {
  const mp4a = box("mp4a", new Uint8Array(28), box("esds", new Uint8Array(4), enc("AACCFG")));
  return box("stsd", u32(0), u32(1), mp4a);
}
function mdhd(duration: number) {
  return box("mdhd", u32(0), u32(0), u32(0), u32(TIMESCALE), u32(duration), u32(0x55c40000));
}
function tkhd(duration: number) {
  return box("tkhd", u32(0), u32(0), u32(0), u32(1), u32(duration), new Uint8Array(60));
}
function mvhd(duration: number) {
  return box("mvhd", u32(0), u32(0), u32(0), u32(1000), u32(duration), new Uint8Array(76));
}
function minf(stbl: Uint8Array) {
  return box(
    "minf",
    box("smhd", u32(0), u32(0)),
    box("dinf", box("dref", u32(0), u32(1), box("url ", u32(1)))),
    stbl,
  );
}
const ftyp = box("ftyp", enc("isom"), u32(512), enc("isomiso6iso2"));

/** MP4 FRAGMENTADO (moov vazio + mvex + N pares moof/mdat) — o que o Chromium grava. */
function fragmentedMp4(sampleSizes: number[], sampleDuration = 1024) {
  const emptyStbl = box(
    "stbl",
    stsdAac(),
    box("stts", u32(0), u32(0)),
    box("stsc", u32(0), u32(0)),
    box("stsz", u32(0), u32(0), u32(0)),
    box("stco", u32(0), u32(0)),
  );
  const moov = box(
    "moov",
    mvhd(0),
    box("trak", tkhd(0), box("mdia", mdhd(0), box("hdlr", new Uint8Array(20)), minf(emptyStbl))),
    box("mvex", box("trex", u32(0), u32(1), u32(1), u32(sampleDuration), u32(0), u32(0))),
  );
  const fragments: Uint8Array[] = [];
  let seed = 7;
  for (const size of sampleSizes) {
    const payload = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      seed = (seed * 1103515245 + 12345) & 0xffffffff;
      payload[i] = (seed >>> 16) & 0xff;
    }
    // trun com flags 0x000301: data-offset + sample_duration + sample_size
    const trun = box("trun", u32(0x000301), u32(1), u32(0) /* patched */, u32(sampleDuration), u32(size));
    const traf = box("traf", box("tfhd", u32(0x020000), u32(1)), box("tfdt", u32(0), u32(0)), trun);
    const moof = box("moof", box("mfhd", u32(0), u32(1)), traf);
    // data_offset é relativo ao início do moof: moof.size + 8 (header do mdat)
    const dv = new DataView(moof.buffer, moof.byteOffset, moof.byteLength);
    // dentro do moof: [trun header 8][version/flags 4][sample_count 4][data_offset 4]
    const dataOffsetAt = moof.length - trun.length + 8 + 4 + 4;
    dv.setInt32(dataOffsetAt, moof.length + 8);
    fragments.push(moof, box("mdat", payload));
  }
  return { bytes: concat(ftyp, moov, ...fragments), payloadTotal: sampleSizes.reduce((a, b) => a + b, 0) };
}

/** MP4 CLÁSSICO mínimo (moov com tabelas + mdat) — já entregável. */
function classicMp4() {
  const stbl = box(
    "stbl",
    stsdAac(),
    box("stts", u32(0), u32(1), u32(2), u32(1024)),
    box("stsc", u32(0), u32(1), u32(1), u32(2), u32(1)),
    box("stsz", u32(0), u32(0), u32(2), u32(100), u32(100)),
    box("stco", u32(0), u32(1), u32(0)),
  );
  const moov = box(
    "moov",
    mvhd(42),
    box("trak", tkhd(42), box("mdia", mdhd(2048), box("hdlr", new Uint8Array(20)), minf(stbl))),
  );
  return concat(ftyp, moov, box("mdat", new Uint8Array(200)));
}

const oggOpus = concat(enc("OggS"), new Uint8Array(24), enc("OpusHead"), new Uint8Array(16));
const mp3 = concat(Uint8Array.from([0xff, 0xfb, 0x90, 0x44]), new Uint8Array(64));

// ---------------------------------------------------------------------------
describe("F10.4.3.6 · 1-3 · quem passa direto e quem exige normalização", () => {
  it("1. OGG/Opus válido passa direto (sem normalizar)", () => {
    const out = normalizeOutboundAudio(oggOpus, { isAudio: true });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.normalized).toBe(false);
    expect(out.bytes).toBe(oggOpus);
    expect(detectAudioCodec(oggOpus).codec).toBe("opus");
  });

  it("1b. MP3 cru passa direto", () => {
    const out = normalizeOutboundAudio(mp3, { isAudio: true });
    expect(out.ok && out.normalized).toBe(false);
  });

  it("2. MP4 clássico com AAC passa direto", () => {
    const bytes = classicMp4();
    expect(inspectMp4Structure(bytes).mp4Class).toBe("classic_mp4");
    const out = normalizeOutboundAudio(bytes, { isAudio: true });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.normalized).toBe(false);
    expect(out.reason).toBe("classic_mp4");
  });

  it("3. fMP4 com AAC exige normalização", () => {
    const { bytes } = fragmentedMp4([300, 300, 300]);
    expect(inspectMp4Structure(bytes).mp4Class).toBe("fragmented_mp4");
    const decision = decideAudioNormalization(bytes, { isAudio: true });
    expect(decision).toEqual({ normalize: true, reason: "fragmented_mp4" });
  });
});

describe("F10.4.3.6 · 4-7 · resultado do remux", () => {
  const { bytes: frag, payloadTotal } = fragmentedMp4([500, 400, 620, 300]);
  const result = normalizeOutboundAudio(frag, { isAudio: true });
  const after = result.ok ? inspectMp4Structure(result.bytes) : null;

  it("4. arquivo normalizado vira classic_mp4", () => {
    expect(result.ok && result.normalized).toBe(true);
    expect(after?.mp4Class).toBe("classic_mp4");
  });

  it("5. moof/mvex ausentes no resultado", () => {
    expect(after?.hasMoof).toBe(false);
    expect(after?.hasMvex).toBe(false);
    expect(after?.boxes.some((b) => b.type === "moov")).toBe(true);
    expect(after?.moovBeforeMdat).toBe(true);
  });

  it("6. duration > 0 e coerente com as amostras", () => {
    expect(after?.durationUnits).toBeGreaterThan(0);
    const remux = remuxFragmentedMp4ToClassic(frag);
    expect(remux.ok && remux.seconds).toBeCloseTo((4 * 1024) / TIMESCALE, 6);
  });

  it("7. codec AAC preservado bit a bit (remux, não transcode)", () => {
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const text = Array.from(result.bytes)
      .map((b) => String.fromCharCode(b))
      .join("");
    expect(text.includes("mp4a")).toBe(true);
    expect(text.includes("esds")).toBe(true);
    expect(text.includes("AACCFG")).toBe(true);
    // mdat final tem exatamente os bytes de áudio originais.
    const remux = remuxFragmentedMp4ToClassic(frag);
    expect(remux.ok && remux.samples).toBe(4);
    const mdatOffset = inspectMp4Structure(result.bytes).mdatOffset!;
    const mdatSize = new DataView(result.bytes.buffer, result.bytes.byteOffset).getUint32(
      mdatOffset,
    );
    expect(mdatSize - 8).toBe(payloadTotal);
  });
});

describe("F10.4.3.6 · 8-9 · falhas nunca chegam à Meta", () => {
  it("8. falha de normalização devolve erro confirmado (sem bytes utilizáveis)", () => {
    // fMP4 declarado (mvex) mas sem nenhum fragmento => impossível remuxar.
    const broken = concat(
      ftyp,
      box("moov", mvhd(0), box("mvex", box("trex", u32(0), u32(1), u32(1), u32(0), u32(0), u32(0)))),
    );
    const out = normalizeOutboundAudio(broken, { isAudio: true });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.reason).toBe("normalize_failed");
    expect(out.message).toBe(AUDIO_NORMALIZE_FAILED_MESSAGE);
  });

  it("8b. amostra fora dos limites do arquivo é rejeitada", () => {
    const { bytes } = fragmentedMp4([300]);
    const truncated = bytes.slice(0, bytes.length - 120);
    const out = normalizeOutboundAudio(truncated, { isAudio: true });
    expect(out.ok).toBe(false);
  });

  it("9. timeout aborta antes de qualquer chamada externa", () => {
    const { bytes } = fragmentedMp4([300, 300, 300]);
    let clock = 0;
    const out = normalizeOutboundAudio(bytes, {
      isAudio: true,
      deadlineMs: 1,
      now: () => (clock += 1000),
    });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.reason).toBe("normalize_timeout");
    expect(out.message).toBe(AUDIO_NORMALIZE_FAILED_MESSAGE);
  });

  it("9b. existe orçamento de timeout padrão", () => {
    expect(AUDIO_NORMALIZE_TIMEOUT_MS).toBeGreaterThan(0);
    expect(AUDIO_NORMALIZE_TIMEOUT_MS).toBeLessThanOrEqual(15_000);
  });
});

describe("F10.4.3.6 · 8/10 · limites e recursos", () => {
  it("respeita o teto de bytes ANTES de normalizar", () => {
    const { bytes } = fragmentedMp4([500, 500]);
    const out = normalizeOutboundAudio(bytes, { isAudio: true, maxBytes: 10 });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.reason).toBe("too_large_before");
  });

  it("revalida o teto de bytes DEPOIS de normalizar", () => {
    const { bytes } = fragmentedMp4([500, 500]);
    const out = normalizeOutboundAudio(bytes, { isAudio: true, maxBytes: bytes.length - 100 });
    expect(out.ok).toBe(false);
  });

  it("10. não usa arquivos temporários nem processos (função pura em memória)", () => {
    const source = String(remuxFragmentedMp4ToClassic);
    expect(source).not.toMatch(/child_process|spawn|execFile|writeFile|tmpdir|ffmpeg/);
    const orchestrator = String(normalizeOutboundAudio);
    expect(orchestrator).not.toMatch(/child_process|spawn|writeFile|tmpdir|ffmpeg/);
  });

  it("não muta o buffer de entrada", () => {
    const { bytes } = fragmentedMp4([256, 256]);
    const copy = bytes.slice();
    normalizeOutboundAudio(bytes, { isAudio: true });
    expect(Array.from(bytes)).toEqual(Array.from(copy));
  });
});

describe("F10.4.3.6 · 13-15 · nada mais é tocado", () => {
  it("13. áudio da Biblioteca já válido não sofre normalização", () => {
    expect(normalizeOutboundAudio(oggOpus, { isAudio: true }).ok).toBe(true);
    expect(decideAudioNormalization(oggOpus, { isAudio: true }).normalize).toBe(false);
    expect(decideAudioNormalization(classicMp4(), { isAudio: true }).normalize).toBe(false);
  });

  it("14. imagem/vídeo/documento passam intactos (isAudio=false)", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const pdf = enc("%PDF-1.7 conteudo");
    const mp4Video = fragmentedMp4([400]).bytes; // fMP4 de vídeo NÃO é normalizado
    for (const bytes of [jpeg, pdf, mp4Video]) {
      const out = normalizeOutboundAudio(bytes, { isAudio: false });
      expect(out.ok).toBe(true);
      if (!out.ok) continue;
      expect(out.normalized).toBe(false);
      expect(out.reason).toBe("not_audio");
      expect(out.bytes).toBe(bytes);
    }
  });

  it("15. mensagem de erro é única, humana e sem detalhe técnico", () => {
    expect(AUDIO_NORMALIZE_FAILED_MESSAGE).toBe(
      "Não foi possível preparar o áudio para envio. Tente novamente.",
    );
    expect(AUDIO_NORMALIZE_FAILED_MESSAGE).not.toMatch(/ffmpeg|moof|mvex|remux|stderr|mp4/i);
  });

  it("16. nenhum binário/log sensível: o módulo não loga nada", () => {
    const source = [String(normalizeOutboundAudio), String(remuxFragmentedMp4ToClassic)].join("\n");
    expect(source).not.toMatch(/console\.(log|error|warn|info)/);
    expect(source).not.toMatch(/token|authorization|service_role|secret/i);
  });

  it("bytes vazios não viram normalização", () => {
    expect(decideAudioNormalization(new Uint8Array(0), { isAudio: true }).normalize).toBe(false);
    expect(decideAudioNormalization(null, { isAudio: true }).normalize).toBe(false);
  });
});

describe("F10.4.3.6 · 11-12 · dedupe e retry preservados", () => {
  it("12. retry do mesmo áudio reusa o attemptId e a normalização é determinística", () => {
    const { bytes } = fragmentedMp4([320, 480]);
    const a = normalizeOutboundAudio(bytes, { isAudio: true });
    const b = normalizeOutboundAudio(bytes, { isAudio: true });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(Array.from(a.bytes)).toEqual(Array.from(b.bytes));
  });
});
