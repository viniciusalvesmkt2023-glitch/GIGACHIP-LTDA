import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Métricas para o widget de área de trabalho do dono (GET /api/metricas) — regras puras, testáveis.
 * O formato da resposta é combinado com os outros sistemas do dono (versão 1): não mudar sem
 * mudar o widget junto. Nada de dado pessoal aqui: só números e tempos de espera.
 */

export const METRICAS_VERSAO = 1;
/** Token menor que isso conta como "não configurado" (evita senha fraca em produção). */
export const METRICS_TOKEN_MIN = 24;
const TZ = "America/Sao_Paulo";

export type ResultadoToken = "ok" | "nao_configurado" | "nao_autorizado";

/**
 * Confere o cabeçalho `Authorization: Bearer <token>` em tempo constante. Compara os hashes
 * (mesmo tamanho sempre), assim nem o tamanho do token vaza pelo tempo de resposta.
 */
export function confereToken(authorization: string | null | undefined, token: string | null | undefined): ResultadoToken {
  const esperado = token?.trim() ?? "";
  if (esperado.length < METRICS_TOKEN_MIN) return "nao_configurado";
  const recebido = (authorization ?? "").trim();
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(recebido), h(`Bearer ${esperado}`)) ? "ok" : "nao_autorizado";
}

/** Data (YYYY-MM-DD) no horário de São Paulo. */
export function diaSp(agora: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

/** Dia anterior (YYYY-MM-DD). */
export function diaAnterior(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Separa a série por hora (baldes "YYYY-MM-DDTHH", hora local de São Paulo) em 24 posições
 * para cada dia. Baldes de outros dias são ignorados; hora sem venda fica 0.
 */
export function receitaPorHora(
  serie: { bucket: string; receitaCents: number }[],
  dia: string,
): number[] {
  const horas = Array.from({ length: 24 }, () => 0);
  for (const s of serie) {
    if (s.bucket.slice(0, 10) !== dia) continue;
    const h = Number(s.bucket.slice(11, 13));
    if (Number.isInteger(h) && h >= 0 && h < 24) horas[h] += Math.round(s.receitaCents);
  }
  return horas;
}

/** Minutos inteiros desde `desde` (nunca negativo, por causa de relógios levemente diferentes). */
export function minutosDesde(desde: Date, agora: Date): number {
  return Math.max(0, Math.floor((agora.getTime() - desde.getTime()) / 60_000));
}

export type SituacaoFila = "pronto_para_ativacao" | "em_ativacao";

export type EntradaMetricas = {
  agora: Date;
  /** Números da Visão geral de hoje (mesma consulta do painel). */
  numeros: {
    vendas: number;
    receita: number;
    receita_ant: number;
    ativadas: number;
    inadimplentes: number;
    em_aberto_cents: number;
    nao_lidas: number;
  };
  /** Série por hora de ontem e hoje (mesma consulta do gráfico do painel). */
  serie: { bucket: string; receitaCents: number }[];
  /** Pedidos esperando ativação: total, o mais antigo e os 5 mais antigos (só status e desde quando). */
  fila: { total: number; maisAntigo: Date | null; primeiros: { desde: Date; status: SituacaoFila }[] };
};

export type RespostaMetricas = {
  versao: number;
  produto: "gigachip";
  gerado_em: string;
  dia: string;
  vendas: {
    quantidade: number;
    receita_cents: number;
    por_hora_cents: number[];
    ontem_por_hora_cents: number[];
    ontem_ate_agora_cents: number;
  };
  metricas: {
    para_ativar: number;
    para_ativar_espera_max_min: number | null;
    ativadas_hoje: number;
    inadimplentes: number;
    inadimplentes_em_aberto_cents: number;
    conversas_sem_resposta: number;
    fila: { espera_min: number; situacao: SituacaoFila }[];
  };
};

const int = (n: number | bigint | null | undefined) => Math.round(Number(n ?? 0)) || 0;

/** Monta a resposta escolhendo campo por campo (nada além do combinado sai daqui). */
export function montaMetricas(e: EntradaMetricas): RespostaMetricas {
  const dia = diaSp(e.agora);
  const ontem = diaAnterior(dia);
  return {
    versao: METRICAS_VERSAO,
    produto: "gigachip",
    gerado_em: e.agora.toISOString(),
    dia,
    vendas: {
      quantidade: int(e.numeros.vendas),
      receita_cents: int(e.numeros.receita),
      por_hora_cents: receitaPorHora(e.serie, dia),
      ontem_por_hora_cents: receitaPorHora(e.serie, ontem),
      ontem_ate_agora_cents: int(e.numeros.receita_ant),
    },
    metricas: {
      para_ativar: int(e.fila.total),
      para_ativar_espera_max_min: e.fila.maisAntigo ? minutosDesde(e.fila.maisAntigo, e.agora) : null,
      ativadas_hoje: int(e.numeros.ativadas),
      inadimplentes: int(e.numeros.inadimplentes),
      inadimplentes_em_aberto_cents: int(e.numeros.em_aberto_cents),
      conversas_sem_resposta: int(e.numeros.nao_lidas),
      fila: e.fila.primeiros
        .slice()
        .sort((a, b) => a.desde.getTime() - b.desde.getTime())
        .slice(0, 5)
        .map((f) => ({ espera_min: minutosDesde(f.desde, e.agora), situacao: f.status })),
    },
  };
}
