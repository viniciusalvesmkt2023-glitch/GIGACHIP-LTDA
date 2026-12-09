import { describe, expect, it } from "vitest";
import { orderBucket } from "@/lib/domain/order-views";

const now = new Date("2026-12-09T12:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe("abas da tela Pedidos (D69)", () => {
  it("Pix gerado fica em aberto 24 h, depois vai para aguardando pagamento", () => {
    expect(orderBucket({ status: "aguardando_pagamento", createdAt: ago(23) }, now)).toBe("abertos");
    expect(orderBucket({ status: "aguardando_pagamento", createdAt: ago(25) }, now)).toBe("aguardando");
  });
  it("pronto para ativar há mais de 5 dias vai para esperando o cliente", () => {
    expect(orderBucket({ status: "pronto_para_ativacao", createdAt: ago(300), readyAt: ago(4 * 24) }, now)).toBe("abertos");
    expect(orderBucket({ status: "pronto_para_ativacao", createdAt: ago(300), readyAt: ago(6 * 24) }, now)).toBe("esperando");
  });
  it("cliente concluindo conta a partir do pagamento", () => {
    expect(orderBucket({ status: "em_andamento", createdAt: ago(10 * 24), paidAt: ago(2 * 24) }, now)).toBe("abertos");
    expect(orderBucket({ status: "em_andamento", createdAt: ago(10 * 24), paidAt: ago(6 * 24) }, now)).toBe("esperando");
  });
  it("pendência e em ativação ficam sempre em aberto", () => {
    expect(orderBucket({ status: "pendencia", createdAt: ago(30 * 24) }, now)).toBe("abertos");
    expect(orderBucket({ status: "em_ativacao", createdAt: ago(30 * 24) }, now)).toBe("abertos");
  });
  it("ativados ficam em aberto por 7 dias; cancelados e expirados vão para o arquivo", () => {
    expect(orderBucket({ status: "ativado", createdAt: ago(300), activatedAt: ago(3 * 24) }, now)).toBe("abertos");
    expect(orderBucket({ status: "ativado", createdAt: ago(300), activatedAt: ago(8 * 24) }, now)).toBe("ativados");
    for (const status of ["cancelado", "cancelado_reembolso", "expirado", "rascunho"]) {
      expect(orderBucket({ status, createdAt: ago(1) }, now)).toBe("arquivo");
    }
  });
});
