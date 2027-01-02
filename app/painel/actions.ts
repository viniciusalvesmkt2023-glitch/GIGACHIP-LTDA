"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { headers } from "next/headers";
import { markContractSignedManually, processQueuedContracts, retryContract, setClicksignAuth, syncContractByDocument } from "@/lib/server/contracts";
import { parseClicksignAuth } from "@/lib/integrations/clicksign/mapping";
import { changeCustomerEmail } from "@/lib/server/customer-admin";
import { sql } from "@/lib/server/db";
import { parseMoneyToCents, parseNumbersPaste } from "@/lib/domain/lines";
import { activateOrder, addAvailableNumbers, setLineCostCents, updateLine } from "@/lib/server/lines";
import { d4sign } from "@/lib/integrations/d4sign/client";
import { clicksign } from "@/lib/integrations/clicksign/client";
import { whatsapp } from "@/lib/integrations/whatsapp/client";
import { redirect } from "next/navigation";
import { revealSensitive, type SensitiveField } from "@/lib/server/admin";
import { decideIdentity } from "@/lib/server/identity";
import { createStaff, forgetStaffDevices, login, logout, requestPasswordReset, requireStaff, resetPassword, staffCount, verifySecondFactor, type StaffRole } from "@/lib/server/staff-auth";
import { env } from "@/lib/server/env";
import { blockCustomer, setMinOverdueCents, syncOverdue, unblockCustomer } from "@/lib/server/inadimplencia";
import { processEmails } from "@/lib/server/email";
import { CARTAO_ACRESCIMO_MAX, parseAcrescimo } from "@/lib/domain/preco-cartao";
import { mercadoPagoConfigured } from "@/lib/integrations/mercadopago/client";
import { setConfigCartao } from "@/lib/server/cartao";
import { TESTE_VALOR_MAX, TESTE_VALOR_MIN, valorTesteValido } from "@/lib/domain/teste-oferta";
import { formatBRL } from "@/lib/domain/money";
import { setOfertaTeste } from "@/lib/server/teste-site";
import { checkOrderPayment } from "@/lib/server/payments";
import { describeSheet, importFromSheet, pushPendingToSheet, setColumnNames, setSheetConfig, setSheetRules, setTemplates, sheetEnabled } from "@/lib/server/planilha";
import { parseRules } from "@/lib/domain/planilha-regras";
import { parseColumnNames, SHEET_FIELDS, spreadsheetIdFromUrl, WRITABLE_FIELDS } from "@/lib/domain/planilha";
import { parseTemplates } from "@/lib/domain/planilha-modelos";
import { cancelWatchTv, markWatchTvActive } from "@/lib/server/watch-tv";
import { sendEsimQr } from "@/lib/server/funis";
import { linkReferralManually } from "@/lib/server/indicacao";
import { parseDepoimentos } from "@/lib/domain/depoimentos";
import { IDENTITY_KINDS, MAX_IDENTITY_FILE_BYTES, sniffImage, type IdentityKind } from "@/lib/domain/image-check";

const IDENTITY_LABEL: Record<IdentityKind, string> = { doc_front: "Documento (frente)", doc_back: "Documento (verso)", selfie: "Selfie" };
import { saveDepoimentos } from "@/lib/server/depoimentos";
import { getAlertEmail, setAlertEmail } from "@/lib/server/avisos";
import { parseAlertEmail } from "@/lib/domain/avisos";
import { emailConfigured, renderAvisoInterno, sendEmailNow } from "@/lib/server/email";

export type FormState = { message?: string; ok?: boolean; value?: string; email?: string; acceptCents?: number };

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};

export async function loginAction(_p: FormState, fd: FormData): Promise<FormState> {
  const r = await login(str(fd, "email"), str(fd, "password"));
  if (!r.ok) return { message: r.message, email: str(fd, "email") };
  redirect(r.mfaDone ? "/painel" : "/painel/2fa");
}

export async function totpAction(_p: FormState, fd: FormData): Promise<FormState> {
  const r = await verifySecondFactor(str(fd, "code"), str(fd, "lembrar") === "sim");
  if (!r.ok) return { message: r.message };
  redirect("/painel");
}

export async function logoutAction() {
  await logout();
  redirect("/painel/entrar");
}

/** Cria o 1º usuário (dono). Só funciona com o token de configuração e com a equipe vazia. */
export async function setupAction(_p: FormState, fd: FormData): Promise<FormState> {
  const token = env().ADMIN_SETUP_TOKEN;
  if (!token || str(fd, "setupToken") !== token) return { message: "Código de configuração inválido." };
  if ((await staffCount()) > 0) return { message: "O painel já foi configurado. Use a tela de entrar." };
  const r = await createStaff({ name: str(fd, "name"), email: str(fd, "email"), password: str(fd, "password"), role: "owner", createdBy: null });
  if (!r.ok) return { message: r.message };
  redirect("/painel/entrar?configurado=1");
}

const ROLES: StaffRole[] = ["admin", "ativador", "atendente", "financeiro", "owner"];

export async function createStaffAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const role = str(fd, "role") as StaffRole;
  if (!ROLES.includes(role)) return { message: "Função inválida." };
  const r = await createStaff({ name: str(fd, "name"), email: str(fd, "email"), password: str(fd, "password"), role, createdBy: me.id });
  return r.ok ? { ok: true, message: "Pessoa adicionada. No 1º acesso ela vai cadastrar o 2FA." } : { message: r.message };
}

/** Equipe: esquecer os computadores lembrados no 2FA de uma pessoa (D65). Só o dono. */
export async function forgetDevicesAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const n = await forgetStaffDevices(me.id, str(fd, "staffId"));
  refresh();
  return { ok: true, message: n ? "Pronto: o código do 2FA volta a ser pedido." : "Nenhum computador lembrado." };
}

export async function decideIdentityAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const orderId = str(fd, "orderId");
  const approve = str(fd, "decision") === "aprovar";
  const reason = str(fd, "reason").trim();
  if (!approve && reason.length < 5) return { message: "Explique o motivo para o cliente (ex.: foto do documento ilegível)." };
  const r = await decideIdentity(orderId, me.id, approve ? { approve: true } : { approve: false, reason });
  refresh();
  return r.ok
    ? { ok: true, message: approve ? "Identidade aprovada." : "Cliente será orientado a enviar novas fotos." }
    : { message: r.message };
}

export async function revealAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const field = str(fd, "field") as SensitiveField;
  if (!["cpf", "imei", "eid", "iccid"].includes(field)) return { message: "Campo inválido." };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const value = await revealSensitive(me, str(fd, "orderId"), field, ip);
  return value ? { ok: true, value } : { message: "Não informado." };
}

export async function retryContractAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  await retryContract(str(fd, "orderId"), me.id);
  const r = await processQueuedContracts(1);
  refresh();
  if (r.skipped) return { message: `Contrato na fila (${r.skipped}). Será enviado automaticamente.` };
  return r.sent ? { ok: true, message: "Contrato enviado ao cliente." } : { message: "Não foi possível enviar agora. Veja o erro abaixo; o sistema tenta de novo sozinho." };
}

export async function syncContractAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const [c] = await sql()<{ uuid: string | null; provider: string }[]>`
    select provider_document_uuid as uuid, provider from public.contracts where order_id = ${str(fd, "orderId")}`;
  if (!c?.uuid) return { message: "O contrato ainda não foi enviado." };
  const nome = c.provider === "clicksign" ? "Clicksign" : "D4Sign";
  const SITUACAO: Record<string, string> = { signed: "assinado", sent: "aguardando a assinatura do cliente", refused: "cancelado/recusado" };
  try {
    const r = await syncContractByDocument(c.uuid, "staff", me.id);
    refresh();
    return { ok: true, message: `Situação na ${nome}: ${r.ok ? (SITUACAO[r.status] ?? r.status) : r.reason}.` };
  } catch (e) {
    return { message: `Não foi possível consultar a ${nome}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Pedido parado em "aguardando pagamento": pergunta direto ao Asaas (D85) ou ao Mercado Pago (D94). */
export async function checkPaymentAction(_p: FormState, fd: FormData): Promise<FormState> {
  // Aceitar um valor pago diferente do pedido: só dono/administrador
  const aceitar = /^\d{1,7}$/.test(str(fd, "aceitar")) ? Number(str(fd, "aceitar")) : undefined;
  const me = await requireStaff(aceitar === undefined ? ["owner", "admin", "ativador", "financeiro"] : ["owner", "admin"]);
  try {
    const r = await checkOrderPayment(me, str(fd, "orderId"), aceitar);
    if (r.paid) after(() => processEmails(2).catch((e) => console.error(`[e-mails] ${e}`)));
    refresh();
    return { ok: r.ok, message: r.message, acceptCents: ["owner", "admin"].includes(me.role) ? r.differentCents : undefined };
  } catch (e) {
    return { message: `Não foi possível conferir agora: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** "Assinou fora do sistema": avança contrato + identidade (D46). Só dono/administrador. */
export async function manualSignAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin"]);
  if (str(fd, "conferi") !== "sim") return { message: "Marque que conferiu o documento e o rosto do cliente." };
  const file = fd.get("pdf");
  let pdf: Uint8Array | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 15 * 1024 * 1024) return { message: "O PDF passa de 15 MB." };
    pdf = new Uint8Array(await file.arrayBuffer());
  }
  // Fotos do documento e selfie que o cliente mandou pelo WhatsApp (opcionais, já reduzidas no navegador)
  const images: { kind: IdentityKind; mime: string; bytes: Buffer }[] = [];
  for (const kind of IDENTITY_KINDS) {
    const f = fd.get(kind);
    if (!(f instanceof File) || f.size === 0) continue;
    if (f.size > MAX_IDENTITY_FILE_BYTES) return { message: `A foto "${IDENTITY_LABEL[kind]}" ficou grande demais. Tente outra.` };
    const bytes = Buffer.from(await f.arrayBuffer());
    const mime = sniffImage(bytes);
    if (!mime) return { message: `A foto "${IDENTITY_LABEL[kind]}" precisa ser JPG, PNG ou WEBP.` };
    images.push({ kind, mime, bytes });
  }
  const r = await markContractSignedManually(me.id, str(fd, "orderId"), { reason: str(fd, "motivo"), pdf, images });
  refresh();
  return r;
}

export async function testWhatsAppAction(): Promise<FormState> {
  await requireStaff(["owner"]);
  try {
    const info = await whatsapp.phoneInfo();
    return { ok: true, message: `A Meta respondeu: número ${info.display ?? "?"} (${info.name ?? "sem nome"}), qualidade ${info.quality ?? "—"}.` };
  } catch (e) {
    return { message: `A Meta não aceitou: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function testClicksignAction(): Promise<FormState> {
  await requireStaff(["owner"]);
  try {
    await clicksign.ping();
    return { ok: true, message: "A Clicksign respondeu: a chave está certa." };
  } catch (e) {
    return { message: `A Clicksign não aceitou: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function listSafesAction(): Promise<FormState> {
  await requireStaff(["owner"]);
  try {
    const safes = await d4sign.listSafes();
    const list = safes.map((s) => `${s["name-safe"] ?? s.name_safe ?? "(sem nome)"}: ${s.uuid_safe}`).join("\n");
    return { ok: true, value: list || "Nenhum cofre encontrado." };
  } catch (e) {
    return { message: `Falha ao falar com a D4Sign: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function changeEmailAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await changeCustomerEmail(me, str(fd, "orderId"), str(fd, "email"));
  refresh();
  return { ok: r.ok, message: r.messages.join(" ") };
}

export async function activateLineAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const sale = parseMoneyToCents(str(fd, "salePrice"));
  const cost = parseMoneyToCents(str(fd, "cost"));
  if (sale === null || cost === null) return { message: "Confira os valores de venda e do gestor." };
  if (!str(fd, "lineId")) return { message: "Escolha o número disponível." };
  const r = await activateOrder(me, str(fd, "orderId"), {
    lineId: str(fd, "lineId"),
    iccid: str(fd, "iccid"),
    smartDados: str(fd, "smartDados").trim(),
    salePriceCents: sale,
    costCents: cost,
  });
  refresh();
  // E-mail "Sua linha está ativa" sai na hora (sem esperar a rotina de 10 min)
  if (r.ok) after(() => processEmails(3).then(() => undefined).catch((e) => console.error(`[e-mails] ${e instanceof Error ? e.message : e}`)));
  after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
  return { ok: r.ok, message: r.message };
}

/** Indicação (D54): vincular na mão quem indicou o pedido. */
export async function linkReferralAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin"]);
  const r = await linkReferralManually(me, str(fd, "orderId"), str(fd, "quem"));
  refresh();
  return r;
}

/** Funil 4 (D52): QR code do eSIM pelo WhatsApp oficial. */
export async function sendEsimQrAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const f = fd.get("qr");
  if (!(f instanceof File) || f.size === 0) return { message: "Escolha o PDF da Vivo com o QR code." };
  const r = await sendEsimQr(me, str(fd, "orderId"), { bytes: new Uint8Array(await f.arrayBuffer()), mime: f.type });
  refresh();
  return { ok: r.ok, message: r.message };
}

export async function markWatchTvAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await markWatchTvActive(me, str(fd, "orderId"));
  refresh();
  return r;
}

export async function cancelWatchTvAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin"]);
  if (str(fd, "confirmo") !== "sim") return { message: "Marque que confirmou com o cliente." };
  const r = await cancelWatchTv(me, str(fd, "orderId"));
  refresh();
  return r;
}

export async function addNumbersAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin"]);
  const { rows, invalid } = parseNumbersPaste(str(fd, "numbers"), str(fd, "vivoLogin").trim() || null);
  if (!rows.length) return { message: "Nenhum número válido encontrado." + (invalid.length ? ` Linhas ignoradas: ${invalid.length}.` : "") };
  const r = await addAvailableNumbers(me, rows);
  refresh();
  const parts = [`${r.added} número(s) adicionado(s) como disponível.`];
  if (r.duplicated.length) parts.push(`${r.duplicated.length} já estava(m) cadastrado(s).`);
  if (invalid.length) parts.push(`${invalid.length} linha(s) ignorada(s) por número inválido.`);
  return { ok: true, message: parts.join(" ") };
}

export async function setCostAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const cents = parseMoneyToCents(str(fd, "cost"));
  if (cents === null) return { message: "Valor inválido. Use, por exemplo, 30,00." };
  await setLineCostCents(me, cents);
  refresh();
  return { ok: true, message: "Valor do gestor atualizado. Vale para as próximas ativações." };
}

/** Cartão no site (D94): liga/desliga e acréscimo. Vale para as próximas compras. */
export async function setCartaoAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const acrescimo = parseAcrescimo(str(fd, "acrescimo"));
  if (acrescimo === null) return { message: `Digite um número de 0 a ${CARTAO_ACRESCIMO_MAX} (ex.: 5 ou 4,99).` };
  const ligado = str(fd, "ligado") === "sim";
  if (ligado && !mercadoPagoConfigured()) return { message: "Faltam as chaves do Mercado Pago na Vercel. Veja em Integrações." };
  await setConfigCartao(me, { ligado, acrescimo });
  refresh();
  return { ok: true, message: ligado ? "Salvo. O cartão está à venda no site." : "Salvo. O cartão não aparece no site." };
}

/** Mostra ou esconde o teste no site (D95) e define a taxa (D96). */
export async function setTesteSiteAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const ligado = str(fd, "ligado") === "sim";
  const cents = parseMoneyToCents(str(fd, "valor"));
  if (cents === null || !valorTesteValido(cents)) {
    return { message: `Digite um valor de ${formatBRL(TESTE_VALOR_MIN)} a ${formatBRL(TESTE_VALOR_MAX)} (o Asaas não cobra menos que isso), ou 0 para deixar grátis.` };
  }
  await setOfertaTeste(me, { ligado, valorCents: cents });
  refresh();
  return { ok: true, message: !ligado ? "Salvo. O teste não aparece no site." : cents ? `Salvo. O teste está no site por ${formatBRL(cents)}.` : "Salvo. O teste está no site, grátis." };
}

export async function setClicksignAuthAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const v = str(fd, "auth");
  if (v !== "facial_biometrics" && v !== "selfie_documento") return { message: "Escolha uma das opções." };
  await setClicksignAuth(me.id, parseClicksignAuth(v));
  refresh();
  return { ok: true, message: "Salvo. Vale para os próximos contratos enviados." };
}

export async function setMinOverdueAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const cents = parseMoneyToCents(str(fd, "minimo"));
  if (cents === null) return { message: "Valor inválido. Use, por exemplo, 100,00 (ou 0,00 para considerar todas)." };
  await setMinOverdueCents(me, cents);
  refresh();
  return { ok: true, message: "Salvo. A Inadimplência já considera só cobranças a partir desse valor." };
}

export async function blockCustomerAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await blockCustomer(me, str(fd, "customerId"), str(fd, "lineId") || null);
  refresh();
  after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
  return r;
}

export async function unblockCustomerAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await unblockCustomer(me, str(fd, "blockId"));
  refresh();
  after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
  return r;
}

export async function syncOverdueAction(): Promise<FormState> {
  await requireStaff(["owner", "admin", "ativador", "financeiro"]);
  try {
    const r = await syncOverdue({ force: true });
    refresh();
    return { ok: true, message: r.skipped ? "Atualizado." : `Atualizado: ${r.overdue} cobrança(s) vencida(s) no Asaas.` };
  } catch (e) {
    return { message: `Não foi possível falar com o Asaas: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function setSheetConfigAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const id = spreadsheetIdFromUrl(str(fd, "url"));
  if (!id) return { message: "Cole o link da planilha (o endereço que aparece no navegador quando ela está aberta)." };
  await setSheetConfig(me, { spreadsheetId: id, tab: str(fd, "tab").trim() || null });
  refresh();
  return { ok: true, message: "Planilha salva. Agora clique em “Testar planilha” em Integrações." };
}

export async function setSheetRulesAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  let raw: unknown;
  try {
    raw = JSON.parse(str(fd, "rules") || "[]");
  } catch {
    return { message: "Não consegui ler as regras. Recarregue a página e tente de novo." };
  }
  const { rules, errors } = parseRules(raw);
  if (errors.length) return { message: errors.join(" ") };
  await setSheetRules(me, rules);
  refresh();
  return { ok: true, message: `Regras salvas (${rules.length}). Valem a partir da próxima ativação, bloqueio ou desbloqueio.` };
}

export async function setColumnNamesAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const { names, errors } = parseColumnNames(Object.fromEntries(SHEET_FIELDS.map((f) => [f, str(fd, f)])));
  if (errors.length) return { message: errors.join(" ") };
  await setColumnNames(me, names);
  refresh();
  return { ok: true, message: "Nomes salvos. Confira em Integrações → “Testar planilha” se cada coluna foi achada." };
}

export async function setTemplatesAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const { templates, errors } = parseTemplates(Object.fromEntries(WRITABLE_FIELDS.map((f) => [f, str(fd, f)])));
  if (errors.length) return { message: errors.join(" ") };
  await setTemplates(me, templates);
  refresh();
  return { ok: true, message: "Salvo. Vale a partir da próxima ativação (o que já está na planilha não muda)." };
}

export async function testSheetAction(): Promise<FormState> {
  await requireStaff(["owner"]);
  try {
    const d = await describeSheet();
    if (!d.tabs.length) return { message: `Abri a planilha “${d.title}”, mas não achei nenhuma aba com a coluna “Número” no cabeçalho. Se o gestor mudou o nome dessa coluna, informe o nome novo em Configurações → Nomes das colunas.` };
    const text = d.tabs
      .map((t) =>
        [
          `Aba “${t.title}” (cabeçalho na linha ${t.headerRow})`,
          `  ${t.columns.join(" · ")}`,
          t.missing.length ? `  ⚠ Não achei: ${t.missing.join(", ")} (essas colunas não serão preenchidas — se o gestor mudou o nome, ajuste em Configurações → Nomes das colunas)` : null,
          `  ${t.total} números: ${t.disponiveis} disponíveis · ${t.clientes} com cliente${t.problems.length ? ` · ${t.problems.length} com problema` : ""}`,
          t.invalid.length ? `  ⚠ Número inválido nas linhas: ${t.invalid.join(", ")}` : null,
          t.problems.length ? `  ⚠ Fora da lista de disponíveis (arrume na planilha):\n${t.problems.slice(0, 15).map((x) => `     • ${x}`).join("\n")}${t.problems.length > 15 ? `\n     … e mais ${t.problems.length - 15}` : ""}` : null,
          t.ruleColumnsMissing.length ? `  ⚠ Regras de Configurações: não achei a coluna ${t.ruleColumnsMissing.map((c) => `“${c}”`).join(", ")} nesta aba (a regra é ignorada aqui)` : null,
          t.duplicates.length ? `  ⚠ Número repetido (o sistema não escreve nele): linhas ${t.duplicates.map((d) => d.join(" e ")).join("; ")}` : null,
        ].filter(Boolean).join("\n"),
      )
      .join("\n\n");
    return { ok: true, message: `Conectado à planilha “${d.title}”. Nada foi alterado.`, value: text };
  } catch (e) {
    return { message: `Não consegui abrir a planilha: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function importSheetAction(): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  try {
    const r = await importFromSheet(me);
    after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
    refresh();
    return {
      ok: true,
      message: `Planilha lida: ${r.numeros} números. Novos disponíveis: ${r.novosDisponiveis} · novos clientes: ${r.novosClientes} · atualizados: ${r.atualizados}${r.liberados ? ` · voltaram a ficar livres: ${r.liberados}` : ""}${r.inconsistentes ? ` · com problema na planilha (fora da lista): ${r.inconsistentes} — veja em Integrações → Testar planilha` : ""}.`,
    };
  } catch (e) {
    return { message: `Não consegui ler a planilha: ${e instanceof Error ? e.message : String(e)}` };
  }
}

export async function retrySheetAction(_p: FormState, fd: FormData): Promise<FormState> {
  await requireStaff(["owner", "admin", "ativador"]);
  await sql()`update public.lines set sheet_pending = true where id = ${str(fd, "lineId")}`;
  const r = await pushPendingToSheet();
  refresh();
  return "error" in r && r.error ? { message: r.error } : { ok: true, message: "Tentei escrever de novo na planilha." };
}

/** "Esqueci minha senha": resposta sempre igual (não revela se o e-mail é da equipe). */
export async function forgotPasswordAction(_p: FormState, fd: FormData): Promise<FormState> {
  const email = str(fd, "email");
  try {
    await requestPasswordReset(email);
  } catch (e) {
    console.error(`[painel] falha ao enviar link de senha: ${e instanceof Error ? e.message : e}`);
  }
  return {
    ok: true,
    email,
    message: "Se este e-mail for da equipe, enviamos um link para criar uma senha nova. Ele vale por 30 minutos — confira também o spam.",
  };
}

export async function resetPasswordAction(_p: FormState, fd: FormData): Promise<FormState> {
  const r = await resetPassword(str(fd, "token"), str(fd, "password"), str(fd, "confirm"));
  if (!r.ok) return { message: r.message };
  redirect("/painel/entrar?senha=1");
}

export async function updateLineAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const money = (k: string) => {
    const v = str(fd, k).trim();
    return v ? parseMoneyToCents(v) : null;
  };
  const sale = money("salePrice");
  const cost = money("cost");
  if ((str(fd, "salePrice").trim() && sale === null) || (str(fd, "cost").trim() && cost === null)) {
    return { message: "Confira os valores em R$ (ex.: 124,99)." };
  }
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(fd, k)) ? str(fd, k) : null);
  const text = (k: string) => str(fd, k).trim() || null;
  const writeToSheet = await sheetEnabled();
  const r = await updateLine(
    me,
    str(fd, "lineId"),
    {
      customer: text("customer"),
      iccid: str(fd, "iccid").replace(/\s/g, "") || null,
      smartDados: text("smartDados"),
      activatedOn: date("activatedOn"),
      salePriceCents: sale,
      costCents: cost,
      dueDate: date("dueDate"),
      notes: text("notes"),
    },
    writeToSheet,
  );
  if (r.ok && writeToSheet) after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
  refresh();
  return { ok: r.ok, message: r.message };
}

export async function setDepoimentosAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  let raw: unknown;
  try {
    raw = JSON.parse(str(fd, "lista") || "[]");
  } catch {
    return { message: "Não consegui ler a lista. Recarregue a página e tente de novo." };
  }
  const { lista, erros } = parseDepoimentos(raw);
  if (erros.length) return { message: erros.join(" ") };
  await saveDepoimentos(me, lista);
  refresh();
  return {
    ok: true,
    message: lista.length ? `Salvo! ${lista.length} vídeo(s) já aparecem no site.` : "Salvo. A seção de depoimentos saiu do site (lista vazia).",
  };
}

export async function setAlertEmailAction(_p: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff(["owner"]);
  const r = parseAlertEmail(str(fd, "email"));
  if (!r.ok) return { message: "E-mail inválido." };
  await setAlertEmail(me, r.email);
  refresh();
  return { ok: true, message: r.email ? "Salvo. Os avisos vão para esse e-mail." : "Salvo. Avisos por e-mail desligados." };
}

export async function testAlertEmailAction(): Promise<FormState> {
  await requireStaff(["owner"]);
  if (!emailConfigured()) return { message: "O envio de e-mails ainda não está configurado (Resend) na Vercel." };
  const to = await getAlertEmail();
  if (!to) return { message: "Salve um e-mail primeiro." };
  try {
    await sendEmailNow(
      to,
      renderAvisoInterno({
        title: "Teste de aviso da Gigachip",
        lines: ["Se você recebeu este e-mail, os avisos do painel estão funcionando."],
        link: `${env().APP_URL.replace(/\/$/, "")}/painel`,
        linkLabel: "Abrir o painel",
      }),
    );
    return { ok: true, message: `E-mail de teste enviado para ${to}. Confira a caixa de entrada (e o spam).` };
  } catch (e) {
    return { message: `Não consegui enviar: ${e instanceof Error ? e.message : String(e)}` };
  }
}
