import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseAcrescimo, parseConfigCartao, precoCartaoCents } from "@/lib/domain/preco-cartao";
import {
  assinaturaReal, avisoValido, cobrancaMp, descricaoAssinatura, diaSp, ehCobrancaMp, estadoCartao, motivoRecusa, situacaoPagamento,
} from "@/lib/integrations/mercadopago/mapping";

describe("preço no cartão (D94)", () => {
  it("soma o acréscimo e termina em ,99", () => {
    expect(precoCartaoCents(12499, 5)).toBe(13199);
    expect(precoCartaoCents(14999, 5)).toBe(15799);
    expect(precoCartaoCents(17999, 5)).toBe(18899);
    expect(precoCartaoCents(5000, 5)).toBe(5299);
  });
  it("nunca fica abaixo do Pix com a taxa, nem mais de R$ 1 acima dela", () => {
    for (let pix = 1000; pix < 40000; pix += 137) {
      const v = precoCartaoCents(pix, 4.99);
      expect(v).toBeGreaterThanOrEqual(Math.round(pix * 1.0499));
      expect(v - Math.round(pix * 1.0499)).toBeLessThan(100);
      expect(v % 100).toBe(99);
    }
  });
  it("sem acréscimo é o preço do Pix", () => expect(precoCartaoCents(12490, 0)).toBe(12490));
  it("lê o que o dono digita", () => {
    expect(parseAcrescimo("4,99")).toBe(4.99);
    expect(parseAcrescimo(" 5% ")).toBe(5);
    for (const ruim of ["", "abc", "-1", "16", "5,123"]) expect(parseAcrescimo(ruim)).toBeNull();
  });
  it("sem configuração salva, o cartão fica desligado", () => {
    expect(parseConfigCartao(undefined)).toEqual({ ligado: false, acrescimo: 5 });
    expect(parseConfigCartao({ ligado: "sim", acrescimo: 900 })).toEqual({ ligado: false, acrescimo: 5 });
    expect(parseConfigCartao({ ligado: true, acrescimo: 0 })).toEqual({ ligado: true, acrescimo: 0 });
  });
});

describe("Mercado Pago", () => {
  it("só pagamento aprovado confirma", () => {
    expect(situacaoPagamento("approved")).toBe("confirmed");
    for (const s of ["pending", "in_process", "authorized"]) expect(situacaoPagamento(s)).toBe("pending");
    expect(situacaoPagamento("rejected")).toBe("recusado");
    expect(situacaoPagamento("refunded")).toBe("refunded");
    expect(situacaoPagamento("charged_back")).toBe("chargeback");
    expect(situacaoPagamento("processed")).toBeNull();
  });
  it("confere a assinatura do aviso", () => {
    const secret = "segredo-de-teste";
    const v1 = createHmac("sha256", secret).update("id:abc123;request-id:req-1;ts:1704908010;").digest("hex");
    const base = { signature: `ts=1704908010,v1=${v1}`, requestId: "req-1", dataId: "ABC123" };
    expect(avisoValido(base, secret)).toBe(true);
    expect(avisoValido(base, "outro")).toBe(false);
    expect(avisoValido({ ...base, dataId: "abc124" }, secret)).toBe(false);
    expect(avisoValido({ ...base, requestId: "req-2" }, secret)).toBe(false);
    expect(avisoValido({ ...base, signature: `ts=1704908011,v1=${v1}` }, secret)).toBe(false);
    for (const signature of [null, "", "ts=1", "v1=zz", "ts=1,v1=abc"]) expect(avisoValido({ ...base, signature }, secret)).toBe(false);
  });
  it("estado do cartão no pedido", () => {
    expect(estadoCartao(null)).toBe("digitar");
    expect(estadoCartao("mp-criando:x")).toBe("confirmando");
    expect(estadoCartao("mp-recusado:x")).toBe("recusado");
    expect(estadoCartao("2c938084")).toBe("confirmando");
    expect([null, "mp-criando:x", "mp-recusado:x", "2c938084"].map(assinaturaReal)).toEqual([false, false, false, true]);
  });
  it("ids e textos", () => {
    expect(ehCobrancaMp(cobrancaMp(123))).toBe(true);
    expect(ehCobrancaMp("pay_1")).toBe(false);
    expect(diaSp("2027-01-30T01:00:00.000Z")).toBe("2027-01-29");
    expect(diaSp("nada")).toBeNull();
    const d = descricaoAssinatura("Plano com um nome comprido demais para caber na fatura", true, "#1234");
    expect(d.length).toBeLessThanOrEqual(60);
    expect(d.endsWith(" + Watch TV - pedido 1234")).toBe(true);
  });
});

describe("motivo da recusa para a equipe", () => {
  it("separa chave trocada, fraude, limite e validação", () => {
    expect(motivoRecusa("Card token service not found")).toMatch(/mesma aplicação/);
    expect(motivoRecusa("cc_rejected_high_risk")).toMatch(/fraude/);
    expect(motivoRecusa("cc_rejected_insufficient_amount")).toMatch(/limite/);
    expect(motivoRecusa("rejected · CC_VAL_433 Credit card validation has failed")).toMatch(/validação/);
    expect(motivoRecusa(null)).toBe("Motivo não identificado");
  });
});
