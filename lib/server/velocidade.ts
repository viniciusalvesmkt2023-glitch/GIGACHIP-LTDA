import "server-only";
import postgres from "postgres";
import { sql } from "./db";
import { env } from "./env";

/** Regiões que aparecem na tela (Vercel e Supabase/AWS). */
const LUGAR: Record<string, string> = {
  gru1: "São Paulo", "sa-east-1": "São Paulo",
  iad1: "EUA (Virgínia)", "us-east-1": "EUA (Virgínia)", "us-east-2": "EUA (Ohio)",
  sfo1: "EUA (Califórnia)", "us-west-1": "EUA (Califórnia)", "us-west-2": "EUA (Oregon)",
  "eu-central-1": "Alemanha", fra1: "Alemanha", "eu-west-1": "Irlanda", dub1: "Irlanda",
};

/**
 * Diagnóstico de velocidade (D71): onde o servidor roda, onde o banco está e quanto demora cada ida
 * e volta ao banco — numa conexão nova (como depois de um tempo parado) e nas já abertas.
 * Só o nome da região sai do endereço do banco; usuário e senha nunca.
 */
export async function dbSpeed() {
  const servidor = process.env.VERCEL_REGION ?? "local";
  let banco = "desconhecida";
  try {
    const host = new URL(env().DATABASE_URL).hostname;
    banco = /([a-z]{2}-[a-z]+-\d)/.exec(host)?.[1] ?? (/^(localhost|127\.)/.test(host) ? "local" : "desconhecida");
  } catch {
    // endereço em outro formato
  }
  const t0 = performance.now();
  const nova = postgres(env().DATABASE_URL, { prepare: false, max: 1, connect_timeout: 10 });
  let conexaoNovaMs: number | null = null;
  try {
    await nova`select 1`;
    conexaoNovaMs = Math.round(performance.now() - t0);
  } catch {
    conexaoNovaMs = null;
  } finally {
    await nova.end({ timeout: 2 }).catch(() => undefined);
  }
  await sql()`select 1`; // aquece
  const idas: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    await sql()`select 1`;
    idas.push(performance.now() - t);
  }
  const consultaMs = Math.round(Math.min(...idas) * 10) / 10;
  return {
    servidor: `${servidor}${LUGAR[servidor] ? ` (${LUGAR[servidor]})` : ""}`,
    banco: `${banco}${LUGAR[banco] ? ` (${LUGAR[banco]})` : ""}`,
    mesmaCidade: Boolean(LUGAR[servidor] && LUGAR[servidor] === LUGAR[banco]),
    conexaoNovaMs,
    consultaMs,
  };
}
