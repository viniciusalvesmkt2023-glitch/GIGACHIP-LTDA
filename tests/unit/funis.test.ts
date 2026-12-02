import { describe, expect, it } from "vitest";
import {
  ALL_MESSAGES, BTN, canSendNow, daysOverdue, discountedCents, OVERDUE_DISCOUNT, overdueStepDue, INVITE_REPLY, makeReferralCode, PIX_COUPON, REFERRAL, referralShareText, matchButton, QR_CAPTION, THANKS_REPLY, fillBody, isFunnelTemplate, isMadrugada, maskEmail, messagesOfStep, metaTemplatePayload, sendComponents, STEPS, stepByKey, toMetaBody, varsOf,
} from "@/lib/domain/funis";

const at = (isoSp: string) => new Date(`${isoSp}-03:00`); // horário de Brasília

describe("funis (D51)", () => {
  it("textos viram modelo da Meta com {{1}}, {{2}} na ordem em que aparecem", () => {
    expect(varsOf("Oi {nome}, plano {plano}. {nome}!")).toEqual(["nome", "plano"]);
    expect(toMetaBody("Oi {nome}, plano {plano}. {nome}!")).toBe("Oi {{1}}, plano {{2}}. {{1}}!");
    expect(fillBody("Oi {nome}, pedido {pedido}", { nome: "Ana", pedido: "#9" })).toBe("Oi Ana, pedido #9");
  });

  it("os modelos respeitam as regras da Meta (nome, tamanho, botões)", () => {
    const names = new Set<string>();
    for (const m of ALL_MESSAGES) {
      expect(m.name).toMatch(/^funil_[a-z0-9_]+$/);
      expect(isFunnelTemplate(m.name)).toBe(true);
      expect(names.has(m.name)).toBe(false);
      names.add(m.name);
      expect(toMetaBody(m.body).length).toBeLessThanOrEqual(1024);
      // a Meta não aceita começar/terminar com variável (nem com negrito em volta)
      const semMarcas = m.body.replace(/[*_~.!?\s]+$/u, "").replace(/^[*_~\s]+/u, "");
      expect(semMarcas.startsWith("{")).toBe(false);
      expect(semMarcas.endsWith("}")).toBe(false);
      for (const q of m.quick ?? []) expect(q.length).toBeLessThanOrEqual(25);
      // botões sem emoji/formatação e sem link direto do WhatsApp (a Meta recusa)
      for (const t of [...(m.quick ?? []), m.link?.text ?? "", ...(m.staticLinks ?? []).map((l) => l.text)]) expect(t).not.toMatch(/[\p{Extended_Pictographic}*_~]/u);
      for (const l of m.staticLinks ?? []) expect(l.url).toMatch(/^\/[a-z-]+$/);
      if (m.link) expect(m.link.text.length).toBeLessThanOrEqual(25);
      // nunca dados sensíveis no texto
      expect(m.body).not.toMatch(/cpf|imei|eid|iccid/i);
    }
  });

  it("payload de criação: exemplo das variáveis e botão de link com o final variável", () => {
    const m = ALL_MESSAGES.find((x) => x.name === "funil_pagamento_confirmado")!;
    const p = metaTemplatePayload(m, "https://www.gigachip.com.br/");
    expect(p.language).toBe("pt_BR");
    expect(p.category).toBe("UTILITY");
    const body = p.components[0] as unknown as { text: string; example: { body_text: string[][] } };
    expect(body.text).toContain("{{1}}");
    expect(body.example.body_text[0]).toHaveLength(3);
    const buttons = (p.components[1] as unknown as { buttons: { type: string; url?: string }[] }).buttons;
    expect(buttons[0]).toMatchObject({ type: "URL", url: "https://www.gigachip.com.br/f/{{1}}" });
  });

  it("envio: valores do texto + token do link no botão 0", () => {
    const m = ALL_MESSAGES.find((x) => x.name === "funil_ativacao_ajuda_esim")!;
    const c = sendComponents(m, { nome: "Ana" }, "TOKEN123");
    expect(c).toEqual([
      { type: "body", parameters: [{ type: "text", text: "Ana" }] },
      { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "TOKEN123" }] },
    ]);
    const semLink = sendComponents(ALL_MESSAGES.find((x) => x.name === "funil_contrato_lembrete")!, { nome: "Ana" }, null);
    expect(semLink).toHaveLength(1);
  });

  it("mensagem certa para eSIM, chip físico e madrugada", () => {
    expect(stepByKey("ativacao_10min")!.pick({ simType: "esim", hour: 14 }).name).toBe("funil_ativacao_ajuda_esim");
    expect(stepByKey("ativacao_10min")!.pick({ simType: "physical", hour: 14 }).name).toBe("funil_ativacao_ajuda_chip");
    const assinado = stepByKey("contrato_assinado")!;
    expect(assinado.pick({ simType: "esim", hour: 15 }).name).toBe("funil_contrato_assinado_esim");
    expect(assinado.pick({ simType: "physical", hour: 2 }).name).toBe("funil_contrato_assinado_noite_chip");
    expect(isMadrugada(0)).toBe(true);
    expect(isMadrugada(8)).toBe(true);
    expect(isMadrugada(9)).toBe(false);
    expect(messagesOfStep(assinado)).toHaveLength(4);
  });

  it("horário: lembretes longos só das 8h às 22h; avisos e lembretes de 10 min a qualquer hora", () => {
    const lembrete24h = stepByKey("ativacao_24h")!;
    expect(canSendNow(lembrete24h, at("2026-12-02T23:30:00"))).toBe(false);
    expect(canSendNow(lembrete24h, at("2026-12-02T07:59:00"))).toBe(false);
    expect(canSendNow(lembrete24h, at("2026-12-02T08:00:00"))).toBe(true);
    expect(canSendNow(stepByKey("ativacao_10min")!, at("2026-12-02T03:00:00"))).toBe(true);
    expect(canSendNow(stepByKey("pedido_pago")!, at("2026-12-02T03:00:00"))).toBe(true);
  });

  it("e-mail sempre mascarado", () => {
    expect(maskEmail("mariana.souza@gmail.com")).toBe("ma•••@gmail.com");
    expect(maskEmail("a@b.com")).toBe("a•••@b.com");
    expect(maskEmail("invalido")).toBe("seu e-mail");
  });

  it("passos: avisos de etapa não são lembretes; chaves únicas", () => {
    expect(new Set(STEPS.map((s) => s.key)).size).toBe(STEPS.length);
    expect(stepByKey("pedido_pago")!.reminder).toBe(false);
    expect(stepByKey("contrato_assinado")!.reminder).toBe(false);
    expect(stepByKey("contrato_10min")!.delayMin).toBe(10);
  });

  it("funil 4: botões reconhecidos (com ou sem emoji/acento) e textos dentro dos limites", () => {
    expect(matchButton("Instalei", BTN.instalei)).toBe(true);
    expect(matchButton("instalei ", BTN.instalei)).toBe(true);
    expect(matchButton("Tudo otimo", BTN.tudoOtimo)).toBe(true);
    expect(matchButton("Tudo ótimo 👍", BTN.tudoOtimo)).toBe(true);
    expect(matchButton("Instalei sim, mas o sinal caiu", BTN.instalei)).toBe(false);
    expect(matchButton(null, BTN.instalei)).toBe(false);
    expect(QR_CAPTION("Ana").length).toBeLessThanOrEqual(1024);
    for (const t of Object.values(BTN)) expect(t.length).toBeLessThanOrEqual(20);
    expect(THANKS_REPLY("")).toBe("Que ótimo! 💙 Qualquer coisa, é só chamar aqui.");
  });

  it("funil 4: linha ativa com Área do Cliente (link rastreado) + Comunidade; 'Tudo funcionando?' respeita o horário", () => {
    const m = ALL_MESSAGES.find((x) => x.name === "funil_linha_ativa")!;
    const p = metaTemplatePayload(m, "https://www.gigachip.com.br");
    const buttons = (p.components[1] as unknown as { buttons: { type: string; url?: string }[] }).buttons;
    expect(buttons.map((b) => b.type)).toEqual(["URL", "URL"]);
    expect(buttons[1].url).toBe("https://www.gigachip.com.br/comunidade");
    const tresDias = stepByKey("linha_3dias")!;
    expect(canSendNow(tresDias, at("2026-12-02T23:30:00"))).toBe(false);
    expect(canSendNow(tresDias, at("2026-12-02T10:00:00"))).toBe(true);
  });

  it("funil 1: cupom de 10% só sobre o plano (Watch TV cheia) e passos na ordem certa", () => {
    expect(PIX_COUPON.percent).toBe(10);
    expect(discountedCents(9990, 9990, 10)).toBe(8991); // R$ 99,90 → R$ 89,91
    expect(discountedCents(14990, 9990, 10)).toBe(13991); // plano + Watch TV: desconto só no plano
    expect(discountedCents(150, 1000, 100)).toBe(100); // nunca abaixo de R$ 1,00
    const keys = STEPS.filter((s) => s.funnel === "pix").map((s) => s.key);
    expect(keys).toEqual(["pix_10min", "pix_cupom", "pix_cupom_acabando", "pix_expirou", "pix_pesquisa"]);
    // o "acaba em 4 horas" sai 4 h antes do fim do cupom (oferecido em 1 h, vale 24 h)
    expect(stepByKey("pix_cupom")!.delayMin + PIX_COUPON.hours * 60 - stepByKey("pix_cupom_acabando")!.delayMin).toBe(4 * 60);
    expect(ALL_MESSAGES.find((m) => m.name === "funil_pix_cupom")!.category).toBe("MARKETING");
    expect(ALL_MESSAGES.find((m) => m.name === "funil_pix_pronto")!.category).toBe("UTILITY");
  });

  it("funil 5: código do link pessoal, texto de compartilhar (sem desconto para o amigo) e convite", () => {
    expect(makeReferralCode("Ânderson Souza", "AB9z")).toBe("andersonab9");
    expect(makeReferralCode("Maria", "x")).toBe("mariax00");
    expect(makeReferralCode("123", "k7q")).toBe("gigak7q");
    expect(makeReferralCode("Maximiliano Silva", "a1b2")).toMatch(/^[a-z0-9]{4,20}$/);
    const t = referralShareText("https://www.gigachip.com.br/i/ana7k2");
    expect(t).toContain("https://www.gigachip.com.br/i/ana7k2");
    expect(t).not.toMatch(/desconto|%/);
    expect(INVITE_REPLY("Ana", "https://x/i/ana7k2")).toContain("20% de desconto");
    expect(REFERRAL.percent).toBe(20);
    expect(STEPS.filter((s) => s.funnel === "indicacao").map((s) => s.key)).toEqual(["indicacao_convite", "indicacao_lembrete"]);
  });

  it("funil 6: dias de atraso pelo calendário e cada aviso só no seu dia (sem enxurrada atrasada)", () => {
    expect(daysOverdue("2026-12-01", "2026-12-02")).toBe(1);
    expect(daysOverdue("2026-11-28", "2026-12-03")).toBe(5);
    expect(daysOverdue("2026-12-05", "2026-12-02")).toBe(-3);
    expect(overdueStepDue(1, 1)).toBe(true);
    expect(overdueStepDue(1, 2)).toBe(true); // se o horário não deixou no dia, sai no seguinte
    expect(overdueStepDue(1, 9)).toBe(false); // ligar o funil não dispara aviso velho
    expect(overdueStepDue(5, 5)).toBe(true);
    expect(OVERDUE_DISCOUNT).toEqual({ percent: 20, onceEveryDays: 365 });
    expect(STEPS.filter((s) => s.funnel === "inadimplencia").map((s) => s.code)).toEqual(["6.1", "6.2", "6.3", "6.4", "6.5"]);
    expect(ALL_MESSAGES.find((m) => m.name === "funil_fatura_ultima_chance")!.category).toBe("MARKETING");
  });
});
