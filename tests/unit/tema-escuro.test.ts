import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { corEscura, gerarDe, gerarTudo, SAIDA } from "../../scripts/tema-escuro.mjs";

describe("modo escuro do painel (D66)", () => {
  it("o arquivo gerado está em dia com os .css do painel (rode npm run tema:escuro)", () => {
    expect(readFileSync(SAIDA, "utf8")).toBe(gerarTudo());
  });

  it("fundo branco vira escuro, texto escuro vira claro, azul da marca continua", () => {
    const luz = (hex: string | null) => {
      if (!hex) throw new Error("sem cor");
      const n = parseInt(hex.slice(1, 7), 16);
      return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    };
    expect(luz(corEscura([255, 255, 255], 1, "fundo"))).toBeLessThan(0.2);
    expect(luz(corEscura([11, 27, 51], 1, "texto"))).toBeGreaterThan(0.7);
    // azul da marca continua azul (só um pouco mais calmo)
    const azul = corEscura([10, 130, 199], 1, "fundo");
    expect(luz(azul)).toBeGreaterThan(0.3);
    expect(parseInt(azul!.slice(5, 7), 16)).toBeGreaterThan(parseInt(azul!.slice(1, 3), 16));
    // texto branco em botão colorido fica branco
    expect(corEscura([255, 255, 255], 1, "texto")).toBeNull();
  });

  it("copia só as cores, com o seletor preso ao tema escuro", () => {
    const css = gerarDe(".a, .b:hover { color: #0f172a; padding: 4px; background: #fff } @keyframes x { to { color: red } }");
    expect(css).toContain('html[data-tema="escuro"] .a');
    expect(css).toContain('html[data-tema="escuro"] .b:hover');
    expect(css).not.toContain("padding");
    expect(css).not.toContain("keyframes");
  });
});
