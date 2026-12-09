import { describe, expect, it } from "vitest";
import { availableAt, discountForInvoice, maskPixKey, normalizePixKey, referralBalance } from "@/lib/domain/indicacao";

describe("indicação R$ 50 (D72)", () => {
  it("libera 7 dias depois da ativação", () => {
    expect(availableAt(new Date("2026-12-01T10:00:00Z")).toISOString()).toBe("2026-12-08T10:00:00.000Z");
  });
  it("saldo = liberado − resgatado (cancelado devolve)", () => {
    const rewards = [
      { status: "disponivel", amountCents: 5000 },
      { status: "disponivel", amountCents: 5000 },
      { status: "aguardando", amountCents: 5000 },
      { status: "cancelada", amountCents: 5000 },
      { status: "aplicado", amountCents: null },
    ];
    expect(referralBalance(rewards, [])).toBe(10000);
    expect(referralBalance(rewards, [{ status: "aplicado", amountCents: 3000 }, { status: "cancelado", amountCents: 5000 }])).toBe(7000);
  });
  it("desconto deixa pelo menos R$ 5 na fatura", () => {
    expect(discountForInvoice(12499, 5000)).toBe(5000);
    expect(discountForInvoice(12499, 20000)).toBe(11999);
    expect(discountForInvoice(400, 5000)).toBe(0);
  });
  it("confere a chave Pix", () => {
    expect(normalizePixKey("cpf", "529.982.247-25")).toEqual({ type: "cpf", key: "52998224725" });
    expect(normalizePixKey("cpf", "111.111.111-11")).toBeNull();
    expect(normalizePixKey("celular", "(11) 98765-4321")).toEqual({ type: "celular", key: "+5511987654321" });
    expect(normalizePixKey("email", " Ana@Exemplo.com ")).toEqual({ type: "email", key: "ana@exemplo.com" });
    expect(normalizePixKey("email", "ana@")).toBeNull();
    expect(normalizePixKey("aleatoria", "123e4567-e89b-12d3-a456-426614174000")).not.toBeNull();
    expect(normalizePixKey("banco", "x")).toBeNull();
  });
  it("esconde o meio da chave", () => {
    expect(maskPixKey("email", "ana@exemplo.com")).toBe("an***@exemplo.com");
    expect(maskPixKey("cpf", "52998224725")).toBe("•••4725");
  });
});
