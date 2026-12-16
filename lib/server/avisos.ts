import "server-only";
import {
  corpoNtfy,
  decideAvisos,
  filaDeEnvio,
  lerConfigAvisos,
  lerEstado,
  lerMetricas,
  NOME_NEGOCIO,
  type AvisoPendente,
  type ConfigAvisos,
  type FonteRemota,
  type MetricasFonte,
  type Negocio,
} from "@/lib/domain/avisos";
import { sql } from "./db";
import { metricasDoDia } from "./metricas";

/**
 * Central de avisos do dono (ntfy): lê as métricas dos três negócios, compara com a última
 * verificação (app_settings → `avisos_estado`) e publica os avisos no tópico do ntfy.
 * As regras ficam em lib/domain/avisos.ts. Nunca vai para o log o tópico, os tokens ou as URLs.
 */

const ESTADO_KEY = "avisos_estado";
const TRAVA_KEY = "avisos_trava";
/** No máximo uma verificação a cada ~2 min (a Vercel pode chamar o cron duas vezes). */
const INTERVALO_S = 110;
const TIMEOUT_FONTE_MS = 10_000;
const TIMEOUT_NTFY_MS = 5_000;

export type ResultadoAvisos =
  | { ligado: false }
  | { ligado: true; pulou: true }
  | {
      ligado: true;
      pulou: false;
      primeira_vez: boolean;
      fontes: Partial<Record<Negocio, "ok" | "falhou">>;
      enviados: number;
      pendentes: number;
    };

/** Uma verificação completa. Sem NTFY_TOPIC, não faz nada. */
export async function verificarAvisos(agora: Date = new Date()): Promise<ResultadoAvisos> {
  const config = lerConfigAvisos(process.env);
  if (!config.ntfy) return { ligado: false };
  if (!(await pegaTrava())) return { ligado: true, pulou: true };

  const leituras = await lerFontes(config);
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${ESTADO_KEY}`;
  const anterior = lerEstado(row?.value);
  const { avisos, estado } = decideAvisos({
    agora,
    anterior,
    leituras,
    limites: config.limites,
    metaDiariaCents: config.metaDiariaCents,
  });

  // Envia em ordem; no 1º erro para e guarda o resto para a próxima verificação
  const fila = filaDeEnvio(estado.pendentes, avisos, agora);
  let enviados = 0;
  for (const aviso of fila) {
    if (!(await publica(config, aviso))) break;
    enviados++;
  }
  estado.pendentes = fila.slice(enviados);

  await sql()`
    insert into public.app_settings (key, value, updated_at) values (${ESTADO_KEY}, ${sql().json(estado)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;

  const fontes: Partial<Record<Negocio, "ok" | "falhou">> = {};
  for (const [n, l] of Object.entries(leituras)) fontes[n as Negocio] = l ? "ok" : "falhou";
  return { ligado: true, pulou: false, primeira_vez: !anterior, fontes, enviados, pendentes: estado.pendentes.length };
}

/** Reserva a verificação (atômico): só passa se a última começou há mais de INTERVALO_S. */
async function pegaTrava(): Promise<boolean> {
  const rows = await sql()<{ key: string }[]>`
    insert into public.app_settings (key, value, updated_at) values (${TRAVA_KEY}, ${sql().json(new Date().toISOString())}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
      where public.app_settings.updated_at < now() - make_interval(secs => ${INTERVALO_S})
    returning key`;
  return rows.length > 0;
}

async function lerFontes(config: ConfigAvisos): Promise<Partial<Record<Negocio, MetricasFonte | null>>> {
  const remotas = Object.entries(config.fontes) as [Exclude<Negocio, "gigachip">, FonteRemota][];
  const [gigachip, ...outras] = await Promise.all([
    // GigaChip: direto no banco, sem passar por HTTP
    metricasDoDia()
      .then((r) => lerMetricas(r))
      .catch((e: unknown) => {
        console.error(`[avisos] GigaChip: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }),
    ...remotas.map(([n, f]) => lerRemota(n, f)),
  ]);
  const leituras: Partial<Record<Negocio, MetricasFonte | null>> = { gigachip };
  remotas.forEach(([n], i) => (leituras[n] = outras[i]));
  return leituras;
}

/** GET <base>/api/metricas com o token no cabeçalho. Qualquer erro = null (conta como falha). */
async function lerRemota(n: Negocio, f: FonteRemota): Promise<MetricasFonte | null> {
  try {
    const res = await fetch(`${f.url}/api/metricas`, {
      headers: { Authorization: `Bearer ${f.token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_FONTE_MS),
    });
    if (!res.ok) {
      console.error(`[avisos] ${NOME_NEGOCIO[n]}: HTTP ${res.status}`);
      return null;
    }
    const lido = lerMetricas(await res.json());
    if (!lido) console.error(`[avisos] ${NOME_NEGOCIO[n]}: resposta em formato inesperado`);
    return lido;
  } catch (e) {
    const motivo = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError") ? "sem resposta em 10 s" : "erro de rede";
    console.error(`[avisos] ${NOME_NEGOCIO[n]}: ${motivo}`);
    return null;
  }
}

/** Publica um aviso no ntfy (JSON na raiz do servidor). true = aceito. */
async function publica(config: ConfigAvisos, aviso: AvisoPendente): Promise<boolean> {
  const ntfy = config.ntfy!;
  try {
    const res = await fetch(ntfy.servidor, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(ntfy.token ? { Authorization: `Bearer ${ntfy.token}` } : {}),
      },
      body: JSON.stringify(corpoNtfy(ntfy.topico, aviso, config.link)),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_NTFY_MS),
    });
    if (!res.ok) console.error(`[avisos] ntfy recusou o aviso: HTTP ${res.status}`);
    return res.ok;
  } catch {
    console.error("[avisos] ntfy sem resposta");
    return false;
  }
}
