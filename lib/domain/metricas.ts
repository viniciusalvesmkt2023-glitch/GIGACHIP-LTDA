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

const int = (n: number | bigint | null | undefined) => Math.round(Number(n ?? 0)) || 0;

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

/**
 * Telas do painel que o widget abre (caminhos relativos, sem domínio). Os filtros são os mesmos
 * atalhos da Visão geral: fixos, sem nenhum dado do cliente.
 */
export const LINKS_PAINEL = {
  ativar: "/painel/pedidos?status=pronto_para_ativacao&ver=abertos",
  conversas: "/painel/conversas?t=novas",
  inadimplentes: "/painel/inadimplencia",
  vendas: "/painel/pedidos",
  teste_gratis: "/painel/teste-gratis",
  indicacoes: "/painel/indicacoes",
  integracoes: "/painel/integracoes",
} as const;

export type LinksPainel = { [K in keyof typeof LINKS_PAINEL]: string };

/** Quantos dias vêm no histórico (`?historico=1`): uns dois meses, terminando hoje. */
export const HISTORICO_DIAS = 62;

export type DiaHistorico = { dia: string; vendas: number; receita_cents: number; ativadas: number };

/** Os `n` dias (YYYY-MM-DD) que terminam em `ate`, do mais antigo para o mais novo. */
export function diasAte(ate: string, n: number): string[] {
  const dias: string[] = [];
  let d = ate;
  for (let i = 0; i < n; i++) {
    dias.push(d);
    d = diaAnterior(d);
  }
  return dias.reverse();
}

/** Linhas de uma consulta agrupada por dia (dias sem movimento simplesmente não vêm). */
export type ContagemDia = { dia: string; n: number };

/**
 * Monta a série diária com todos os dias presentes (dia sem movimento = 0). Linhas fora da
 * janela são ignoradas; linhas repetidas do mesmo dia somam.
 */
export function serieDiaria(
  ate: string,
  dados: { vendas: ContagemDia[]; receita: ContagemDia[]; ativadas: ContagemDia[] },
  n: number = HISTORICO_DIAS,
): DiaHistorico[] {
  const dias = diasAte(ate, n);
  const porDia = new Map(dias.map((dia) => [dia, { dia, vendas: 0, receita_cents: 0, ativadas: 0 }]));
  const soma = (linhas: ContagemDia[], campo: "vendas" | "receita_cents" | "ativadas") => {
    for (const l of linhas) {
      const alvo = porDia.get(l.dia);
      if (alvo) alvo[campo] += int(l.n);
    }
  };
  soma(dados.vendas, "vendas");
  soma(dados.receita, "receita_cents");
  soma(dados.ativadas, "ativadas");
  return dias.map((dia) => porDia.get(dia)!);
}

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
    /** Mensalidades depois da 1ª pagas hoje (D77) e a soma delas. */
    renovacoes?: number;
    receita_renov?: number;
  };
  /** Série por hora de ontem e hoje (mesma consulta do gráfico do painel). */
  serie: { bucket: string; receitaCents: number }[];
  /** Pedidos esperando ativação: total, o mais antigo e os 5 mais antigos (só status e desde quando). */
  fila: { total: number; maisAntigo: Date | null; primeiros: { desde: Date; status: SituacaoFila }[] };
  /** Desde quando espera a conversa sem resposta mais antiga (null = nenhuma). */
  conversaMaisAntiga?: Date | null;
  /** Só com `?historico=1`: série dos últimos dias já preenchida (ver `serieDiaria`). */
  serieDiaria?: DiaHistorico[];
  /**
   * Números extras (teste grátis, Pix de indicação, avisos de pagamento). Cada grupo vem de uma
   * consulta própria: se ela falhar (ou a tabela ainda não existir), o grupo vem `undefined` e os
   * campos dele simplesmente não aparecem na resposta; o resto segue normal.
   */
  testeGratisLigado?: boolean;
  testes?: { pendentes: number; maisAntigo: Date | null; vencidos: number; pedidosHoje: number };
  pixIndicacao?: { pedidos: number; cents: number; maisAntigo: Date | null };
  pagamentos?: { problemas: number; ultimoAviso: Date | null };
};

/** Campos extras de `metricas` (opcionais: somem se a consulta deles falhar). */
export type MetricasExtras = {
  teste_gratis_ligado?: boolean;
  testes_pendentes?: number;
  testes_espera_max_min?: number | null;
  testes_vencidos?: number;
  testes_pedidos_hoje?: number;
  pix_indicacao_pedidos?: number;
  pix_indicacao_cents?: number;
  pix_indicacao_espera_max_min?: number | null;
  pagamentos_avisos_problema?: number;
  pagamentos_ultimo_aviso_min?: number | null;
};

/** Monta os campos extras de `metricas`, só dos grupos que vieram. */
export function metricasExtras(e: EntradaMetricas): MetricasExtras {
  const espera = (d: Date | null) => (d ? minutosDesde(d, e.agora) : null);
  return {
    ...(typeof e.testeGratisLigado === "boolean" ? { teste_gratis_ligado: e.testeGratisLigado } : {}),
    ...(e.testes
      ? {
          testes_pendentes: int(e.testes.pendentes),
          testes_espera_max_min: espera(e.testes.maisAntigo),
          testes_vencidos: int(e.testes.vencidos),
          testes_pedidos_hoje: int(e.testes.pedidosHoje),
        }
      : {}),
    ...(e.pixIndicacao
      ? {
          pix_indicacao_pedidos: int(e.pixIndicacao.pedidos),
          pix_indicacao_cents: int(e.pixIndicacao.cents),
          pix_indicacao_espera_max_min: espera(e.pixIndicacao.maisAntigo),
        }
      : {}),
    ...(e.pagamentos
      ? {
          pagamentos_avisos_problema: int(e.pagamentos.problemas),
          pagamentos_ultimo_aviso_min: espera(e.pagamentos.ultimoAviso),
        }
      : {}),
  };
}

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
    renovacoes: number;
    receita_renov_cents: number;
  };
  metricas: MetricasExtras & {
    para_ativar: number;
    para_ativar_espera_max_min: number | null;
    ativadas_hoje: number;
    inadimplentes: number;
    inadimplentes_em_aberto_cents: number;
    conversas_sem_resposta: number;
    conversas_espera_max_min: number | null;
    fila: { espera_min: number; situacao: SituacaoFila }[];
  };
  links: LinksPainel;
  serie_diaria?: DiaHistorico[];
};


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
      renovacoes: int(e.numeros.renovacoes),
      receita_renov_cents: int(e.numeros.receita_renov),
    },
    metricas: {
      para_ativar: int(e.fila.total),
      para_ativar_espera_max_min: e.fila.maisAntigo ? minutosDesde(e.fila.maisAntigo, e.agora) : null,
      ativadas_hoje: int(e.numeros.ativadas),
      inadimplentes: int(e.numeros.inadimplentes),
      inadimplentes_em_aberto_cents: int(e.numeros.em_aberto_cents),
      conversas_sem_resposta: int(e.numeros.nao_lidas),
      conversas_espera_max_min: e.conversaMaisAntiga ? minutosDesde(e.conversaMaisAntiga, e.agora) : null,
      fila: e.fila.primeiros
        .slice()
        .sort((a, b) => a.desde.getTime() - b.desde.getTime())
        .slice(0, 5)
        .map((f) => ({ espera_min: minutosDesde(f.desde, e.agora), situacao: f.status })),
      ...metricasExtras(e),
    },
    links: { ...LINKS_PAINEL },
    ...(e.serieDiaria
      ? { serie_diaria: e.serieDiaria.map((d) => ({ dia: d.dia, vendas: int(d.vendas), receita_cents: int(d.receita_cents), ativadas: int(d.ativadas) })) }
      : {}),
  };
}
