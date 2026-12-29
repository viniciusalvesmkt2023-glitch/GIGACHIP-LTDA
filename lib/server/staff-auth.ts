import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { generateTotpSecret, hashPassword, passwordProblem, verifyPassword, verifyTotp } from "./auth-crypto";
import { decryptField, encryptField } from "./crypto";
import { sql } from "./db";
import { env } from "./env";

/**
 * Login da equipe: e-mail + senha + 2FA (aplicativo autenticador) OBRIGATÓRIO.
 * Sessão em cookie httpOnly; só o hash do token fica no banco.
 */

export type StaffRole = "owner" | "admin" | "ativador" | "atendente" | "financeiro";
export type Staff = { id: string; name: string; email: string; role: StaffRole };

const COOKIE = "gc_staff";
const TRUST_COOKIE = "gc_staff_pc";
const SESSION_HOURS = 12;
/** "Lembrar este computador": não pede o código do 2FA de novo por 30 dias (D65). */
export const TRUST_DAYS = 30;
const MAX_FAILS = 5;
const FAIL_WINDOW_MIN = 15;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

async function requestMeta() {
  const h = await headers();
  return { ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || null, userAgent: h.get("user-agent") };
}

async function audit(actorId: string | null, action: string, entityId: string | null, metadata: object = {}) {
  const { ip } = await requestMeta();
  await sql()`
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata, ip)
    values (${actorId}, ${action}, 'staff', ${entityId}, ${sql().json(metadata as never)}, ${ip})`;
}

// ------------------------------------------------------------------ sessão

type SessionRow = Staff & { session_id: string; mfa_verified: boolean; has_totp: boolean };

async function loadSession(): Promise<SessionRow | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  // Só leitura (D93): roda em todo clique, e leitura tenta de novo sozinha se a conexão falhar.
  // O "visto por último" não é usado em nenhuma tela: é gravado no login.
  const [row] = await sql()<SessionRow[]>`
    select s.id, s.name, s.email::text as email, s.role::text as role,
           ss.id as session_id, ss.mfa_verified, (s.totp_secret_encrypted is not null) as has_totp
    from public.staff_sessions ss join public.staff s on s.id = ss.staff_id
    where ss.token_hash = ${sha256(token)}
      and ss.revoked_at is null and ss.expires_at > now() and s.is_active`;
  return row ?? null;
}

/** Exige equipe logada com 2FA confirmado (e, opcionalmente, uma das funções). */
export async function requireStaff(roles?: StaffRole[]): Promise<Staff> {
  const s = await loadSession();
  if (!s) redirect("/painel/entrar");
  if (!s.mfa_verified) redirect("/painel/2fa");
  if (roles && !roles.includes(s.role)) redirect("/painel?sem-permissao=1");
  return { id: s.id, name: s.name, email: s.email, role: s.role };
}

/** Sessão aguardando o 2FA (para a tela de 2FA). */
export async function pendingMfaSession(): Promise<{ staff: Staff; hasTotp: boolean } | null> {
  const s = await loadSession();
  if (!s) return null;
  return { staff: { id: s.id, name: s.name, email: s.email, role: s.role }, hasTotp: s.has_totp };
}

// ------------------------------------------------------------------ login

export type LoginResult = { ok: true } | { ok: false; message: string };
export type PasswordLoginResult = { ok: true; mfaDone: boolean } | { ok: false; message: string };

/**
 * Este navegador foi lembrado no 2FA por esta pessoa (nos últimos 30 dias)? Só vale para quem já
 * tem o autenticador cadastrado. Marca o uso.
 */
async function trustedDevice(staffId: string): Promise<boolean> {
  const token = (await cookies()).get(TRUST_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return false;
  const [row] = await sql()`
    update public.staff_trusted_devices d set last_used_at = now()
    from public.staff s
    where d.token_hash = ${sha256(token)} and d.staff_id = ${staffId} and s.id = d.staff_id
      and d.revoked_at is null and d.expires_at > now() and s.totp_secret_encrypted is not null
    returning d.id`;
  return Boolean(row);
}

async function rememberDevice(staffId: string): Promise<void> {
  const { ip, userAgent } = await requestMeta();
  const token = randomBytes(32).toString("base64url");
  await sql()`
    insert into public.staff_trusted_devices (staff_id, token_hash, ip, user_agent, expires_at)
    values (${staffId}, ${sha256(token)}, ${ip}, ${userAgent}, now() + make_interval(days => ${TRUST_DAYS}))`;
  (await cookies()).set(TRUST_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/painel",
    maxAge: TRUST_DAYS * 24 * 3600,
  });
}

export async function login(email: string, password: string): Promise<PasswordLoginResult> {
  const { ip, userAgent } = await requestMeta();
  const normalized = email.trim().toLowerCase();

  const [{ fails }] = await sql()<{ fails: number }[]>`
    select count(*)::int as fails from public.staff_login_attempts
    where email = ${normalized} and not success
      and created_at > now() - make_interval(mins => ${FAIL_WINDOW_MIN})`;
  if (fails >= MAX_FAILS) {
    return { ok: false, message: `Muitas tentativas. Aguarde ${FAIL_WINDOW_MIN} minutos e tente de novo.` };
  }

  const [staff] = await sql()<{ id: string; password_hash: string | null }[]>`
    select id, password_hash from public.staff where email = ${normalized} and is_active`;
  const ok = await verifyPassword(password, staff?.password_hash ?? null);
  await sql()`insert into public.staff_login_attempts (email, ip, success) values (${normalized}, ${ip}, ${ok})`;
  if (!ok || !staff) return { ok: false, message: "E-mail ou senha incorretos." };

  // Computador lembrado no 2FA: a sessão já nasce com o 2FA confirmado (a senha foi conferida acima)
  const lembrado = await trustedDevice(staff.id);
  const token = randomBytes(32).toString("base64url");
  await sql()`
    insert into public.staff_sessions (staff_id, token_hash, ip, user_agent, expires_at, mfa_verified)
    values (${staff.id}, ${sha256(token)}, ${ip}, ${userAgent}, now() + make_interval(hours => ${SESSION_HOURS}), ${lembrado})`;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
  if (lembrado) {
    await sql()`update public.staff set last_login_at = now() where id = ${staff.id}`;
    await audit(staff.id, "staff_login_computador_lembrado", staff.id);
    return { ok: true, mfaDone: true };
  }
  await audit(staff.id, "staff_login_senha", staff.id);
  return { ok: true, mfaDone: false };
}

/** Esquece este navegador (volta a pedir o código do 2FA). */
export async function forgetThisDevice(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(TRUST_COOKIE)?.value;
  if (token) await sql()`update public.staff_trusted_devices set revoked_at = now() where token_hash = ${sha256(token)} and revoked_at is null`;
  jar.delete({ name: TRUST_COOKIE, path: "/painel" });
}

/** Dono: faz todos os computadores lembrados de uma pessoa voltarem a pedir o código do 2FA. */
export async function forgetStaffDevices(actorId: string, staffId: string): Promise<number> {
  const r = await sql()`
    update public.staff_trusted_devices set revoked_at = now()
    where staff_id = ${staffId} and revoked_at is null and expires_at > now()`;
  await audit(actorId, "staff_esqueceu_computadores", staffId, { quantos: r.count });
  return r.count;
}

/** Este navegador está lembrado para a pessoa logada? */
export async function thisDeviceRemembered(staffId: string): Promise<boolean> {
  const token = (await cookies()).get(TRUST_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return false;
  const [row] = await sql()`
    select 1 from public.staff_trusted_devices
    where token_hash = ${sha256(token)} and staff_id = ${staffId} and revoked_at is null and expires_at > now()`;
  return Boolean(row);
}

export async function logout(): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token) await sql()`update public.staff_sessions set revoked_at = now() where token_hash = ${sha256(token)}`;
  (await cookies()).delete(COOKIE);
}

// ------------------------------------------------------------------ 2FA

/** Gera (ou reaproveita) o segredo pendente para cadastrar o autenticador. */
export async function startTotpEnrollment(staffId: string): Promise<string> {
  const key = env().FIELD_ENCRYPTION_KEY;
  // Atômico: se a página for carregada duas vezes ao mesmo tempo, as duas recebem o MESMO
  // segredo (o primeiro gravado). Antes, a 2ª carga podia sobrescrever o QR que estava na tela.
  const [row] = await sql()<{ pending: Uint8Array }[]>`
    update public.staff
    set totp_pending_encrypted = coalesce(totp_pending_encrypted, ${encryptField(generateTotpSecret(), key)})
    where id = ${staffId}
    returning totp_pending_encrypted as pending`;
  return decryptField(row.pending, key);
}

export async function verifySecondFactor(code: string, remember = false): Promise<LoginResult> {
  const s = await loadSession();
  if (!s) return { ok: false, message: "Sessão expirada. Entre novamente." };
  const key = env().FIELD_ENCRYPTION_KEY;
  const [row] = await sql()<{ active: Uint8Array | null; pending: Uint8Array | null }[]>`
    select totp_secret_encrypted as active, totp_pending_encrypted as pending from public.staff where id = ${s.id}`;
  const enrolling = !row.active;
  const secretBlob = row.active ?? row.pending;
  if (!secretBlob) return { ok: false, message: "Recarregue a página para gerar o QR Code." };

  if (!verifyTotp(decryptField(secretBlob, key), code)) {
    await audit(s.id, "staff_2fa_falhou", s.id);
    return { ok: false, message: "Código inválido. Confira o código no aplicativo e tente de novo." };
  }
  if (enrolling) {
    await sql()`
      update public.staff set totp_secret_encrypted = totp_pending_encrypted, totp_pending_encrypted = null
      where id = ${s.id}`;
  }
  await sql()`update public.staff_sessions set mfa_verified = true where id = ${s.session_id}`;
  await sql()`update public.staff set last_login_at = now() where id = ${s.id}`;
  await audit(s.id, enrolling ? "staff_2fa_cadastrado" : "staff_login_completo", s.id, { lembrar_computador: remember });
  // Se falhar (ex.: migração 0027 ainda não rodada), a entrada continua normal, só não lembra
  if (remember) await rememberDevice(s.id).catch((e) => console.error(`[2fa] não deu para lembrar o computador: ${e instanceof Error ? e.message : e}`));
  return { ok: true };
}

// ------------------------------------------------------------------ primeiro acesso / equipe

export async function staffCount(): Promise<number> {
  const [{ n }] = await sql()<{ n: number }[]>`select count(*)::int as n from public.staff`;
  return n;
}

export async function createStaff(input: {
  name: string;
  email: string;
  password: string;
  role: StaffRole;
  createdBy: string | null;
}): Promise<LoginResult> {
  const problem = passwordProblem(input.password);
  if (problem) return { ok: false, message: problem };
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "E-mail inválido." };
  const [exists] = await sql()`select 1 from public.staff where email = ${email}`;
  if (exists) return { ok: false, message: "Já existe alguém da equipe com este e-mail." };
  const [created] = await sql()<{ id: string }[]>`
    insert into public.staff (name, email, password_hash, role)
    values (${input.name.trim()}, ${email}, ${await hashPassword(input.password)}, ${input.role})
    returning id`;
  await audit(input.createdBy, "staff_criado", created.id, { role: input.role });
  return { ok: true };
}

// ------------------------------------------------------------------ esqueci minha senha

const RESET_MINUTES = 30;
const MAX_RESETS_PER_HOUR = 3;

/**
 * Manda o link de redefinição para o e-mail cadastrado. Sempre responde igual (não revela se o
 * e-mail existe). Até 3 pedidos por hora por pessoa.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { ip } = await requestMeta();
  const normalized = email.trim().toLowerCase();
  const [staff] = await sql()<{ id: string; name: string; email: string }[]>`
    select id, name, email::text as email from public.staff where email = ${normalized} and is_active`;
  if (!staff) {
    await audit(null, "staff_redefinir_senha_email_desconhecido", null);
    return;
  }
  const [{ n }] = await sql()<{ n: number }[]>`
    select count(*)::int as n from public.staff_password_resets
    where staff_id = ${staff.id} and created_at > now() - interval '1 hour'`;
  if (n >= MAX_RESETS_PER_HOUR) return;
  const token = randomBytes(32).toString("base64url");
  await sql()`
    insert into public.staff_password_resets (staff_id, token_hash, ip, expires_at)
    values (${staff.id}, ${sha256(token)}, ${ip}, now() + make_interval(mins => ${RESET_MINUTES}))`;
  const link = `${env().APP_URL.replace(/\/$/, "")}/painel/redefinir/${token}`;
  const { renderPasswordResetEmail, sendEmailNow } = await import("./email");
  await sendEmailNow(staff.email, renderPasswordResetEmail({ firstName: staff.name.split(/\s+/)[0], link }));
  await audit(staff.id, "staff_redefinir_senha_pedido", staff.id);
}

const RESET_TOKEN = /^[A-Za-z0-9_-]{40,60}$/;

/** O link ainda vale? (para a tela mostrar o formulário ou o aviso de link vencido) */
export async function passwordResetValid(token: string): Promise<boolean> {
  if (!RESET_TOKEN.test(token)) return false;
  const [r] = await sql()`
    select 1 from public.staff_password_resets
    where token_hash = ${sha256(token)} and used_at is null and expires_at > now()`;
  return Boolean(r);
}

/** Troca a senha pelo link. Encerra todas as sessões abertas; o 2FA continua o mesmo. */
export async function resetPassword(token: string, password: string, confirm: string): Promise<LoginResult> {
  if (password !== confirm) return { ok: false, message: "As duas senhas não são iguais." };
  const problem = passwordProblem(password);
  if (problem) return { ok: false, message: problem };
  if (!RESET_TOKEN.test(token)) return { ok: false, message: "Link inválido. Peça um novo." };
  const hash = await hashPassword(password);
  const [r] = await sql()<{ staff_id: string; email: string }[]>`
    with used as (
      update public.staff_password_resets set used_at = now()
      where token_hash = ${sha256(token)} and used_at is null and expires_at > now()
      returning staff_id
    )
    update public.staff s set password_hash = ${hash}
    from used where s.id = used.staff_id and s.is_active
    returning s.id as staff_id, s.email::text as email`;
  if (!r) return { ok: false, message: "Este link venceu ou já foi usado. Peça um novo." };
  await sql()`update public.staff_sessions set revoked_at = now() where staff_id = ${r.staff_id} and revoked_at is null`;
  // Senha nova: os computadores lembrados no 2FA voltam a pedir o código
  await sql()`update public.staff_trusted_devices set revoked_at = now() where staff_id = ${r.staff_id} and revoked_at is null`;
  // Libera o login (as tentativas erradas de antes não contam mais)
  await sql()`delete from public.staff_login_attempts where email = ${r.email} and not success`;
  await audit(r.staff_id, "staff_redefiniu_senha", r.staff_id);
  return { ok: true };
}
