"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { requireStaff } from "@/lib/server/staff-auth";
import { closeOrder, reopenOrder, resolvePendencia } from "@/lib/server/pedido-acoes";
import { swapOrderLine } from "@/lib/server/lines";
import { processEmails } from "@/lib/server/email";
import { pushPendingToSheet, sheetEnabled } from "@/lib/server/planilha";
import { parseDeviceForm, type DeviceErrors } from "@/lib/domain/device-input";
import { getAreaView, saveDevice } from "@/lib/server/customer-area";
import { processQueuedContracts } from "@/lib/server/contracts";

export type MenuState = { ok?: boolean; message?: string };

/** Menu "⋮" (D59): cancelado ou reembolsado — só dono e administrador. */
export async function closeOrderAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin"]);
  const to = fd.get("to") === "cancelado_reembolso" ? "cancelado_reembolso" : "cancelado";
  const r = await closeOrder(me, String(fd.get("orderId") ?? ""), to, String(fd.get("motivo") ?? ""));
  return r; // a tela atualiza quando a pessoa fecha a confirmação (senão o pedido some da lista antes da mensagem)
}

export async function resolvePendenciaAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const r = await resolvePendencia(me, String(fd.get("orderId") ?? ""));
  return r; // a tela atualiza quando a pessoa fecha a confirmação (senão o pedido some da lista antes da mensagem)
}

/** "Desfazer cancelamento" (D67) — só dono e administrador. */
export async function reopenOrderAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin"]);
  return reopenOrder(me, String(fd.get("orderId") ?? ""), String(fd.get("motivo") ?? ""), fd.get("refazerCobranca") === "sim");
}

/** "Trocar número" (D67): ativou no número errado. */
export async function swapLineAction(_p: MenuState, fd: FormData): Promise<MenuState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const sheetOn = await sheetEnabled();
  const avisar = fd.get("avisar") === "sim";
  const r = await swapOrderLine(me, String(fd.get("orderId") ?? ""), String(fd.get("lineId") ?? ""), {
    motivo: String(fd.get("motivo") ?? ""),
    avisarCliente: avisar,
    sheetOn,
  });
  if (r.ok) {
    refresh();
    if (sheetOn) after(() => pushPendingToSheet().catch((e) => console.error(`[planilha] ${e instanceof Error ? e.message : e}`)));
    if (avisar) after(() => processEmails(3).then(() => undefined).catch((e) => console.error(`[e-mails] ${e instanceof Error ? e.message : e}`)));
  }
  return r;
}

export type DeviceStaffState = { ok?: boolean; message?: string; errors?: DeviceErrors & { print?: string }; needsConfirmation?: boolean };

/**
 * Cliente não conseguiu enviar o print do *#06# (ou a foto do chip) e mandou pelo WhatsApp: a
 * equipe envia no lugar dele (D68). Segue o mesmo caminho do cliente: confere os números e, com o
 * pagamento confirmado, o contrato vai para o e-mail dele.
 */
export async function deviceByStaffAction(_p: DeviceStaffState, fd: FormData): Promise<DeviceStaffState> {
  const me = await requireStaff(["owner", "admin", "ativador"]);
  const orderId = String(fd.get("orderId") ?? "");
  const view = await getAreaView(orderId);
  if (!view) return { message: "Pedido não encontrado." };
  const get = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : undefined;
  };
  const print = fd.get("print");
  const screenshot = print instanceof File && print.size > 0 ? print : null;
  const parsed = parseDeviceForm(view.simType, { imei: get("imei"), eid: get("eid"), iccid: get("iccid"), confirmWarnings: get("confirmWarnings") });
  if (!parsed.ok) return { errors: parsed.errors, needsConfirmation: parsed.needsConfirmation };
  const r = await saveDevice(orderId, parsed.value, {
    screenshot,
    imageKind: view.simType === "esim" ? "print_esim" : "foto_embalagem",
    staffId: me.id,
  });
  if (!r.ok) {
    return r.code === "print_invalido"
      ? { errors: { print: "Não deu para abrir essa imagem. Envie PNG ou JPG." } }
      : { message: "Este pedido não está mais esperando os dados do aparelho." };
  }
  refresh();
  after(() => processQueuedContracts(1).then(() => undefined).catch((e) => console.error(`[contratos] ${e}`)));
  return {
    ok: true,
    message:
      view.paymentStatus === "confirmed" || view.paymentStatus === "received"
        ? "Pronto! Os dados do aparelho foram registrados e o contrato está indo para o e-mail do cliente."
        : "Pronto! Os dados do aparelho foram registrados. O contrato sai assim que o pagamento for confirmado.",
  };
}
