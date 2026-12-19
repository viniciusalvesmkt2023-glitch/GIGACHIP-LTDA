import "server-only";
import { formatBRL } from "@/lib/domain/money";
import { sql } from "./db";
import { emailConfigured, renderAvisoInterno, sendEmailNow } from "./email";
import { env } from "./env";
import type { Staff } from "./staff-auth";

/**
 * Avisos por e-mail para o dono (D76). O endereço fica em Configurações (app_settings), não no
 * código. Os avisos nunca levam CPF, chave Pix, documentos ou outros dados sensíveis — só o nome,
 * o valor e o link do painel.
 */
export const ALERT_EMAIL_KEY = "email_avisos";

export async function getAlertEmail(): Promise<string | null> {
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${ALERT_EMAIL_KEY}`;
  return typeof row?.value === "string" && row.value.includes("@") ? row.value : null;
}

export async function setAlertEmail(staff: Staff, email: string | null): Promise<void> {
  await sql()`
    insert into public.app_settings (key, value, updated_by, updated_at)
    values (${ALERT_EMAIL_KEY}, ${sql().json(email)}, ${staff.id}, now())
    on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, 'alterar_email_avisos', 'app_settings', ${ALERT_EMAIL_KEY}, ${sql().json({ definido: email !== null })})`;
}

/** Cliente pediu o Pix da indicação: avisa o dono para fazer o Pix e marcar "Paguei". */
export async function avisarPixPedido(customerId: string): Promise<void> {
  if (!emailConfigured()) return;
  const to = await getAlertEmail();
  if (!to) return;
  const [r] = await sql()<{ nome: string; valor: number }[]>`
    select c.full_name as nome, x.amount_cents as valor
    from public.referral_redemptions x join public.customers c on c.id = x.customer_id
    where x.customer_id = ${customerId} and x.kind = 'pix' and x.status = 'pedido'
    order by x.created_at desc limit 1`;
  if (!r) return;
  const link = `${env().APP_URL.replace(/\/$/, "")}/painel/indicacoes`;
  await sendEmailNow(
    to,
    renderAvisoInterno({
      title: `Pedido de Pix da indicação: ${formatBRL(r.valor)}`,
      lines: [
        `${r.nome} pediu para receber ${formatBRL(r.valor)} do saldo de indicação por Pix.`,
        `A chave está no painel, em Indicações → "Pix para pagar". Faça o Pix pelo banco e clique em "Paguei".`,
      ],
      link,
      linkLabel: "Abrir no painel",
    }),
  );
}
