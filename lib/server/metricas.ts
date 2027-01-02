import "server-only";
import {
  diaAnterior,
  diasAte,
  diaSp,
  HISTORICO_DIAS,
  montaMetricas,
  serieDiaria,
  type ContagemDia,
  type RespostaMetricas,
  type SituacaoFila,
} from "@/lib/domain/metricas";
import { vendasPorPeriodo } from "./admin";
import { sql } from "./db";
import { TESTE_SITE_KEY } from "./teste-site";
import { overviewKpis } from "./visao-geral";

/**
 * Métricas do dia para o widget do dono (GET /api/metricas). Só leitura e só números: reaproveita
 * as consultas da Visão geral (vendas, receita, ativadas, inadimplência, conversas) e do gráfico
 * por hora, para o widget mostrar exatamente o que o painel mostra.
 */
export async function metricasDoDia(
  agora: Date = new Date(),
  opcoes: { historico?: boolean } = {},
): Promise<RespostaMetricas> {
  const hoje = diaSp(agora);
  const ontem = diaAnterior(hoje);
  const [numeros, serie, fila, conversaMaisAntiga, historico, testeGratisLigado, testes, pixIndicacao, pagamentos] = await Promise.all([
    overviewKpis(hoje, hoje),
    // ontem + hoje numa consulta só: 48 baldes de 1 hora (horário de São Paulo)
    vendasPorPeriodo(ontem, hoje, "hora"),
    filaDeAtivacao(),
    conversaSemRespostaMaisAntiga(),
    // O histórico só é consultado quando o widget pede (?historico=1)
    opcoes.historico ? historicoDiario(hoje) : Promise.resolve(undefined),
    // Extras: cada um pode falhar sozinho (campo some da resposta, o resto segue)
    opcional("teste grátis ligado", testeGratisLigadoNoSite),
    opcional("testes grátis", () => testesGratis(hoje)),
    opcional("pix de indicação", pixDeIndicacao),
    opcional("avisos de pagamento", avisosDePagamento),
  ]);
  return montaMetricas({
    agora,
    numeros,
    serie,
    fila,
    conversaMaisAntiga,
    serieDiaria: historico,
    testeGratisLigado,
    testes,
    pixIndicacao,
    pagamentos,
  });
}

/**
 * Roda uma consulta extra sem derrubar o widget: se falhar (ex.: tabela de uma migração ainda não
 * aplicada), devolve `undefined` e os campos dela ficam de fora. No log, só a mensagem do erro.
 */
async function opcional<T>(nome: string, consulta: () => Promise<T>): Promise<T | undefined> {
  try {
    return await consulta();
  } catch (e) {
    console.error(`[metricas] ${nome}: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

/** Teste grátis à mostra no site (D95): mesma chave de Configurações; sem a chave = desligado. */
async function testeGratisLigadoNoSite(): Promise<boolean> {
  const [row] = await sql()<{ value: unknown }[]>`select value from public.app_settings where key = ${TESTE_SITE_KEY}`;
  return row?.value === true;
}

/**
 * Teste grátis (D78): pedidos esperando a equipe (e desde quando o mais antigo), testes que já
 * passaram das 24 horas e pedidos de hoje (dia de São Paulo). Só contagens e tempos.
 */
async function testesGratis(hoje: string) {
  const [r] = await sql()<{ pendentes: number; mais_antigo: Date | null; vencidos: number; hoje: number }[]>`
    with j as (
      select (${hoje}::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
             (${hoje}::date + 1)::timestamp at time zone 'America/Sao_Paulo' as fim
    )
    select count(*) filter (where t.status = 'novo')::int as pendentes,
           min(t.created_at) filter (where t.status = 'novo') as mais_antigo,
           count(*) filter (where t.status = 'em_teste' and t.ends_at < now())::int as vencidos,
           count(*) filter (where t.created_at >= j.ini and t.created_at < j.fim)::int as hoje
    from public.free_trials t, j
    where t.status in ('novo', 'em_teste') or t.created_at >= j.ini`;
  return {
    pendentes: r?.pendentes ?? 0,
    maisAntigo: r?.mais_antigo ? new Date(r.mais_antigo) : null,
    vencidos: r?.vencidos ?? 0,
    pedidosHoje: r?.hoje ?? 0,
  };
}

/** Pix de indicação esperando o dono pagar (mesma regra do selo de Indicações no menu do painel). */
async function pixDeIndicacao() {
  const [r] = await sql()<{ pedidos: number; cents: number; mais_antigo: Date | null }[]>`
    select count(*)::int as pedidos, coalesce(sum(amount_cents), 0)::int as cents, min(created_at) as mais_antigo
    from public.referral_redemptions where kind = 'pix' and status = 'pedido'`;
  return { pedidos: r?.pedidos ?? 0, cents: r?.cents ?? 0, maisAntigo: r?.mais_antigo ? new Date(r.mais_antigo) : null };
}

/**
 * Avisos de pagamento (Asaas + Mercado Pago): problemas dos últimos 7 dias com o mesmo critério de
 * `webhookHealth` (Integrações), somados, e o aviso mais recente. Uma leitura só da tabela.
 */
async function avisosDePagamento() {
  const [r] = await sql()<{ problemas: number; ultimo: Date | null }[]>`
    select count(*) filter (
             where received_at > now() - interval '7 days'
               and ((processed_at is null and last_error is not null) or last_error like '%valor divergente%' or last_error like 'atenção:%')
           )::int as problemas,
           max(received_at) as ultimo
    from public.webhook_events where provider in ('asaas', 'mercadopago')`;
  return { problemas: r?.problemas ?? 0, ultimoAviso: r?.ultimo ? new Date(r.ultimo) : null };
}

/**
 * Conversa sem resposta há mais tempo, com a mesma regra de "conversas sem resposta" da Visão
 * geral (nova, ou aberta com mensagem não lida). Conta desde a última mensagem do cliente.
 */
async function conversaSemRespostaMaisAntiga(): Promise<Date | null> {
  const [r] = await sql()<{ desde: Date | null }[]>`
    select min(coalesce(last_inbound_at, created_at)) as desde from public.wa_conversations
    where status = 'nova' or (status = 'aberta' and unread_count > 0)`;
  return r?.desde ? new Date(r.desde) : null;
}

/**
 * Últimos HISTORICO_DIAS dias (horário de São Paulo), com os mesmos critérios dos números de hoje:
 * vendas = primeiros pagamentos confirmados/recebidos; receita = todos os pagamentos
 * confirmados/recebidos (ambos pelo paid_at); ativadas = orders.activated_at. Uma consulta
 * agrupada por métrica; os dias sem movimento são preenchidos com 0 em `serieDiaria`.
 */
async function historicoDiario(hoje: string) {
  const de = diasAte(hoje, HISTORICO_DIAS)[0];
  const db = sql();
  const [vendas, receita, ativadas] = await Promise.all([
    db<ContagemDia[]>`
      with j as (
        select (${de}::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
               (${hoje}::date + 1)::timestamp at time zone 'America/Sao_Paulo' as fim
      )
      select to_char(date_trunc('day', p.paid_at at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as dia, count(*)::int as n
      from public.payments p, j
      where p.status in ('confirmed', 'received') and p.is_first_payment and p.paid_at >= j.ini and p.paid_at < j.fim
      group by 1`,
    db<ContagemDia[]>`
      with j as (
        select (${de}::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
               (${hoje}::date + 1)::timestamp at time zone 'America/Sao_Paulo' as fim
      )
      select to_char(date_trunc('day', p.paid_at at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as dia, coalesce(sum(p.amount_cents), 0)::int as n
      from public.payments p, j
      where p.status in ('confirmed', 'received') and p.paid_at >= j.ini and p.paid_at < j.fim
      group by 1`,
    db<ContagemDia[]>`
      with j as (
        select (${de}::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
               (${hoje}::date + 1)::timestamp at time zone 'America/Sao_Paulo' as fim
      )
      select to_char(date_trunc('day', o.activated_at at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as dia, count(*)::int as n
      from public.orders o, j
      where o.activated_at >= j.ini and o.activated_at < j.fim
      group by 1`,
  ]);
  return serieDiaria(hoje, { vendas, receita, ativadas });
}

/**
 * Todos os pedidos esperando ativação (pronto ou em ativação, sem o corte de 5 dias da tela
 * inicial). Só status e desde quando: nada de nome, telefone ou id sai daqui.
 */
async function filaDeAtivacao() {
  const rows = await sql()<{ total: number; mais_antigo: Date | null; primeiros: { desde_ms: number; status: SituacaoFila }[] | null }[]>`
    with f as (
      select coalesce(ready_at, created_at) as desde, status::text as status
      from public.orders where status in ('pronto_para_ativacao', 'em_ativacao')
    )
    select (select count(*)::int from f) as total,
           (select min(desde) from f) as mais_antigo,
           (select json_agg(json_build_object('desde_ms', floor(extract(epoch from x.desde) * 1000), 'status', x.status) order by x.desde)
              from (select desde, status from f order by desde limit 5) x) as primeiros`;
  const r = rows[0];
  return {
    total: r?.total ?? 0,
    maisAntigo: r?.mais_antigo ? new Date(r.mais_antigo) : null,
    primeiros: (r?.primeiros ?? []).map((p) => ({ desde: new Date(Number(p.desde_ms)), status: p.status })),
  };
}
