import { diaSp } from "./metricas";
import { formatBRL } from "./money";

/**
 * Central de avisos do dono (ntfy no celular, espelhado no Galaxy Watch) — regras puras, testáveis.
 * Compara a leitura atual das métricas dos três negócios (GigaChip, HoraBoa e Publizo, mesmo
 * contrato de GET /api/metricas) com o estado salvo da última vez e decide quais avisos mandar.
 * Só números do negócio: nenhum nome, telefone, CPF ou id de cliente entra num aviso.
 */

export const NEGOCIOS = ["gigachip", "horaboa", "publizo"] as const;
export type Negocio = (typeof NEGOCIOS)[number];
export const NOME_NEGOCIO: Record<Negocio, string> = { gigachip: "GigaChip", horaboa: "HoraBoa", publizo: "Publizo" };

const TZ = "America/Sao_Paulo";
/** A partir desta hora (São Paulo) sai o resumo do dia, uma vez por dia. */
export const HORA_RESUMO = 23;
/** Aviso que não conseguiu sair (ntfy fora do ar) é tentado de novo por até 30 min. */
export const PENDENTE_MAX_MIN = 30;
export const PENDENTES_MAX = 20;

/** Prioridade do ntfy: 1 mínima, 2 baixa, 3 padrão, 4 alta, 5 urgente. */
export type Prioridade = 1 | 2 | 3 | 4 | 5;
/**
 * Um aviso. O emoji vem das `tags` (o app do ntfy mostra a tag como emoji antes do título:
 * "moneybag" → 💰), por isso o título não repete o emoji.
 */
export type Aviso = { titulo: string; mensagem: string; prioridade: Prioridade; tags: string[] };
export type AvisoPendente = Aviso & { criado_em: string };

/** O que interessa da resposta de GET /api/metricas (contrato comum dos três sistemas). */
export type MetricasFonte = {
  dia: string;
  quantidade: number;
  receita_cents: number;
  ontem_ate_agora_cents: number;
  /** Só os campos numéricos (ou null) de `metricas`; listas como `fila` ficam de fora. */
  metricas: Record<string, number | null>;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Lê a resposta de /api/metricas de qualquer um dos negócios. Formato inesperado = null (falha). */
export function lerMetricas(json: unknown): MetricasFonte | null {
  const r = obj(json);
  const vendas = obj(r?.vendas);
  if (!r || !vendas || typeof r.dia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(r.dia)) return null;
  const quantidade = num(vendas.quantidade);
  const receita = num(vendas.receita_cents);
  if (quantidade === null || receita === null) return null;
  const metricas: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(obj(r.metricas) ?? {})) {
    if (v === null || num(v) !== null) metricas[k] = v as number | null;
  }
  return {
    dia: r.dia,
    quantidade: Math.round(quantidade),
    receita_cents: Math.round(receita),
    ontem_ate_agora_cents: Math.round(num(vendas.ontem_ate_agora_cents) ?? 0),
    metricas,
  };
}

export type Limites = {
  /** Linha esperando ativação (GigaChip) há pelo menos isso, em minutos. */
  ativacaoMin: number;
  /** Conversa sem resposta (GigaChip e HoraBoa) há pelo menos isso, em minutos. */
  conversaMin: number;
  /** Postagens que falharam hoje (Publizo). */
  postagensFalhas: number;
  /** Verificações seguidas sem resposta até avisar que o sistema caiu. */
  falhasSeguidas: number;
};
export const LIMITES_PADRAO: Limites = { ativacaoMin: 120, conversaMin: 30, postagensFalhas: 10, falhasSeguidas: 3 };

export type FonteRemota = { url: string; token: string };
export type ConfigAvisos = {
  /** null = central de avisos desligada (NTFY_TOPIC vazio ou inválido). */
  ntfy: { servidor: string; topico: string; token: string | null } | null;
  link: string | null;
  metaDiariaCents: number | null;
  limites: Limites;
  /** HoraBoa e Publizo são opcionais: sem URL ou token, ficam de fora. */
  fontes: Partial<Record<Exclude<Negocio, "gigachip">, FonteRemota>>;
};

const texto = (v: string | undefined) => v?.trim() || null;
const inteiroPositivo = (v: string | undefined): number | null => {
  const t = texto(v);
  if (!t || !/^\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const urlHttp = (v: string | undefined): string | null => {
  const t = texto(v);
  if (!t) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? t.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
};

/** Lê a configuração das variáveis de ambiente (valores ruins voltam ao padrão ou desligam). */
export function lerConfigAvisos(env: Record<string, string | undefined>): ConfigAvisos {
  const topico = texto(env.NTFY_TOPIC);
  const servidor = env.NTFY_SERVER?.trim() ? urlHttp(env.NTFY_SERVER) : "https://ntfy.sh";
  const fonte = (url: string | undefined, token: string | undefined): FonteRemota | undefined => {
    const u = urlHttp(url);
    const t = texto(token);
    return u && t ? { url: u, token: t } : undefined;
  };
  const horaboa = fonte(env.HORABOA_METRICS_URL, env.HORABOA_METRICS_TOKEN);
  const publizo = fonte(env.PUBLIZO_METRICS_URL, env.PUBLIZO_METRICS_TOKEN);
  return {
    // Tópico do ntfy: letras, números, "-" e "_" (até 64)
    ntfy: topico && /^[\w-]{1,64}$/.test(topico) && servidor ? { servidor, topico, token: texto(env.NTFY_TOKEN) } : null,
    link: urlHttp(env.AVISOS_LINK),
    metaDiariaCents: inteiroPositivo(env.AVISOS_META_DIARIA_CENTS),
    limites: {
      ativacaoMin: inteiroPositivo(env.AVISOS_ATIVACAO_MIN) ?? LIMITES_PADRAO.ativacaoMin,
      conversaMin: inteiroPositivo(env.AVISOS_CONVERSA_MIN) ?? LIMITES_PADRAO.conversaMin,
      postagensFalhas: inteiroPositivo(env.AVISOS_POSTAGENS_FALHAS) ?? LIMITES_PADRAO.postagensFalhas,
      falhasSeguidas: inteiroPositivo(env.AVISOS_FALHAS_SEGUIDAS) ?? LIMITES_PADRAO.falhasSeguidas,
    },
    fontes: { ...(horaboa ? { horaboa } : {}), ...(publizo ? { publizo } : {}) },
  };
}

/** Última leitura de vendas guardada (só números do dia). */
export type FotoVendas = { dia: string; quantidade: number; receita_cents: number };
export type EstadoFonte = { vendas: FotoVendas | null; falhas: number; fora_do_ar: boolean };
/** Guardado em app_settings (chave `avisos_estado`) entre uma verificação e a outra. */
export type EstadoAvisos = {
  versao: 1;
  fontes: Partial<Record<Negocio, EstadoFonte>>;
  /** Alertas que já foram avisados e ainda estão valendo (ex.: "gigachip:ativacao"). */
  alertas: string[];
  /** Dia (YYYY-MM-DD) em que a meta já foi avisada / o resumo já saiu. */
  meta_dia: string | null;
  resumo_dia: string | null;
  pendentes: AvisoPendente[];
};

/** Lê o estado salvo; formato desconhecido = null (conta como primeira vez, sem enxurrada). */
export function lerEstado(json: unknown): EstadoAvisos | null {
  const r = obj(json);
  if (!r || r.versao !== 1) return null;
  const fontes: EstadoAvisos["fontes"] = {};
  const f = obj(r.fontes) ?? {};
  for (const n of NEGOCIOS) {
    const e = obj(f[n]);
    if (!e) continue;
    const v = obj(e.vendas);
    const foto =
      v && typeof v.dia === "string" && num(v.quantidade) !== null && num(v.receita_cents) !== null
        ? { dia: v.dia, quantidade: v.quantidade as number, receita_cents: v.receita_cents as number }
        : null;
    fontes[n] = { vendas: foto, falhas: num(e.falhas) ?? 0, fora_do_ar: e.fora_do_ar === true };
  }
  const dia = (v: unknown) => (typeof v === "string" ? v : null);
  const pendentes = Array.isArray(r.pendentes)
    ? (r.pendentes as unknown[]).flatMap((p) => {
        const a = obj(p);
        if (!a || typeof a.titulo !== "string" || typeof a.mensagem !== "string" || typeof a.criado_em !== "string") return [];
        const prioridade = [1, 2, 3, 4, 5].includes(a.prioridade as number) ? (a.prioridade as Prioridade) : 3;
        const tags = Array.isArray(a.tags) ? a.tags.filter((t): t is string => typeof t === "string") : [];
        return [{ titulo: a.titulo, mensagem: a.mensagem, prioridade, tags, criado_em: a.criado_em }];
      })
    : [];
  return {
    versao: 1,
    fontes,
    alertas: Array.isArray(r.alertas) ? r.alertas.filter((a): a is string => typeof a === "string") : [],
    meta_dia: dia(r.meta_dia),
    resumo_dia: dia(r.resumo_dia),
    pendentes,
  };
}

/** Hora cheia (0–23) no horário de São Paulo. */
export function horaSp(agora: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(agora));
}

/** Espera em texto curto: 45 → "45 min"; 130 → "2h10"; 180 → "3h". */
export function formataEspera(min: number): string {
  const m = Math.max(0, Math.floor(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto === 0 ? `${h}h` : `${h}h${String(resto).padStart(2, "0")}`;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "+20% vs ontem", "-5% vs ontem", "igual a ontem", "ontem R$ 0,00". */
export function comparaOntem(hojeCents: number, ontemCents: number): string {
  if (ontemCents <= 0) return hojeCents > 0 ? `ontem ${formatBRL(0)}` : "igual a ontem";
  const pct = Math.round(((hojeCents - ontemCents) / ontemCents) * 100);
  if (pct === 0) return "igual a ontem";
  return `${pct > 0 ? "+" : ""}${pct}% vs ontem`;
}

/**
 * Venda nova: a quantidade de vendas do dia subiu. Na virada do dia, a base é zero (as vendas
 * do dia novo ainda não foram avisadas). Sem leitura anterior, só guarda (nada de aviso).
 */
export function avisoDeVenda(n: Negocio, antes: FotoVendas | null, agora: MetricasFonte): Aviso | null {
  if (!antes || agora.dia < antes.dia) return null;
  const base = agora.dia === antes.dia ? antes : { quantidade: 0, receita_cents: 0 };
  const novas = agora.quantidade - base.quantidade;
  if (novas <= 0) return null;
  const receitaNova = agora.receita_cents - base.receita_cents;
  const partes = receitaNova > 0 ? [formatBRL(receitaNova)] : [];
  partes.push(`hoje ${formatBRL(agora.receita_cents)} em ${plural(agora.quantidade, "venda", "vendas")}`);
  return {
    titulo: `${NOME_NEGOCIO[n]}: ${novas === 1 ? "nova venda" : `${novas} novas vendas`}`,
    mensagem: partes.join(" · "),
    prioridade: 3,
    tags: ["moneybag"],
  };
}

type Condicao = { chave: string; ativa: boolean; aviso: () => Aviso };

const alerta = (titulo: string, mensagem: string): Aviso => ({ titulo, mensagem, prioridade: 4, tags: ["warning"] });

/** Condições de alerta de cada negócio (ligam e desligam conforme os números). */
export function condicoes(n: Negocio, m: MetricasFonte, limites: Limites): Condicao[] {
  const v = (campo: string) => m.metricas[campo] ?? null;
  const nome = NOME_NEGOCIO[n];
  const lista: Condicao[] = [];
  if (n === "gigachip") {
    const espera = v("para_ativar_espera_max_min");
    lista.push({
      chave: "gigachip:ativacao",
      ativa: espera !== null && espera >= limites.ativacaoMin,
      aviso: () =>
        alerta(`${nome}: linha esperando ativação`, `Linha esperando ativação há ${formataEspera(espera ?? 0)} · ${v("para_ativar") ?? 0} na fila`),
    });
  }
  if (n === "gigachip" || n === "horaboa") {
    const espera = v("conversas_espera_max_min");
    lista.push({
      chave: `${n}:conversa`,
      ativa: espera !== null && espera >= limites.conversaMin,
      aviso: () =>
        alerta(
          `${nome}: conversa sem resposta`,
          `Conversa sem resposta há ${formataEspera(espera ?? 0)} · ${v("conversas_sem_resposta") ?? 0} sem resposta`,
        ),
    });
  }
  if (n === "publizo") {
    const falhas = v("postagens_falhas_hoje");
    lista.push({
      chave: "publizo:postagens",
      ativa: falhas !== null && falhas >= limites.postagensFalhas,
      aviso: () => alerta(`${nome}: postagens falhando`, `${plural(falhas ?? 0, "postagem falhou", "postagens falharam")} hoje`),
    });
  }
  return lista;
}

export type EntradaAvisos = {
  agora: Date;
  anterior: EstadoAvisos | null;
  /** Negócio ausente = não configurado; null = não respondeu (ou respondeu algo inválido). */
  leituras: Partial<Record<Negocio, MetricasFonte | null>>;
  limites: Limites;
  metaDiariaCents: number | null;
};

/**
 * Decide os avisos desta verificação e o estado novo. Regras:
 * - venda: quantidade do dia subiu (ver `avisoDeVenda`);
 * - alerta: avisa quando a condição passa a valer; só avisa de novo depois de ela sair e voltar.
 *   Negócio que não respondeu mantém os alertas como estavam (não "volta" ao responder);
 * - fora do ar: `falhasSeguidas` verificações seguidas sem resposta; e um aviso quando volta;
 * - meta do dia: soma da receita de hoje dos negócios chega na meta, uma vez por dia;
 * - resumo: a partir das 23h (São Paulo), uma vez por dia;
 * - primeira vez (sem estado salvo): só guarda, não manda nada (nada de enxurrada).
 */
export function decideAvisos(e: EntradaAvisos): { avisos: Aviso[]; estado: EstadoAvisos } {
  const hoje = diaSp(e.agora);
  const anterior = e.anterior;
  const alertas = new Set(anterior?.alertas ?? []);
  const estado: EstadoAvisos = {
    versao: 1,
    fontes: {},
    alertas: [],
    meta_dia: anterior?.meta_dia ?? null,
    resumo_dia: anterior?.resumo_dia ?? null,
    pendentes: anterior?.pendentes ?? [],
  };
  const avisos: Aviso[] = [];

  for (const n of NEGOCIOS) {
    const nome = NOME_NEGOCIO[n];
    if (!(n in e.leituras)) {
      // Não configurado (ou deixou de ser): esquece o que havia dele
      for (const a of alertas) if (a.startsWith(`${n}:`)) alertas.delete(a);
      continue;
    }
    const antes = anterior?.fontes[n];
    const leitura = e.leituras[n] ?? null;
    if (!leitura) {
      const falhas = (antes?.falhas ?? 0) + 1;
      let fora = antes?.fora_do_ar ?? false;
      if (!fora && falhas >= e.limites.falhasSeguidas) {
        fora = true;
        avisos.push(alerta(`${nome} não está respondendo`, `Sem resposta nas últimas ${plural(falhas, "verificação", "verificações")}`));
      }
      estado.fontes[n] = { vendas: antes?.vendas ?? null, falhas, fora_do_ar: fora };
      continue;
    }
    if (antes?.fora_do_ar) {
      avisos.push({ titulo: `${nome} voltou a responder`, mensagem: "Os números estão chegando de novo.", prioridade: 3, tags: ["white_check_mark"] });
    }
    const venda = avisoDeVenda(n, antes?.vendas ?? null, leitura);
    if (venda) avisos.push(venda);
    // Leitura de um dia anterior ao já guardado (relógio atrasado) não apaga a foto mais nova
    const foto = antes?.vendas && leitura.dia < antes.vendas.dia ? antes.vendas : null;
    estado.fontes[n] = {
      vendas: foto ?? { dia: leitura.dia, quantidade: leitura.quantidade, receita_cents: leitura.receita_cents },
      falhas: 0,
      fora_do_ar: false,
    };
    for (const c of condicoes(n, leitura, e.limites)) {
      if (!c.ativa) alertas.delete(c.chave);
      else if (!alertas.has(c.chave)) {
        alertas.add(c.chave);
        avisos.push(c.aviso());
      }
    }
  }
  estado.alertas = [...alertas].sort();

  // Meta do dia: receita de hoje somada (negócio fora do ar entra com a última leitura de hoje)
  if (e.metaDiariaCents && estado.meta_dia !== hoje) {
    const soma = receitaDoDia(estado, hoje);
    if (soma >= e.metaDiariaCents) {
      estado.meta_dia = hoje;
      avisos.push({
        titulo: "Meta do dia batida!",
        mensagem: `Hoje ${formatBRL(soma)} somando os negócios (meta ${formatBRL(e.metaDiariaCents)})`,
        prioridade: 3,
        tags: ["dart"],
      });
    }
  }

  if (horaSp(e.agora) >= HORA_RESUMO && estado.resumo_dia !== hoje) {
    estado.resumo_dia = hoje;
    avisos.push(resumoDoDia(hoje, estado, e.leituras));
  }

  return { avisos: anterior ? avisos : [], estado };
}

function receitaDoDia(estado: EstadoAvisos, hoje: string): number {
  let soma = 0;
  for (const n of NEGOCIOS) {
    const v = estado.fontes[n]?.vendas;
    if (v && v.dia === hoje) soma += v.receita_cents;
  }
  return soma;
}

/** Resumo do dia: receita e vendas de cada negócio, comparando com ontem até a mesma hora. */
export function resumoDoDia(
  hoje: string,
  estado: EstadoAvisos,
  leituras: Partial<Record<Negocio, MetricasFonte | null>>,
): Aviso {
  const linhas: string[] = [];
  let receita = 0;
  let vendas = 0;
  let ontem = 0;
  let comparavel = true;
  for (const n of NEGOCIOS) {
    if (!(n in leituras)) continue;
    const l = leituras[n];
    if (l && l.dia === hoje) {
      receita += l.receita_cents;
      vendas += l.quantidade;
      ontem += l.ontem_ate_agora_cents;
      linhas.push(
        `${NOME_NEGOCIO[n]}: ${formatBRL(l.receita_cents)} · ${plural(l.quantidade, "venda", "vendas")} (${comparaOntem(l.receita_cents, l.ontem_ate_agora_cents)})`,
      );
      continue;
    }
    comparavel = false;
    const v = estado.fontes[n]?.vendas;
    if (v && v.dia === hoje) {
      receita += v.receita_cents;
      vendas += v.quantidade;
      linhas.push(`${NOME_NEGOCIO[n]}: ${formatBRL(v.receita_cents)} · ${plural(v.quantidade, "venda", "vendas")} (última leitura)`);
    } else {
      linhas.push(`${NOME_NEGOCIO[n]}: sem resposta`);
    }
  }
  const total = `Total: ${formatBRL(receita)} · ${plural(vendas, "venda", "vendas")}`;
  linhas.push(comparavel ? `${total} (${comparaOntem(receita, ontem)})` : total);
  const [, mes, dia] = hoje.split("-");
  return { titulo: `Resumo do dia ${dia}/${mes}`, mensagem: linhas.join("\n"), prioridade: 2, tags: ["bar_chart"] };
}

/**
 * Fila de envio: avisos que ficaram para trás (ntfy fora do ar) há até PENDENTE_MAX_MIN, mais os
 * novos, no máximo PENDENTES_MAX (ficam os mais recentes).
 */
export function filaDeEnvio(pendentes: AvisoPendente[], novos: Aviso[], agora: Date): AvisoPendente[] {
  const limite = agora.getTime() - PENDENTE_MAX_MIN * 60_000;
  const antigos = pendentes.filter((p) => {
    const t = Date.parse(p.criado_em);
    return Number.isFinite(t) && t >= limite;
  });
  const criado_em = agora.toISOString();
  return [...antigos, ...novos.map((a) => ({ ...a, criado_em }))].slice(-PENDENTES_MAX);
}

/** Corpo JSON da publicação no ntfy (POST na raiz do servidor; evita acento em cabeçalho HTTP). */
export function corpoNtfy(topico: string, aviso: Aviso, link: string | null) {
  return {
    topic: topico,
    title: aviso.titulo,
    message: aviso.mensagem,
    priority: aviso.prioridade,
    tags: aviso.tags,
    ...(link ? { click: link } : {}),
  };
}
