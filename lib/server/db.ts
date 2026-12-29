import "server-only";
import postgres from "postgres";
import { env } from "./env";

/**
 * Conexão direta com o Postgres (Supabase) — só no servidor, com credencial de serviço.
 * No Supabase use a URL do "Transaction pooler" (porta 6543); por isso prepare: false.
 */

type Sql = postgres.Sql;

const globalForDb = globalThis as unknown as { __gcSql?: Sql; __gcRaw?: Sql; __gcUso?: { emAndamento: number; ultimo: number } };

/** Tempo máximo de uma consulta e de uma transação antes de desistir (e trocar as conexões). */
const QUERY_TIMEOUT_MS = 15_000;
const TRANSACTION_TIMEOUT_MS = 30_000;
/** Leitura que passar disso é tentada de novo, uma vez, numa conexão nova (leituras são rápidas). */
const READ_RETRY_AFTER_MS = 3_000;
/** Conexão parada é fechada depois disso (segundos). */
const IDLE_CLOSE_S = 10;
/** Sem nenhuma consulta há mais que isso, as conexões não são reaproveitadas (ver `raw`). */
const STALE_AFTER_MS = 12_000;

export class DatabaseTimeoutError extends Error {}

/**
 * Já aconteceu, em produção, de uma conexão entre a Vercel e o Supabase ficar "pendurada" no meio
 * de uma consulta (no banco aparece como ClientRead). As consultas seguintes ficavam na fila atrás
 * dela e o painel ficava em "Carregando…" para sempre. Agora:
 * - leitura (select/with sem insert/update/delete) sem resposta em 3 s → troca as conexões e tenta
 *   de novo uma vez numa conexão nova;
 * - qualquer outra consulta sem resposta em 15 s → falha com erro e troca as conexões.
 * As conexões antigas recebem até 10 s para terminar o que estavam fazendo (antes eram cortadas
 * na hora, e as consultas saudáveis do mesmo momento falhavam junto).
 *
 * As duas causas (D93), reproduzidas em teste, e o que evita cada uma:
 * 1. o pooler do Supabase (Supavisor antes da 2.10, porta 6543) nunca responde a consultas
 *    emendadas na mesma conexão → `max_pipeline: 1` (uma de cada vez por conexão);
 * 2. a Vercel congela o servidor entre os acessos e a conexão morre sem aviso; o relógio que a
 *    fecharia (idle_timeout) também estava congelado → `raw` confere a hora antes de reaproveitar.
 */
function resetPool(reason: string, old = globalForDb.__gcRaw) {
  // Várias consultas falham juntas: só a primeira troca, para não derrubar as conexões já novas
  if (!old || globalForDb.__gcRaw !== old) return;
  globalForDb.__gcRaw = undefined;
  console.error(`[db] ${reason}: conexões trocadas por novas`);
  old.end({ timeout: 10 }).catch(() => undefined);
}

// Junto com as conexões, no globalThis: o Next pode carregar este arquivo mais de uma vez
const uso = (globalForDb.__gcUso ??= { emAndamento: 0, ultimo: 0 });

/**
 * Hora do relógio. Não usa Date.now(): o Next (cacheComponents) registra erro se a hora é lida antes
 * da 1ª consulta da tela. E performance.now() não serve: para junto quando a Vercel congela o servidor.
 */
const horaDoRelogio = () => new File([], "").lastModified;

/** Marca o uso das conexões (para saber se ficaram paradas). */
async function emUso<T>(work: PromiseLike<T>): Promise<T> {
  uso.emAndamento++;
  uso.ultimo = horaDoRelogio();
  try {
    return await work;
  } finally {
    uso.emAndamento--;
    uso.ultimo = horaDoRelogio();
  }
}

/** As conexões ficaram paradas tempo demais para confiar nelas? */
export function isStale(now: number, lastUse: number, running: number): boolean {
  return running === 0 && now - lastUse > STALE_AFTER_MS;
}

function withTimeout<T>(pool: Sql, start: (pool: Sql) => PromiseLike<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      resetPool(`${what} sem resposta em ${ms / 1000} s`, pool);
      reject(new DatabaseTimeoutError("O banco de dados não respondeu a tempo. Tente de novo."));
    }, ms);
  });
  return Promise.race([emUso(start(pool)), timeout]).finally(() => clearTimeout(timer));
}

/** Pool de conexões atual (recriado depois de uma troca). */
function raw(): Sql {
  const parado = globalForDb.__gcRaw;
  if (parado && isStale(horaDoRelogio(), uso.ultimo, uso.emAndamento)) {
    globalForDb.__gcRaw = undefined;
    parado.end({ timeout: 0 }).catch(() => undefined);
  }
  if (!globalForDb.__gcRaw) {
    globalForDb.__gcRaw = postgres(env().DATABASE_URL, {
      prepare: false,
      max: 5,
      // Uma consulta de cada vez por conexão: emendadas, o pooler do Supabase não responde (D93)
      max_pipeline: 1,
      // Fecha logo as conexões paradas: na Vercel a função "dorme" entre os acessos e uma conexão
      // parada pode ficar morta sem aviso (era ela que travava o painel)
      idle_timeout: IDLE_CLOSE_S,
      // Desiste de conectar após 10 s e renova cada conexão a cada 5 min.
      connect_timeout: 10,
      max_lifetime: 60 * 5,
      types: { bigint: postgres.BigInt },
    });
  }
  return globalForDb.__gcRaw;
}

/**
 * Falha de conexão passageira (a conexão caiu, o pooler do Supabase recusou por excesso de
 * conexões, o banco reiniciou): uma leitura pode ser tentada de novo numa conexão nova.
 */
export function isTransientDbError(e: unknown): boolean {
  const code = String((e as { code?: unknown })?.code ?? "");
  if (["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "EAI_AGAIN", "CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECTION_DESTROYED", "CONNECT_TIMEOUT"].includes(code)) return true;
  if (/^(08|57P0)/.test(code)) return true; // conexão (08xxx) e banco reiniciando (57P01..03)
  const msg = e instanceof Error ? e.message : "";
  return /too many (clients|connections)|max client connections|connection terminated|server closed the connection|socket hang up/i.test(msg);
}

/** A consulta falhou por causa da conexão (caiu ou não respondeu), e não por erro nos dados. */
export function isConnectionFailure(e: unknown): boolean {
  return e instanceof DatabaseTimeoutError || isTransientDbError(e);
}

/**
 * Repete uma GRAVAÇÃO quando a conexão cai (D91). Só para gravações que dão o mesmo resultado se
 * rodarem duas vezes (ex.: "etapa = ativar"): se a resposta se perdeu, não dá para saber se gravou.
 */
export async function retryIdempotentWrite<T>(write: () => PromiseLike<T>, waitMs = 400, tries = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await write();
    } catch (e) {
      if (i >= tries || !isConnectionFailure(e)) throw e;
      console.error(`[db] gravação interrompida pela conexão: tentando de novo (${i})`);
      await new Promise((r) => setTimeout(r, waitMs * i));
    }
  }
}

/** Só leitura (pode ser repetida sem efeito colateral). */
export function isReadOnlyQuery(text: string): boolean {
  return /^\s*(select|with)\b/i.test(text) && !/\b(insert|update|delete|for\s+update|nextval|set_config)\b/i.test(text);
}

function guarded(): Sql {
  // O alvo é só um "molde": cada chamada usa o pool atual (que pode ter sido trocado)
  return new Proxy(function () {} as unknown as Sql, {
    // sql`...` → consulta com tempo limite (e nova tentativa, se for leitura)
    apply(_target, thisArg, args) {
      const full = Array.isArray(args[0]) ? (args[0] as string[]).join("?") : "";
      // No log vai só o começo do texto da consulta (sem os valores), para saber qual travou
      const texto = full.replace(/\s+/g, " ").trim().slice(0, 90);
      if (process.env.DB_TRACE) console.error(`[dbtrace] ${Math.round(performance.timeOrigin + performance.now())} ${texto}`);
      const run = (ms: number) => withTimeout(raw(), (pool) => Reflect.apply(pool, thisArg, args) as PromiseLike<unknown>, ms, `consulta [${texto}]`);
      // Consulta lenta (mais de 1 s) vai para o log da Vercel, só com o começo do texto (D71)
      const inicio = performance.now();
      const avisaLenta = <T,>(r: T) => {
        const ms = performance.now() - inicio;
        if (ms > 1000) console.warn(`[db] consulta lenta (${Math.round(ms)} ms): [${texto}]`);
        return r;
      };
      if (!isReadOnlyQuery(full)) return run(QUERY_TIMEOUT_MS).then(avisaLenta);
      return run(READ_RETRY_AFTER_MS).then(avisaLenta, async (e: unknown) => {
        if (!(e instanceof DatabaseTimeoutError) && !isTransientDbError(e)) throw e;
        // Conexão caiu (não foi demora): troca as conexões e espera um instante antes de tentar
        if (!(e instanceof DatabaseTimeoutError)) {
          resetPool(`conexão perdida (${(e as { code?: string }).code ?? "erro de rede"})`);
          await new Promise((r) => setTimeout(r, 300));
        }
        console.error(`[db] tentando de novo numa conexão nova: [${texto}]`);
        return run(QUERY_TIMEOUT_MS);
      });
    },
    get(_target, prop) {
      if (prop === "begin") {
        return (...args: unknown[]) =>
          withTimeout(raw(), (pool) => (pool.begin as (...a: unknown[]) => PromiseLike<unknown>)(...args), TRANSACTION_TIMEOUT_MS, "transação");
      }
      const r = raw();
      const v = Reflect.get(r, prop, r);
      return typeof v === "function" ? v.bind(r) : v;
    },
  });
}

export function sql(): Sql {
  if (!globalForDb.__gcSql) globalForDb.__gcSql = guarded();
  return globalForDb.__gcSql;
}

export type ActorType = "system" | "customer" | "staff" | "webhook";
export type Tx = postgres.TransactionSql;

/**
 * Executa uma transação registrando quem está agindo. Os triggers do banco usam esses valores
 * para preencher o histórico do pedido (order_events).
 */
export async function withActor<T>(
  actor: { type: ActorType; id?: string | null; reason?: string | null },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return sql().begin(async (tx) => {
    await tx`select set_config('gc.actor_type', ${actor.type}, true),
                    set_config('gc.actor_id', ${actor.id ?? ""}, true),
                    set_config('gc.reason', ${actor.reason ?? ""}, true)`;
    return fn(tx);
  }) as Promise<T>;
}
