import { describe, expect, it } from "vitest";
import { depoimentosSalvos, parseDepoimentos, youtubeId } from "@/lib/domain/depoimentos";

const ID = "dQw4w9WgXcQ";

describe("youtubeId", () => {
  it("aceita os formatos comuns de link", () => {
    for (const l of [
      ID,
      `https://www.youtube.com/watch?v=${ID}`,
      `https://youtube.com/watch?v=${ID}&t=10s`,
      `https://m.youtube.com/watch?v=${ID}`,
      `https://youtu.be/${ID}?si=abc`,
      `https://youtube.com/shorts/${ID}?feature=share`,
      `youtube.com/shorts/${ID}`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube.com/live/${ID}`,
    ]) expect(youtubeId(l), l).toBe(ID);
  });

  it("recusa o que não é vídeo do YouTube", () => {
    for (const l of ["", "abc", "https://vimeo.com/123456", `https://evil.com/watch?v=${ID}`, "https://youtube.com/@canal", `https://youtube.com.evil.com/shorts/${ID}`])
      expect(youtubeId(l), l).toBeNull();
  });
});

describe("parseDepoimentos", () => {
  it("monta a lista e limpa os textos", () => {
    const r = parseDepoimentos([{ link: `https://youtu.be/${ID}`, nome: "  Maria   Silva ", frase: "" }]);
    expect(r.erros).toEqual([]);
    expect(r.lista).toEqual([{ video: ID, nome: "Maria Silva", frase: null }]);
  });

  it("aponta link inválido e repetido; nome é opcional", () => {
    const r = parseDepoimentos([
      { link: ID, nome: "A" },
      { link: `https://youtube.com/shorts/${ID}`, nome: "B" },
      { link: "xx", nome: "C" },
      { link: "aaaaaaaaaaa", nome: " " },
    ]);
    expect(r.erros).toEqual([
      "Vídeo 2: esse vídeo já está na lista.",
      "Vídeo 3: link do YouTube inválido.",
    ]);
    expect(r.lista.map((d) => d.nome)).toEqual(["A", ""]);
  });

  it("dados estranhos no banco não quebram o site", () => {
    expect(depoimentosSalvos(null)).toEqual([]);
    expect(depoimentosSalvos([{ video: ID, nome: "Ana" }, 5])).toEqual([{ video: ID, nome: "Ana", frase: null }]);
  });
});
