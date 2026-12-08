import { describe, expect, it } from "vitest";
import { nextDueOnOrAfter } from "@/lib/domain/billing";
import { reopenTarget } from "@/lib/domain/order-status";

const d = (s: string) => {
  const [year, month, day] = s.split("-").map(Number);
  return { year: year!, month: month!, day: day! };
};

describe("desfazer cancelamento (D67)", () => {
  it("pedido ativado volta para Pronto para ativar (para ligar o número certo)", () => {
    expect(reopenTarget("ativado")).toBe("pronto_para_ativacao");
    expect(reopenTarget("em_ativacao")).toBe("pronto_para_ativacao");
    expect(reopenTarget("pronto_para_ativacao")).toBe("pronto_para_ativacao");
    expect(reopenTarget("em_andamento")).toBe("em_andamento");
    expect(reopenTarget("pendencia")).toBe("pendencia");
  });
  it("pedido que nem foi pago não volta", () => {
    expect(reopenTarget("aguardando_pagamento")).toBeNull();
    expect(reopenTarget("rascunho")).toBeNull();
  });
  it("cobrança refeita: mantém o vencimento antigo se ainda não passou", () => {
    expect(nextDueOnOrAfter(d("2026-12-08"), 8, d("2027-01-08"))).toEqual(d("2027-01-08"));
    expect(nextDueOnOrAfter(d("2026-12-08"), 8, d("2026-12-08"))).toEqual(d("2026-12-08"));
  });
  it("cobrança refeita: vencimento passado vai para o mesmo dia do próximo mês", () => {
    expect(nextDueOnOrAfter(d("2026-12-08"), 5, d("2026-12-05"))).toEqual(d("2027-01-05"));
    expect(nextDueOnOrAfter(d("2026-12-08"), 20, null)).toEqual(d("2026-12-20"));
    // dia 31 em fevereiro → último dia do mês
    expect(nextDueOnOrAfter(d("2027-02-10"), 31, null)).toEqual(d("2027-02-28"));
  });
});
