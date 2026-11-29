/**
 * F10.4.8 — Templates oficiais: parsing, filtro de status, variáveis,
 * prévia e montagem de components. 100% puro (sem rede/banco).
 */
import { describe, expect, it } from "vitest";

import {
  buildTemplateComponents,
  extractPlaceholders,
  findTemplate,
  isSendableStatus,
  normalizeTemplates,
  parseTemplate,
  renderMessageBody,
  renderPreview,
  SENDABLE_TEMPLATE_STATUSES,
  templateDisplayName,
  validateVariables,
  type MetaTemplateRaw,
} from "@/lib/domain/whatsapp-templates";

const approved: MetaTemplateRaw = {
  name: "problema_pedido",
  language: "pt_BR",
  status: "APPROVED",
  category: "UTILITY",
  components: [
    {
      type: "BODY",
      text: "Olá, {{1}}! Precisamos de uma informação para continuar seu pedido {{2}}. Responda esta mensagem.",
    },
    { type: "FOOTER", text: "EngajaEu" },
  ],
};

const noVars: MetaTemplateRaw = {
  name: "retomar_atendimento",
  language: "pt_BR",
  status: "APPROVED",
  components: [{ type: "BODY", text: "Podemos continuar seu atendimento?" }],
};

function withStatus(status: string): MetaTemplateRaw {
  return { ...approved, name: `tpl_${status.toLowerCase()}`, status };
}

describe("F10.4.8 — status enviável", () => {
  it("só aceita APPROVED", () => {
    expect(SENDABLE_TEMPLATE_STATUSES).toEqual(["APPROVED"]);
    expect(isSendableStatus("APPROVED")).toBe(true);
    expect(isSendableStatus("approved")).toBe(true);
  });

  it("rejeita REJECTED", () => {
    expect(isSendableStatus("REJECTED")).toBe(false);
    expect(parseTemplate(withStatus("REJECTED"))).toBeNull();
  });

  it("rejeita PAUSED", () => {
    expect(parseTemplate(withStatus("PAUSED"))).toBeNull();
  });

  it("rejeita DISABLED", () => {
    expect(parseTemplate(withStatus("DISABLED"))).toBeNull();
  });

  it("rejeita PENDING", () => {
    expect(parseTemplate(withStatus("PENDING"))).toBeNull();
  });

  it("rejeita status ausente", () => {
    expect(isSendableStatus(undefined)).toBe(false);
    expect(isSendableStatus(null)).toBe(false);
  });

  it("normalizeTemplates remove tudo que não é enviável", () => {
    const list = normalizeTemplates([
      approved,
      withStatus("REJECTED"),
      withStatus("PAUSED"),
      withStatus("PENDING"),
      withStatus("DISABLED"),
    ]);
    expect(list.map((t) => t.name)).toEqual(["problema_pedido"]);
  });
});

describe("F10.4.8 — parsing", () => {
  it("extrai body, footer e idioma", () => {
    const t = parseTemplate(approved)!;
    expect(t.name).toBe("problema_pedido");
    expect(t.language).toBe("pt_BR");
    expect(t.footerText).toBe("EngajaEu");
    expect(t.category).toBe("UTILITY");
  });

  it("descarta template sem BODY", () => {
    expect(
      parseTemplate({ name: "x", language: "pt_BR", status: "APPROVED", components: [] }),
    ).toBeNull();
  });

  it("descarta template sem nome ou idioma", () => {
    expect(parseTemplate({ ...approved, name: "" })).toBeNull();
    expect(parseTemplate({ ...approved, language: "" })).toBeNull();
  });

  it("aceita HEADER de texto e expõe suas variáveis primeiro", () => {
    const t = parseTemplate({
      ...approved,
      components: [
        { type: "HEADER", format: "TEXT", text: "Pedido {{9}}" },
        { type: "BODY", text: "Olá, {{1}}!" },
      ],
    })!;
    expect(t.headerVariables).toEqual(["9"]);
    expect(t.bodyVariables).toEqual(["1"]);
    expect(t.variables).toEqual(["9", "1"]);
  });

  it("descarta HEADER de mídia (não suportado nesta fase)", () => {
    expect(
      parseTemplate({
        ...approved,
        components: [
          { type: "HEADER", format: "IMAGE" },
          { type: "BODY", text: "Olá" },
        ],
      }),
    ).toBeNull();
  });

  it("descarta botão de URL dinâmica", () => {
    expect(
      parseTemplate({
        ...approved,
        components: [
          { type: "BODY", text: "Olá" },
          { type: "BUTTONS", buttons: [{ type: "URL", text: "Ver", url: "https://x.com/{{1}}" }] },
        ],
      }),
    ).toBeNull();
  });

  it("mantém rótulos de botões estáticos", () => {
    const t = parseTemplate({
      ...approved,
      components: [
        { type: "BODY", text: "Olá" },
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Responder" }] },
      ],
    })!;
    expect(t.buttonLabels).toEqual(["Responder"]);
  });

  it("detecta parameter_format named", () => {
    const t = parseTemplate({
      name: "n",
      language: "pt_BR",
      status: "APPROVED",
      parameter_format: "NAMED",
      components: [{ type: "BODY", text: "Olá, {{nome}}!" }],
    })!;
    expect(t.parameterFormat).toBe("named");
    expect(t.variables).toEqual(["nome"]);
  });

  it("assume positional quando parameter_format ausente", () => {
    expect(parseTemplate(approved)!.parameterFormat).toBe("positional");
  });

  it("ordena por nome e idioma", () => {
    const list = normalizeTemplates([approved, noVars]);
    expect(list.map((t) => t.name)).toEqual(["problema_pedido", "retomar_atendimento"]);
  });

  it("findTemplate exige nome + idioma", () => {
    const list = normalizeTemplates([approved]);
    expect(findTemplate(list, "problema_pedido", "pt_BR")?.name).toBe("problema_pedido");
    expect(findTemplate(list, "problema_pedido", "en_US")).toBeNull();
    expect(findTemplate(list, "outro", "pt_BR")).toBeNull();
  });
});

describe("F10.4.8 — placeholders e variáveis", () => {
  it("extrai na ordem e sem duplicar", () => {
    expect(extractPlaceholders("{{2}} e {{1}} e {{2}}")).toEqual(["2", "1"]);
  });

  it("texto vazio não tem placeholders", () => {
    expect(extractPlaceholders(null)).toEqual([]);
    expect(extractPlaceholders("sem variáveis")).toEqual([]);
  });

  it("bloqueia envio com variável faltando", () => {
    const t = parseTemplate(approved)!;
    const r = validateVariables(t, { "1": "Ana" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missing).toEqual(["2"]);
  });

  it("bloqueia envio com variável só de espaços", () => {
    const t = parseTemplate(approved)!;
    expect(validateVariables(t, { "1": "Ana", "2": "   " }).ok).toBe(false);
  });

  it("libera envio com todas preenchidas", () => {
    const t = parseTemplate(approved)!;
    expect(validateVariables(t, { "1": "Ana", "2": "#1234" }).ok).toBe(true);
  });

  it("template sem variáveis é sempre válido", () => {
    const t = parseTemplate(noVars)!;
    expect(t.variables).toEqual([]);
    expect(validateVariables(t, {}).ok).toBe(true);
  });
});

describe("F10.4.8 — prévia", () => {
  it("substitui variáveis preenchidas", () => {
    const t = parseTemplate(approved)!;
    const preview = renderPreview(t, { "1": "Ana", "2": "#1234" });
    expect(preview).toContain("Olá, Ana!");
    expect(preview).toContain("#1234");
    expect(preview).not.toContain("{{");
  });

  it("mantém placeholder quando vazio", () => {
    const t = parseTemplate(approved)!;
    expect(renderPreview(t, {})).toContain("{{1}}");
  });

  it("inclui header e footer", () => {
    const t = parseTemplate({
      ...approved,
      components: [
        { type: "HEADER", format: "TEXT", text: "Atualização" },
        { type: "BODY", text: "Corpo" },
        { type: "FOOTER", text: "Rodapé" },
      ],
    })!;
    expect(renderPreview(t, {})).toBe("Atualização\n\nCorpo\n\nRodapé");
  });

  it("renderMessageBody respeita o limite de 4096", () => {
    const t = parseTemplate({
      ...approved,
      components: [{ type: "BODY", text: "a".repeat(5000) }],
    })!;
    expect(renderMessageBody(t, {}).length).toBe(4096);
  });

  it("templateDisplayName é legível", () => {
    expect(templateDisplayName(parseTemplate(approved)!)).toBe("problema pedido");
  });
});

describe("F10.4.8 — components do POST /messages", () => {
  it("posicional respeita a ordem dos placeholders", () => {
    const t = parseTemplate(approved)!;
    expect(buildTemplateComponents(t, { "1": "Ana", "2": "#1234" })).toEqual([
      {
        type: "body",
        parameters: [
          { type: "text", text: "Ana" },
          { type: "text", text: "#1234" },
        ],
      },
    ]);
  });

  it("ordem segue o texto, não a ordem das chaves informadas", () => {
    const t = parseTemplate({
      ...approved,
      components: [{ type: "BODY", text: "{{2}} antes de {{1}}" }],
    })!;
    const built = buildTemplateComponents(t, { "1": "um", "2": "dois" });
    expect(built[0].parameters.map((p) => p.text)).toEqual(["dois", "um"]);
  });

  it("header e body geram componentes separados", () => {
    const t = parseTemplate({
      ...approved,
      components: [
        { type: "HEADER", format: "TEXT", text: "Pedido {{1}}" },
        { type: "BODY", text: "Olá, {{2}}!" },
      ],
    })!;
    const built = buildTemplateComponents(t, { "1": "#9", "2": "Ana" });
    expect(built.map((c) => c.type)).toEqual(["header", "body"]);
  });

  it("named inclui parameter_name", () => {
    const t = parseTemplate({
      name: "n",
      language: "pt_BR",
      status: "APPROVED",
      parameter_format: "NAMED",
      components: [{ type: "BODY", text: "Olá, {{nome}}!" }],
    })!;
    expect(buildTemplateComponents(t, { nome: "Ana" })[0].parameters[0]).toEqual({
      type: "text",
      text: "Ana",
      parameter_name: "nome",
    });
  });

  it("template sem variáveis não gera components", () => {
    const t = parseTemplate(noVars)!;
    expect(buildTemplateComponents(t, {})).toEqual([]);
  });

  it("aplica trim nos valores enviados", () => {
    const t = parseTemplate(approved)!;
    const built = buildTemplateComponents(t, { "1": "  Ana  ", "2": "#1" });
    expect(built[0].parameters[0].text).toBe("Ana");
  });
});
