import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  friendlyMetaError, isOptOut, parseMetaWebhook, shouldApplyStatus, verifyMetaSignature, waIdBrasil, windowState,
} from "@/lib/integrations/whatsapp/mapping";

describe("WhatsApp oficial (D47)", () => {
  it("confere a assinatura do aviso da Meta", () => {
    const body = '{"object":"whatsapp_business_account"}';
    const sig = createHmac("sha256", "segredo-do-app").update(body).digest("hex");
    expect(verifyMetaSignature(body, `sha256=${sig}`, "segredo-do-app")).toBe(true);
    expect(verifyMetaSignature(body + " ", `sha256=${sig}`, "segredo-do-app")).toBe(false);
    expect(verifyMetaSignature(body, `sha256=${sig}`, "outro")).toBe(false);
    expect(verifyMetaSignature(body, null, "segredo-do-app")).toBe(false);
  });

  it("normaliza o número brasileiro sempre com o 9 do celular", () => {
    expect(waIdBrasil("558581290832")).toBe("5585981290832"); // a Meta manda sem o 9
    expect(waIdBrasil("5585981290832")).toBe("5585981290832");
    expect(waIdBrasil("+55 (85) 98129-0832")).toBe("5585981290832");
    expect(waIdBrasil("85981290832")).toBe("5585981290832");
    expect(waIdBrasil("558532140000")).toBe("558532140000"); // fixo continua sem o 9
    expect(waIdBrasil("5500981290832")).toBeNull();
    expect(waIdBrasil("")).toBeNull();
  });

  it("janela de 24 h", () => {
    const agora = new Date("2026-11-29T12:00:00Z");
    expect(windowState(null, agora)).toBe("fechada");
    expect(windowState(new Date("2026-11-29T11:00:00Z"), agora)).toBe("fechada");
    expect(windowState(new Date("2026-11-29T12:30:00Z"), agora)).toBe("acabando");
    expect(windowState(new Date("2026-11-30T10:00:00Z"), agora)).toBe("aberta");
  });

  it("tiques só avançam (avisos fora de ordem)", () => {
    expect(shouldApplyStatus("enviada", "entregue")).toBe(true);
    expect(shouldApplyStatus("lida", "entregue")).toBe(false);
    expect(shouldApplyStatus("enviada", "falhou")).toBe(true);
    expect(shouldApplyStatus("entregue", "falhou")).toBe(false);
    expect(shouldApplyStatus("falhou", "lida")).toBe(false);
  });

  it("lê mensagens e status do aviso", () => {
    const body = {
      object: "whatsapp_business_account",
      entry: [{ changes: [{ value: {
        metadata: { phone_number_id: "111" },
        contacts: [{ wa_id: "558581290832", profile: { name: "Karina" } }],
        messages: [
          { id: "wamid.1", from: "558581290832", timestamp: "1764417600", type: "text", text: { body: "Oi, paguei o PIX" } },
          { id: "wamid.2", from: "558581290832", timestamp: "1764417660", type: "image", image: { id: "m1", mime_type: "image/jpeg", caption: "comprovante" } },
        ],
        statuses: [{ id: "wamid.9", status: "read", timestamp: "1764417700" }, { id: "wamid.8", status: "failed", timestamp: "1764417700", errors: [{ code: 131047, title: "Re-engagement message" }] }],
      } }] }],
    };
    const r = parseMetaWebhook(body, "111");
    expect(r.messages).toHaveLength(2);
    expect(r.messages[0]).toMatchObject({ waMessageId: "wamid.1", from: "558581290832", profileName: "Karina", text: "Oi, paguei o PIX" });
    expect(r.messages[1].text).toBe("📷 Foto: comprovante");
    expect(r.messages[1].media).toMatchObject({ kind: "image", id: "m1", mime: "image/jpeg", caption: "comprovante", download: "pendente" });
    expect(r.messages[0].media).toEqual({}); // texto não tem arquivo
    expect(r.statuses).toEqual([
      expect.objectContaining({ waMessageId: "wamid.9", status: "lida", error: null }),
      expect.objectContaining({ waMessageId: "wamid.8", status: "falhou", error: "131047 Re-engagement message" }),
    ]);
    expect(parseMetaWebhook(body, "222").messages).toHaveLength(0); // outro número: ignora
  });

  it("SAIR e erros comuns", () => {
    expect(isOptOut(" Sair ")).toBe(true);
    expect(isOptOut("PARAR")).toBe(true);
    expect(isOptOut("quero sair do plano")).toBe(false);
    expect(friendlyMetaError("131047 Re-engagement message")).toMatch(/24 h/);
    expect(friendlyMetaError("qualquer")).toBeNull();
  });
});
