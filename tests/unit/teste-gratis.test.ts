import { describe, expect, it } from "vitest";
import { EXEMPLO_IMEIS, isExemplo } from "@/lib/domain/numeros-exemplo";
import { extractDeviceNumbers } from "@/lib/domain/ocr-extract";
import { checkTrialDevice, cleanDeviceIds, parseTrialInput, trialCallText, trialEndsAt, trialRemaining, trialRetryText, trialStepsText, trialTeamText } from "@/lib/domain/teste-gratis";
import { ehRefTeste, parseOfertaTeste, refTeste, textosTeste, valorTesteValido } from "@/lib/domain/teste-oferta";

const ok = { fullName: "  Maria   da Silva ", cpf: "529.982.247-25", birthDate: "20/05/1990", intencao: "agora", phone: "(88) 99999-0000", email: "Maria@Exemplo.com", simType: "esim", planSlug: "", aceite: "sim" };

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
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(["aceite", "birthDate", "cpf", "email", "fullName", "intencao", "phone", "simType"]);
  });
  it("exige nome e sobrenome e recusa campos a mais", () => {
    expect(parseTrialInput({ ...ok, fullName: "Maria" }).ok).toBe(false);
    expect(parseTrialInput({ ...ok, status: "convertido" }).ok).toBe(false);
  });
});

describe("quem pode testar (D96)", () => {
  const erro = (o: object) => {
    const r = parseTrialInput({ ...ok, ...o });
    return r.ok ? null : r.errors;
  };
  it("barra menor de 18 e CPF inválido", () => {
    const ano = new Date().getUTCFullYear();
    expect(erro({ birthDate: `01/01/${ano - 16}` })?.birthDate).toContain("18 anos");
    expect(erro({ birthDate: "31/02/1990" })?.birthDate).toContain("inválida");
    expect(erro({ cpf: "111.111.111-11" })?.cpf).toBe("CPF inválido.");
    expect(erro({ intencao: "talvez" })?.intencao).toBe("Escolha uma opção.");
  });
});

describe("oferta do teste (D96)", () => {
  it("lê o formato antigo e o novo, e nunca aceita valor que o Asaas recusa", () => {
    expect(parseOfertaTeste(null)).toEqual({ ligado: false, valorCents: 990 });
    expect(parseOfertaTeste(true)).toEqual({ ligado: true, valorCents: 990 });
    expect(parseOfertaTeste({ ligado: true, valorCents: 0 })).toEqual({ ligado: true, valorCents: 0 });
    expect(parseOfertaTeste({ ligado: true, valorCents: 499 }).valorCents).toBe(990);
    expect([0, 499, 500, 5000, 5001].map(valorTesteValido)).toEqual([true, false, true, true, false]);
  });
  it("só fala em grátis sem taxa", () => {
    expect(textosTeste(990).botao).not.toContain("grátis");
    expect(textosTeste(0).botao).toContain("grátis");
    expect(ehRefTeste(refTeste("x"))).toBe(true);
    expect(ehRefTeste("0f0e")).toBe(false);
    expect(ehRefTeste(null)).toBe(false);
  });
});

describe("mensagem do WhatsApp depois do pedido (D96)", () => {
  it("leva o número do chip ou o IMEI e o EID, ou avisa que a foto vem depois", () => {
    expect(trialCallText(48, true, "physical", { eid: null, imeis: [], iccid: "89550000000000000001" })).toBe("Olá! Paguei o teste nº 48 da Gigachip e quero liberar a minha linha.\n\nNúmero do meu chip: 89550000000000000001");
    expect(trialCallText(48, true, "esim", { eid: "123", imeis: ["456", "789"], iccid: null })).toContain("\n\nIMEI: 456\nEID: 123");
    expect(trialCallText(48, false, "esim", null)).toContain("Vou mandar aqui o print do *#06#.");
  });
});

describe("prazo do teste", () => {
  it("acaba 6 horas depois de liberar", () => {
    expect(trialEndsAt(new Date("2026-12-22T10:00:00Z")).toISOString()).toBe("2026-12-22T16:00:00.000Z");
  });
  it("mostra quanto falta e quanto passou", () => {
    const fim = new Date("2026-12-23T10:00:00Z");
    expect(trialRemaining(fim, new Date("2026-12-23T06:30:00Z"))).toEqual({ acabou: false, texto: "faltam 3h 30min" });
    expect(trialRemaining(fim, new Date("2026-12-23T10:45:00Z"))).toEqual({ acabou: true, texto: "acabou há 45min" });
  });
});

describe("mensagem do WhatsApp", () => {
  it("usa só o primeiro nome e muda pelo tipo de chip", () => {
    expect(trialStepsText("Maria da Silva", "esim")).toContain("Olá, Maria!");
    expect(trialStepsText("Maria da Silva", "esim")).toContain("*6 horas*");
    expect(trialStepsText("Maria da Silva", "physical")).toContain("no seu chip");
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
