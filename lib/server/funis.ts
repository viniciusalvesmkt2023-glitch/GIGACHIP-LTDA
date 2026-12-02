import "server-only";
import { createHash, randomBytes } from "node:crypto";
import {
  ALL_MESSAGES, canSendNow, fillBody, firstName, hourInSaoPaulo, maskEmail, messagesOfStep, metaTemplatePayload, sendComponents, STEPS, stepByKey,
  type FunnelStep, type VarName,
} from "@/lib/domain/funis";
import { shortOrderNumber } from "@/lib/domain/money";
import { whatsapp, whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { issueAccessToken } from "./customer-access";
import { sql } from "./db";
import { env } from "./env";
import { customerRepliedSince, sendFunnelMessage } from "./whatsapp";
import type { Staff } from "./staff-auth";

/**
 * Funis automáticos no WhatsApp (D51): rotina de cada minuto que confere cada passo ligado e manda
 * a mensagem só para quem ainda está parado naquela etapa. Cada pedido recebe cada passo 1 vez só
 * (tabela wa_funnel_sends: enviada, pulada com o motivo, ou falhou).
 */

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

type Candidate = {
  order_id: string;
  customer_id: string;
  code: string;
  plan_name: string;
  sim_type: "esim" | "physical";
  status: string;
  device_status: string;
  contract_status: string | null;
  base_at: Date;
  full_name: string;
  email: string;
  phone_e164: string;
  opt_in: boolean;
};

/** Pedidos que chegaram na hora do passo e ainda não passaram por ele. */
async function candidates(step: FunnelStep, enabledAt: Date, limit: number): Promise<Candidate[]> {
  return sql()<Candidate[]>`
    select * from (
      select o.id as order_id, o.customer_id, o.code, o.plan_snapshot->>'name' as plan_name, o.sim_type::text as sim_type,
             o.status::text as status, o.device_status::text as device_status, ct.status::text as contract_status,
             case ${step.base}::text when 'pagou' then o.paid_at when 'contrato_enviado' then ct.sent_at else ct.signed_at end as base_at,
             c.full_name, c.email::text as email, c.phone_e164, (c.whatsapp_opt_in_at is not null) as opt_in
      from public.orders o
      join public.customers c on c.id = o.customer_id
      left join public.contracts ct on ct.order_id = o.id
      where not exists (select 1 from public.wa_funnel_sends s where s.order_id = o.id and s.step_key = ${step.key})
    ) x
    where x.base_at is not null
      and x.base_at >= ${enabledAt}
      and x.base_at + make_interval(mins => ${step.delayMin}::int) <= now()
    order by x.base_at
    limit ${limit}`;
}

/** O cliente ainda está parado na etapa deste passo? (se não, o passo é pulado) */
function stillStuck(step: FunnelStep, c: Candidate): string | null {
  if (["cancelado", "cancelado_reembolso", "expirado"].includes(c.status)) return "pedido cancelado";
  if (step.base === "pagou" && step.key !== "pedido_pago" && !["pending", "invalid"].includes(c.device_status)) return "já enviou os dados";
  if (step.base === "contrato_enviado" && c.contract_status !== "sent") return "já assinou o contrato";
  if (step.key === "contrato_assinado" && c.status === "ativado") return "linha já ativada";
  return null;
}

async function record(orderId: string, step: string, status: "enviada" | "pulada" | "falhou", reason: string | null, extra: { template?: string; messageId?: string; linkHash?: string } = {}) {
  await sql()`
    insert into public.wa_funnel_sends (order_id, step_key, status, reason, template_name, message_id, link_token_hash)
    values (${orderId}, ${step}, ${status}, ${reason}, ${extra.template ?? null}, ${extra.messageId ?? null}, ${extra.linkHash ?? null})
    on conflict (order_id, step_key) do update
      set status = excluded.status, reason = excluded.reason, template_name = excluded.template_name,
          message_id = excluded.message_id, link_token_hash = coalesce(excluded.link_token_hash, public.wa_funnel_sends.link_token_hash)`;
}

/** Rotina de cada minuto. */
export async function runFunnels(limit = 20): Promise<{ enviadas: number; puladas: number; falhas: number; skipped?: string }> {
  const out = { enviadas: 0, puladas: 0, falhas: 0 };
  if (!whatsappConfigured()) return { ...out, skipped: "whatsapp não configurado" };
  const enabled = await sql()<{ key: string; enabled_at: Date }[]>`
    select key, enabled_at from public.wa_funnel_steps where enabled and enabled_at is not null`;
  const now = new Date();
  let budget = limit;
  for (const row of enabled) {
    const step = stepByKey(row.key);
    if (!step || budget <= 0) continue;
    if (!canSendNow(step, now)) continue; // fora do horário: espera
    for (const c of await candidates(step, row.enabled_at, budget)) {
      budget--;
      const msg = step.pick({ simType: c.sim_type, hour: hourInSaoPaulo(now) });
      const late = now.getTime() > c.base_at.getTime() + (step.delayMin + step.maxLateMin) * 60_000;
      const skip =
        (late ? "passou do horário (a rotina ficou parada)" : null) ??
        stillStuck(step, c) ??
        (!c.opt_in ? "sem aceite de WhatsApp no cadastro" : null) ??
        (step.reminder && (await customerRepliedSince(c.phone_e164, c.base_at)) ? "cliente respondeu (atendimento na Conversas)" : null);
      if (skip) {
        await record(c.order_id, step.key, "pulada", skip);
        out.puladas++;
        continue;
      }
      const values: Record<VarName, string> = {
        nome: firstName(c.full_name), plano: c.plan_name, pedido: shortOrderNumber(c.code), email: maskEmail(c.email),
      };
      const token = msg.link ? randomBytes(32).toString("base64url") : null;
      const linkUrl = token ? `${env().APP_URL.replace(/\/$/, "")}/f/${token}` : null;
      const text = fillBody(msg.body, values);
      const r = await sendFunnelMessage({
        customerId: c.customer_id,
        phone: c.phone_e164,
        step: step.key,
        templateName: msg.name,
        text,
        components: sendComponents(msg, values, token),
        fallbackText: linkUrl ? `${text}\n\n👉 ${msg.link!.text}: ${linkUrl}` : text,
        dedupeKey: `funil:${step.key}:${c.order_id}`,
      });
      if (r.waitTemplate) continue; // modelo ainda em análise na Meta: tenta no próximo minuto (até passar do horário)
      if (r.skipped) {
        await record(c.order_id, step.key, "pulada", r.skipped);
        out.puladas++;
      } else if (r.ok) {
        await record(c.order_id, step.key, "enviada", null, { template: msg.name, messageId: r.messageId, linkHash: token ? hashToken(token) : undefined });
        out.enviadas++;
      } else {
        await record(c.order_id, step.key, "falhou", r.message.slice(0, 300), { template: msg.name, messageId: r.messageId });
        out.falhas++;
      }
    }
  }
  return out;
}

/** Clique no botão da mensagem (/f/<token>): conta e devolve para onde levar o cliente. */
export async function resolveFunnelLink(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const [s] = await sql()<{ order_id: string }[]>`
    update public.wa_funnel_sends set clicks = clicks + 1, clicked_at = coalesce(clicked_at, now())
    where link_token_hash = ${hashToken(token)}
    returning order_id`;
  if (!s) return null;
  // Formulário de ativação do pedido: acesso novo, criado só na hora do clique (como o link do e-mail)
  const access = await sql().begin((tx) => issueAccessToken(tx, s.order_id, "whatsapp"));
  return `/acesso/${access}`;
}

// -------------------------------------------------------------------------------------------------
// Painel → Funis
// -------------------------------------------------------------------------------------------------

export type StepStats = { enviadas: number; entregues: number; lidas: number; cliques: number; avancaram: number; puladas: number; falhas: number };
export type TemplateState = "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" | "NAO_CRIADO" | "SEM_CONEXAO";

export async function funnelOverview() {
  const [steps, stats] = await Promise.all([
    sql()<{ key: string; enabled: boolean; enabled_at: Date | null }[]>`select key, enabled, enabled_at from public.wa_funnel_steps`,
    sql()<({ step_key: string } & StepStats)[]>`
      select s.step_key,
             count(*) filter (where s.status = 'enviada')::int as enviadas,
             count(*) filter (where s.status = 'enviada' and m.status in ('entregue', 'lida'))::int as entregues,
             count(*) filter (where s.status = 'enviada' and m.status = 'lida')::int as lidas,
             count(*) filter (where s.clicks > 0)::int as cliques,
             count(*) filter (where s.status = 'enviada' and (
               (s.step_key like 'ativacao%' and o.device_status in ('submitted', 'confirmed')) or
               (s.step_key in ('contrato_10min', 'contrato_2h', 'contrato_24h') and ct.status = 'signed')))::int as avancaram,
             count(*) filter (where s.status = 'pulada')::int as puladas,
             count(*) filter (where s.status = 'falhou')::int as falhas
      from public.wa_funnel_sends s
      join public.orders o on o.id = s.order_id
      left join public.contracts ct on ct.order_id = o.id
      left join public.wa_messages m on m.id = s.message_id
      group by s.step_key`,
  ]);
  let templates: Map<string, TemplateState> | null = null;
  let templatesError: string | null = null;
  if (whatsappConfigured()) {
    try {
      const raw = await whatsapp.listTemplatesCached(true);
      templates = new Map(raw.filter((t) => t.name).map((t) => [t.name!, (t.status ?? "PENDING") as TemplateState]));
    } catch (e) {
      templatesError = e instanceof Error ? e.message : String(e);
    }
  }
  const zero: StepStats = { enviadas: 0, entregues: 0, lidas: 0, cliques: 0, avancaram: 0, puladas: 0, falhas: 0 };
  return {
    templatesError,
    steps: STEPS.map((s) => {
      const row = steps.find((x) => x.key === s.key);
      const st = stats.find((x) => x.step_key === s.key);
      return {
        key: s.key,
        enabled: row?.enabled ?? false,
        enabledAt: row?.enabled_at ?? null,
        stats: st ? { ...zero, ...st } : zero,
        // Todas as mensagens que o passo pode mandar (ex.: eSIM e chip físico)
        messages: messagesOfStep(s).map((m) => ({
          name: m.name,
          state: (templates ? (templates.get(m.name) ?? "NAO_CRIADO") : "SEM_CONEXAO") as TemplateState,
        })),
      };
    }),
  };
}

/** Clientes travados (o funil já mandou o último lembrete): para o dono ligar. */
export async function stuckCustomers() {
  return sql()<{ order_id: string; code: string; full_name: string; etapa: string; desde: Date }[]>`
    select o.id as order_id, o.code, c.full_name, 'Não enviou os dados de ativação' as etapa, o.paid_at as desde
    from public.orders o join public.customers c on c.id = o.customer_id
    where o.paid_at < now() - interval '3 days' and o.paid_at > now() - interval '30 days'
      and o.device_status in ('pending', 'invalid') and o.status not in ('cancelado', 'cancelado_reembolso', 'expirado', 'ativado')
    union all
    select o.id, o.code, c.full_name, 'Não assinou o contrato', ct.sent_at
    from public.orders o join public.customers c on c.id = o.customer_id join public.contracts ct on ct.order_id = o.id
    where ct.status = 'sent' and ct.sent_at < now() - interval '24 hours' and ct.sent_at > now() - interval '30 days'
      and o.status not in ('cancelado', 'cancelado_reembolso', 'expirado', 'ativado')
    order by desde
    limit 50`;
}

export async function setStepEnabled(staff: Staff, key: string, enabled: boolean) {
  if (!stepByKey(key)) throw new Error("passo desconhecido");
  // Ao ligar, só valem os eventos de agora em diante (não manda para pedidos antigos)
  await sql()`
    insert into public.wa_funnel_steps (key, enabled, enabled_at, updated_by, updated_at)
    values (${key}, ${enabled}, ${enabled ? new Date() : null}, ${staff.id}, now())
    on conflict (key) do update
      set enabled = excluded.enabled,
          enabled_at = case when excluded.enabled and not public.wa_funnel_steps.enabled then now() else public.wa_funnel_steps.enabled_at end,
          updated_by = excluded.updated_by, updated_at = now()`;
}

/** Cria na Meta os modelos que ainda não existem (vão para análise; aprovação de minutos a 1 dia). */
export async function createMissingTemplates(): Promise<{ criados: string[]; erros: string[] }> {
  const existing = new Set((await whatsapp.listTemplatesCached(true)).map((t) => t.name));
  const criados: string[] = [];
  const erros: string[] = [];
  for (const m of ALL_MESSAGES) {
    if (existing.has(m.name)) continue;
    try {
      await whatsapp.createTemplate(metaTemplatePayload(m, env().APP_URL));
      criados.push(m.label);
    } catch (e) {
      erros.push(`${m.label}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { criados, erros };
}
