/**
 * Modelos (templates) oficiais da Meta — camada PURA, sem rede nem banco (D47).
 * Trazido do EngajaHub (mesmo dono): normaliza a lista de GET /{waba}/message_templates, só aceita
 * APPROVED, extrai variáveis ({{1}} ou nomeadas), valida, faz a prévia e monta template.components.
 */

/** Único status aceito para envio (documentação vigente da Cloud API). */
export const SENDABLE_TEMPLATE_STATUSES = ["APPROVED"] as const;

export type MetaTemplateButtonRaw = {
  type?: string;
  text?: string;
  url?: string;
};

export type MetaTemplateComponentRaw = {
  type?: string;
  format?: string;
  text?: string;
  buttons?: MetaTemplateButtonRaw[];
};

export type MetaTemplateRaw = {
  id?: string;
  name?: string;
  language?: string;
  status?: string;
  category?: string;
  quality_score?: { score?: string } | null;
  parameter_format?: string;
  components?: MetaTemplateComponentRaw[];
};

export type ParameterFormat = "positional" | "named";

export type InboxTemplate = {
  /** Nome técnico exigido pela Meta no envio. */
  name: string;
  /** Código de idioma (ex.: pt_BR). */
  language: string;
  category: string | null;
  qualityScore: string | null;
  parameterFormat: ParameterFormat;
  headerText: string | null;
  bodyText: string;
  footerText: string | null;
  buttonLabels: string[];
  /** Variáveis do HEADER, na ordem em que aparecem. */
  headerVariables: string[];
  /** Variáveis do BODY, na ordem em que aparecem. */
  bodyVariables: string[];
  /** União ordenada (header primeiro) usada pela UI. */
  variables: string[];
};

/** Extrai placeholders na ordem de aparição, sem duplicar. */
export function extractPlaceholders(text: string | null | undefined): string[] {
  if (!text) return [];
  const out: string[] = [];
  const re = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const key = m[1];
    if (!out.includes(key)) out.push(key);
  }
  return out;
}

export function isSendableStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return (SENDABLE_TEMPLATE_STATUSES as readonly string[]).includes(status.toUpperCase());
}

function componentByType(
  components: MetaTemplateComponentRaw[] | undefined,
  type: string,
): MetaTemplateComponentRaw | undefined {
  return (components ?? []).find((c) => (c.type ?? "").toUpperCase() === type);
}

/**
 * Converte um template cru da Meta em um template exibível/enviável.
 * Retorna `null` quando o template não é suportado nesta fase:
 *  - status diferente de APPROVED;
 *  - sem BODY com texto;
 *  - HEADER de mídia (IMAGE/VIDEO/DOCUMENT/LOCATION);
 *  - botão dinâmico (URL com variável).
 */
export function parseTemplate(raw: MetaTemplateRaw): InboxTemplate | null {
  const name = (raw.name ?? "").trim();
  const language = (raw.language ?? "").trim();
  if (!name || !language) return null;
  if (!isSendableStatus(raw.status)) return null;

  const body = componentByType(raw.components, "BODY");
  const bodyText = (body?.text ?? "").trim();
  if (!bodyText) return null;

  const header = componentByType(raw.components, "HEADER");
  const headerFormat = (header?.format ?? "TEXT").toUpperCase();
  if (header && headerFormat !== "TEXT") return null;
  const headerText = header?.text?.trim() ? header.text.trim() : null;

  const buttons = componentByType(raw.components, "BUTTONS");
  const buttonList = buttons?.buttons ?? [];
  if (buttonList.some((b) => (b.url ?? "").includes("{{"))) return null;

  const footer = componentByType(raw.components, "FOOTER");

  const headerVariables = extractPlaceholders(headerText);
  const bodyVariables = extractPlaceholders(bodyText);

  const parameterFormat: ParameterFormat =
    (raw.parameter_format ?? "").toUpperCase() === "NAMED" ? "named" : "positional";

  return {
    name,
    language,
    category: raw.category ?? null,
    qualityScore: raw.quality_score?.score ?? null,
    parameterFormat,
    headerText,
    bodyText,
    footerText: footer?.text?.trim() ? footer.text!.trim() : null,
    buttonLabels: buttonList.map((b) => (b.text ?? "").trim()).filter((t) => t.length > 0),
    headerVariables,
    bodyVariables,
    variables: [...headerVariables, ...bodyVariables.filter((v) => !headerVariables.includes(v))],
  };
}

/** Normaliza a lista completa: só enviáveis, ordenados por nome + idioma. */
export function normalizeTemplates(list: MetaTemplateRaw[]): InboxTemplate[] {
  const parsed = list
    .map((raw) => parseTemplate(raw))
    .filter((t): t is InboxTemplate => t !== null);
  return parsed.sort((a, b) =>
    a.name === b.name ? a.language.localeCompare(b.language) : a.name.localeCompare(b.name),
  );
}

export function findTemplate(
  list: InboxTemplate[],
  name: string,
  language: string,
): InboxTemplate | null {
  return list.find((t) => t.name === name && t.language === language) ?? null;
}

export type VariableValues = Record<string, string>;

export type VariableValidation =
  | { ok: true }
  | { ok: false; missing: string[]; unknown?: string[] };

/** Todas as variáveis são obrigatórias — a Meta rejeita parâmetros vazios. */
export function validateVariables(
  template: InboxTemplate,
  values: VariableValues,
): VariableValidation {
  const missing = template.variables.filter((key) => !(values[key] ?? "").trim());
  const unknown = Object.keys(values).filter((key) => !template.variables.includes(key));
  if (missing.length > 0) return { ok: false, missing, unknown: unknown.length ? unknown : undefined };
  return { ok: true };
}

function substitute(text: string, values: VariableValues): string {
  return text.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (full, key: string) => {
    const v = values[key];
    return v && v.trim() ? v.trim() : full;
  });
}

/** Prévia amigável (header + body + footer) com variáveis substituídas. */
export function renderPreview(template: InboxTemplate, values: VariableValues = {}): string {
  const parts: string[] = [];
  if (template.headerText) parts.push(substitute(template.headerText, values));
  parts.push(substitute(template.bodyText, values));
  if (template.footerText) parts.push(substitute(template.footerText, values));
  return parts.join("\n\n");
}

/** Texto salvo em `messages.text_body` — é o que o atendente vê na conversa. */
export function renderMessageBody(template: InboxTemplate, values: VariableValues = {}): string {
  return renderPreview(template, values).slice(0, 4096);
}

export type TemplateComponentPayload = {
  type: "header" | "body";
  parameters: Array<{ type: "text"; text: string; parameter_name?: string }>;
};

/**
 * Monta `template.components` do POST /messages.
 * Positional: a ORDEM dos parâmetros é a ordem dos placeholders no texto.
 * Named: cada parâmetro carrega `parameter_name`.
 * Retorna `[]` quando o template não tem variáveis (campo é omitido no envio).
 */
export function buildTemplateComponents(
  template: InboxTemplate,
  values: VariableValues,
): TemplateComponentPayload[] {
  const build = (keys: string[], type: "header" | "body"): TemplateComponentPayload | null => {
    if (keys.length === 0) return null;
    return {
      type,
      parameters: keys.map((key) => ({
        type: "text" as const,
        text: (values[key] ?? "").trim(),
        ...(template.parameterFormat === "named" ? { parameter_name: key } : {}),
      })),
    };
  };
  const out: TemplateComponentPayload[] = [];
  const header = build(template.headerVariables, "header");
  if (header) out.push(header);
  const body = build(template.bodyVariables, "body");
  if (body) out.push(body);
  return out;
}

/** Rótulo curto usado na lista do modal. */
export function templateDisplayName(template: InboxTemplate): string {
  return template.name.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}
