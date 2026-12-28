import { describe, expect, it } from "vitest";
import { cleanDeviceIds, parseTrialInput, trialEndsAt, trialRemaining, trialWhatsappText } from "@/lib/domain/teste-gratis";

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
