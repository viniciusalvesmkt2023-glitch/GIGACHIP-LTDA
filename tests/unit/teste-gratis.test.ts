import { describe, expect, it } from "vitest";
import { EXEMPLO_IMEIS, isExemplo } from "@/lib/domain/numeros-exemplo";
import { extractDeviceNumbers } from "@/lib/domain/ocr-extract";
import { checkTrialDevice, cleanDeviceIds, parseTrialInput, trialEndsAt, trialRemaining, trialRetryText, trialStepsText, trialTeamText, trialWhatsappText } from "@/lib/domain/teste-gratis";

const ok = { fullName: "  Maria   da Silva ", phone: "(88) 99999-0000", email: "Maria@Exemplo.com", simType: "esim", planSlug: "", aceite: "sim" };

describe("parseTrialInput", () => {
  it("aceita e limpa os dados", () => {
    const r = parseTrialInput(ok);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.fullName).toBe("Maria da Silva");
      expect(r.data.phone).toBe("+5588999990000");
      expect(r.data.email).toBe("maria@exemplo.com");
      expect(r.data.planSlug).toBeUndefined();
    }
  });
  it("aponta cada erro", () => {
    const r = parseTrialInput({ fullName: "Ma", phone: "123", email: "x", simType: "outro", aceite: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["aceite", "email", "fullName", "phone", "simType"]);
  });
  it("exige nome e sobrenome e recusa campos a mais", () => {
    expect(parseTrialInput({ ...ok, fullName: "Maria" }).ok).toBe(false);
    expect(parseTrialInput({ ...ok, status: "convertido" }).ok).toBe(false);
  });
});

describe("prazo do teste", () => {
  it("acaba 3 horas depois de liberar", () => {
    expect(trialEndsAt(new Date("2026-12-22T10:00:00Z")).toISOString()).toBe("2026-12-22T13:00:00.000Z");
  });
  it("mostra quanto falta e quanto passou", () => {
    const fim = new Date("2026-12-23T10:00:00Z");
    expect(trialRemaining(fim, new Date("2026-12-23T06:30:00Z"))).toEqual({ acabou: false, texto: "faltam 3h 30min" });
    expect(trialRemaining(fim, new Date("2026-12-23T10:45:00Z"))).toEqual({ acabou: true, texto: "acabou há 45min" });
  });
});

describe("mensagem do WhatsApp", () => {
  it("usa só o primeiro nome e muda pelo tipo de chip", () => {
    expect(trialWhatsappText("Maria da Silva", "esim")).toContain("Olá, Maria!");
    expect(trialWhatsappText("Maria da Silva", "esim")).toContain("teste grátis de 3 horas");
    expect(trialWhatsappText("Maria da Silva", "physical")).toContain("chip físico");
  });
});

describe("cleanDeviceIds", () => {
  it("guarda só números que passam na conferência", () => {
    const eid = "89049032007008882600118236548765";
    const r = cleanDeviceIds({ eid: `${eid.slice(0, 16)} ${eid.slice(16)}`, imeis: "490154203237518,123,490154203237518", iccid: "8955 1093 0000 0000 0001" });
    expect(r.eid).toBe(eid);
    expect(r.imeis).toEqual(["490154203237518"]);
    expect(r.iccid).toBe("8955109300000000000" + "1");
  });
  it("descarta lixo", () => {
    expect(cleanDeviceIds({ eid: "123", imeis: "", iccid: "777" })).toEqual({ eid: null, imeis: [], iccid: null });
  });
});

describe("conferência do aparelho (D92)", () => {
  const eid = "89049032007008882600118236548765";
  const imeis = ["490154203237518"];
  it("eSIM precisa de EID e IMEI", () => {
    expect(checkTrialDevice("esim", { eid, imeis, iccid: null }).ok).toBe(true);
    expect(checkTrialDevice("esim", { eid: null, imeis, iccid: null })).toMatchObject({ ok: false, message: expect.stringContaining("EID") });
    expect(checkTrialDevice("esim", { eid, imeis: [], iccid: null }).ok).toBe(false);
    expect(checkTrialDevice("physical", { eid: null, imeis: [], iccid: null }).ok).toBe(true);
  });
  it("reconhece o print do passo a passo, mesmo com número lido errado", () => {
    const print = "EID\n\n8904 9032 0000\nIMEI\n\n35 209900\n176148 1\n\nIMEI2\n\n35 209900\n176149 9";
    expect(extractDeviceNumbers(print)).toMatchObject({ exemplo: true, eid: null });
    expect(isExemplo("IMEI 35 209980 176148 1")).toBe(true);
    expect(isExemplo("Passo 3 de 4")).toBe(true);
    expect(checkTrialDevice("esim", { eid, imeis: [EXEMPLO_IMEIS[1]], iccid: null }).ok).toBe(false);
  });
  it("não confunde com um celular de verdade", () => {
    expect(extractDeviceNumbers(`EID ${eid}\nIMEI 490154203237518`)).toMatchObject({ exemplo: false, eid, imeis });
    expect(isExemplo("8955 1093 1234 5678 901")).toBe(false);
  });
  it("mensagens e texto para copiar", () => {
    expect(trialStepsText("Maria da Silva", "esim")).toContain("Adicionar eSIM");
    expect(trialStepsText("Maria da Silva", "physical")).toContain("gavetinha");
    expect(trialRetryText("Maria da Silva", "esim", "https://x/teste-gratis/pedir")).toContain("https://x/teste-gratis/pedir");
    expect(trialTeamText(" Maria da Silva ", "esim", { eid, imeis: [...imeis, "2"], iccid: null })).toBe(`Nome: Maria da Silva\nTipo: eSIM\nEID: ${eid}\nIMEI: 490154203237518`);
    expect(trialTeamText("Maria da Silva", "physical", { eid: null, imeis, iccid: "89551093123456789012" })).toBe("Nome: Maria da Silva\nTipo: Chip físico\nNúmero do chip: 89551093123456789012");
  });
});
