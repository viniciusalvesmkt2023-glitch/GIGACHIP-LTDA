"use server";

import { runAudit, type AuditReport } from "@/lib/server/auditoria";
import { requireStaff } from "@/lib/server/staff-auth";

export type AuditState = { report?: AuditReport; error?: string };

/** Auditoria planilha × Asaas (D87): só leitura. */
export async function runAuditAction(): Promise<AuditState> {
  const me = await requireStaff(["owner", "admin", "financeiro"]);
  try {
    return { report: await runAudit(me) };
  } catch (e) {
    console.error(`[auditoria] ${e instanceof Error ? e.message : String(e)}`);
    return { error: "Não consegui ler tudo do Asaas agora, então não montei o relatório (incompleto ele enganaria). Tente de novo em alguns minutos." };
  }
}
