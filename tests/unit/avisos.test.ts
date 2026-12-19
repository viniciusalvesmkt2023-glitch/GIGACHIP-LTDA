import { describe, expect, it } from "vitest";
import { parseAlertEmail } from "@/lib/domain/avisos";

describe("parseAlertEmail", () => {
  it("aceita e-mail válido e deixa em minúsculas", () => {
    expect(parseAlertEmail("  Dono@Exemplo.com.br ")).toEqual({ ok: true, email: "dono@exemplo.com.br" });
  });
  it("vazio desliga os avisos", () => {
    expect(parseAlertEmail("   ")).toEqual({ ok: true, email: null });
  });
  it("recusa o que não é e-mail", () => {
    for (const v of ["dono", "dono@", "@exemplo.com", "dono@exemplo", "a b@c.com"]) expect(parseAlertEmail(v).ok, v).toBe(false);
  });
});
