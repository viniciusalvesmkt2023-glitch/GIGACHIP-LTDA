import "server-only";
import { createHash, createHmac } from "node:crypto";
import { TRIAL_MAX_PER_IP_DAY, trialEndsAt, type TrialInput, type TrialStatus } from "@/lib/domain/teste-gratis";
import { encryptBytes } from "./crypto";
import { sql } from "./db";
import { emailConfigured, renderAvisoInterno, sendEmailNow } from "./email";
import { getAlertEmail } from "./avisos";
import { env } from "./env";
import type { Staff } from "./staff-auth";

/** Teste grátis de 24 horas (D78). Pedido pelo site; a equipe libera a linha à mão na Vivo. */

const ipHash = (ip: string | null) => (ip ? createHmac("sha256", env().CPF_HASH_KEY).update(`teste:${ip}`).digest("hex") : null);

export type CreateTrialResult = { ok: true; numero: number; repetido: boolean } | { ok: false; message: string };

export async function createTrial(input: TrialInput, image: { bytes: Buffer; mime: string } | null, ip: string | null): Promise<CreateTrialResult> {
  const hash = ipHash(ip);
  // Já tem um pedido aberto com este WhatsApp: não duplica (a equipe já vai chamar)
  const [aberto] = await sql()<{ numero: number }[]>`
    select numero from public.free_trials where phone_e164 = ${input.phone} and status in ('novo', 'em_teste')
    order by created_at desc limit 1`;
  if (aberto) return { ok: true, numero: Number(aberto.numero), repetido: true };
  if (hash) {
    const [{ n }] = await sql()<{ n: number }[]>`
      select count(*)::int as n from public.free_trials where ip_hash = ${hash} and created_at > now() - interval '1 day'`;
    if (n >= TRIAL_MAX_PER_IP_DAY) return { ok: false, message: "Muitos pedidos de teste a partir desta conexão. Fale com a gente pelo WhatsApp." };
  }
  const numero = await sql().begin(async (tx) => {
    const [t] = await tx<{ id: string; numero: number }[]>`
      insert into public.free_trials (full_name, phone_e164, email, sim_type, plan_slug, ip_hash)
      values (${input.fullName}, ${input.phone}, ${input.email}, ${input.simType}, ${input.planSlug ?? null}, ${hash})
      returning id, numero`;
    if (image) {
      await tx`
        insert into public.free_trial_images (trial_id, mime_type, size_bytes, sha256, content_encrypted)
        values (${t.id}, ${image.mime}, ${image.bytes.length}, ${createHash("sha256").update(image.bytes).digest("hex")},
                ${encryptBytes(image.bytes, env().FIELD_ENCRYPTION_KEY)})`;
    }
    return Number(t.numero);
  });
  return { ok: true, numero, repetido: false };
}

/** Aviso por e-mail para o dono: chegou pedido de teste (sem telefone, e-mail ou imagem no e-mail). */
export async function avisarTesteGratis(numero: number): Promise<void> {
  if (!emailConfigured()) return;
  const to = await getAlertEmail();
  if (!to) return;
  const [t] = await sql()<{ nome: string; sim: string; img: boolean }[]>`
    select t.full_name as nome, t.sim_type as sim, exists (select 1 from public.free_trial_images i where i.trial_id = t.id) as img
    from public.free_trials t where t.numero = ${numero}`;
  if (!t) return;
  const tipo = t.sim === "esim" ? "eSIM" : "chip físico";
  await sendEmailNow(
    to,
    renderAvisoInterno({
      title: `Novo pedido de teste grátis (${tipo})`,
      lines: [
        `${t.nome} pediu o teste grátis de 24 horas com ${tipo}.`,
        t.img
          ? `Já mandou ${t.sim === "esim" ? "o print do *#06#" : "a foto do chip"}. Chame no WhatsApp e libere a linha (prometemos até 2 horas).`
          : `Ainda não mandou ${t.sim === "esim" ? "o print do *#06#" : "a foto do chip"}: chame no WhatsApp para pedir.`,
      ],
      link: `${env().APP_URL.replace(/\/$/, "")}/painel/teste-gratis`,
      linkLabel: "Abrir no painel",
    }),
  );
}

export type TrialRow = {
  id: string; numero: number; nome: string; phone: string; email: string; sim: "esim" | "physical"; plano: string | null;
  status: TrialStatus; msisdn: string | null; startedAt: Date | null; endsAt: Date | null; closedAt: Date | null;
  note: string | null; createdAt: Date; temImagem: boolean; antes: number; quem: string | null;
};

export type TrialAba = "novos" | "testando" | "finalizados";

export async function listTrials(aba: TrialAba): Promise<TrialRow[]> {
  const status = aba === "novos" ? ["novo"] : aba === "testando" ? ["em_teste"] : ["convertido", "encerrado"];
  const ordem = aba === "testando" ? "t.ends_at asc" : aba === "novos" ? "t.created_at asc" : "t.closed_at desc nulls last";
  const db = sql();
  const rows = await db<{
    id: string; numero: string; full_name: string; phone_e164: string; email: string; sim_type: "esim" | "physical"; plan_slug: string | null;
    status: TrialStatus; test_msisdn: string | null; started_at: Date | null; ends_at: Date | null; closed_at: Date | null; note: string | null;
    created_at: Date; tem_imagem: boolean; antes: number; quem: string | null;
  }[]>`
    select t.id, t.numero, t.full_name, t.phone_e164, t.email, t.sim_type, t.plan_slug, t.status, t.test_msisdn, t.started_at, t.ends_at,
           t.closed_at, t.note, t.created_at,
           exists (select 1 from public.free_trial_images i where i.trial_id = t.id) as tem_imagem,
           (select count(*)::int from public.free_trials x where x.phone_e164 = t.phone_e164 and x.created_at < t.created_at) as antes,
           s.name as quem
    from public.free_trials t left join public.staff s on s.id = t.handled_by
    where t.status = any(${status})
    order by ${db.unsafe(ordem)}
    limit 200`;
  return rows.map((r) => ({
    id: r.id, numero: Number(r.numero), nome: r.full_name, phone: r.phone_e164, email: r.email, sim: r.sim_type, plano: r.plan_slug,
    status: r.status, msisdn: r.test_msisdn, startedAt: r.started_at, endsAt: r.ends_at, closedAt: r.closed_at, note: r.note,
    createdAt: r.created_at, temImagem: r.tem_imagem, antes: r.antes, quem: r.quem,
  }));
}

export async function trialCounts(): Promise<{ novos: number; testando: number; acabaram: number; convertidos30: number; encerrados30: number }> {
  const [c] = await sql()<{ novos: number; testando: number; acabaram: number; convertidos30: number; encerrados30: number }[]>`
    select
      count(*) filter (where status = 'novo')::int as novos,
      count(*) filter (where status = 'em_teste')::int as testando,
      count(*) filter (where status = 'em_teste' and ends_at < now())::int as acabaram,
      count(*) filter (where status = 'convertido' and closed_at > now() - interval '30 days')::int as convertidos30,
      count(*) filter (where status = 'encerrado' and closed_at > now() - interval '30 days')::int as encerrados30
    from public.free_trials`;
  return c;
}

/** Imagem do pedido de teste (decifrada na hora) — fica na auditoria. */
export async function readTrialImage(staffId: string, id: string, ip: string | null) {
  const [row] = await sql()<{ mime_type: string; content: Uint8Array }[]>`
    select mime_type, content_encrypted as content from public.free_trial_images where trial_id = ${id}`;
  if (!row) return null;
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata, ip)
    values (${staffId}, 'ver_imagem_teste_gratis', 'free_trials', ${id}, '{}'::jsonb, ${ip})`;
  return row;
}

type Acao = { ok: boolean; message: string };

/** Confere a situação atual antes de mudar (evita duas pessoas mexendo ao mesmo tempo). */
async function situacao(id: string): Promise<TrialStatus | null> {
  const [t] = await sql()<{ status: TrialStatus }[]>`select status from public.free_trials where id = ${id}`;
  return t?.status ?? null;
}

async function auditar(staff: Staff, id: string, acao: string, de: TrialStatus) {
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (${staff.id}, ${acao}, 'free_trials', ${id}, ${sql().json({ de })})`;
}

const MUDOU = { ok: false, message: "Este pedido de teste já mudou. Atualize a página." };

/** "Liberei a linha": começa a contar as 24 horas. */
export async function startTrial(staff: Staff, id: string, msisdn: string | null): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const agora = new Date();
  const feito = await sql()`
    update public.free_trials
    set status = 'em_teste', started_at = ${agora}, ends_at = ${trialEndsAt(agora)}, test_msisdn = ${msisdn}, handled_by = ${staff.id}
    where id = ${id} and status = 'novo'`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_liberado", de);
  return { ok: true, message: "Teste liberado! As 24 horas começaram agora." };
}

export async function convertTrial(staff: Staff, id: string): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials set status = 'convertido', closed_at = now(), handled_by = ${staff.id}
    where id = ${id} and status in ('novo', 'em_teste')`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_convertido", de);
  return { ok: true, message: "Marcado como cliente. 🎉" };
}

export async function closeTrial(staff: Staff, id: string, note: string | null): Promise<Acao> {
  const de = await situacao(id);
  if (!de) return { ok: false, message: "Pedido de teste não encontrado." };
  const feito = await sql()`
    update public.free_trials set status = 'encerrado', closed_at = now(), note = ${note}, handled_by = ${staff.id}
    where id = ${id} and status in ('novo', 'em_teste')`;
  if (!feito.count) return MUDOU;
  await auditar(staff, id, "teste_gratis_encerrado", de);
  return { ok: true, message: "Teste encerrado. Lembre de cancelar a linha de teste na Vivo." };
}
