import "server-only";
import { sql } from "./db";
import { MIN_OVERDUE_KEY } from "./inadimplencia";

/**
 * Números da Visão geral (D57). Tudo no horário de Brasília. `de`/`ate` são datas (YYYY-MM-DD,
 * inclusive); o período anterior tem o mesmo tamanho, logo antes.
 */
export async function overviewNumbers(de: string, ate: string) {
  const [k, ultimas] = await Promise.all([
    overviewKpis(de, ate),
    // Últimos pagamentos: venda nova (1ª mensalidade) ou renovação (2ª, 3ª… mensalidade) — D77
    sql()<{ id: string; code: string; nome: string; plano: string; valor: number; paid_at: Date; status: string; sim: string; watch: boolean; primeira: boolean; numero: number }[]>`
      select o.id, o.code, c.full_name as nome, o.plan_snapshot->>'name' as plano, p.amount_cents as valor, p.paid_at,
             o.status::text as status, o.sim_type::text as sim, o.watch_tv_cents is not null as watch,
             p.is_first_payment as primeira,
             (select count(*)::int from public.payments p2
               where p2.order_id = p.order_id and p2.status in ('confirmed', 'received') and p2.due_date <= p.due_date) as numero
      from public.payments p join public.orders o on o.id = p.order_id join public.customers c on c.id = o.customer_id
      where p.status in ('confirmed', 'received') and p.paid_at is not null
      order by p.paid_at desc limit 6`,
  ]);
  return { ...k, ultimas };
}

/**
 * Só os números da Visão geral (sem a lista de últimas vendas, que tem nomes). Usada também pelo
 * widget de métricas (/api/metricas), para os números baterem com o painel.
 */
export async function overviewKpis(de: string, ate: string) {
  const [k] = await sql()<{
    receita: number; receita_ant: number; vendas: number; vendas_ant: number; pagamentos: number; renovacoes: number; receita_renov: number;
    ativadas: number; ativadas_ant: number; mrr: number; mrr_linhas: number; linhas_ativas: number; linhas_disp: number; linhas_bloq: number;
    nao_lidas: number;
    prontos: number; pendencias: number; identidades: number; recebido_total: number; bloquear: number; desbloquear: number;
    em_aberto_cents: number; inadimplentes: number; bloqueios: number;
  }[]>`
    with j as (
      select (${de}::date)::timestamp at time zone 'America/Sao_Paulo' as ini,
             (${ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo' as fim
    ), a as (
      -- período anterior do mesmo tamanho, até o mesmo ponto (hoje às 15h compara com ontem até as 15h)
      select ini - (fim - ini) as ini, ini - (fim - ini) + (least(now(), fim) - ini) as fim from j

    )
    select
      (select coalesce(sum(p.amount_cents), 0)::int from public.payments p, j
        where p.status in ('confirmed', 'received') and p.paid_at >= j.ini and p.paid_at < j.fim) as receita,
      (select coalesce(sum(p.amount_cents), 0)::int from public.payments p, a
        where p.status in ('confirmed', 'received') and p.paid_at >= a.ini and p.paid_at < a.fim) as receita_ant,
      (select count(*)::int from public.payments p, j
        where p.status in ('confirmed', 'received') and p.is_first_payment and p.paid_at >= j.ini and p.paid_at < j.fim) as vendas,
      (select count(*)::int from public.payments p, a
        where p.status in ('confirmed', 'received') and p.is_first_payment and p.paid_at >= a.ini and p.paid_at < a.fim) as vendas_ant,
      (select count(*)::int from public.payments p, j
        where p.status in ('confirmed', 'received') and p.paid_at >= j.ini and p.paid_at < j.fim) as pagamentos,
      -- renovações = mensalidades depois da 1ª (D77)
      (select count(*)::int from public.payments p, j
        where p.status in ('confirmed', 'received') and not p.is_first_payment and p.paid_at >= j.ini and p.paid_at < j.fim) as renovacoes,
      (select coalesce(sum(p.amount_cents), 0)::int from public.payments p, j
        where p.status in ('confirmed', 'received') and not p.is_first_payment and p.paid_at >= j.ini and p.paid_at < j.fim) as receita_renov,
      (select count(*)::int from public.orders o, j where o.activated_at >= j.ini and o.activated_at < j.fim) as ativadas,
      (select count(*)::int from public.orders o, a where o.activated_at >= a.ini and o.activated_at < a.fim) as ativadas_ant,
      -- receita mensal recorrente: só as linhas vendidas pelo painel (pedido ativado, linha ativa);
      -- mensalidade do pedido + Watch TV quando ativa. As linhas antigas da planilha ficam de fora.
      (select coalesce(sum(o.monthly_price_cents + case when o.watch_tv_status = 'ativo' then coalesce(o.watch_tv_cents, 0) else 0 end), 0)::int
         from public.orders o join public.lines l on l.order_id = o.id
         where o.status = 'ativado' and l.status = 'ativa') as mrr,
      (select count(*)::int from public.orders o join public.lines l on l.order_id = o.id
         where o.status = 'ativado' and l.status = 'ativa') as mrr_linhas,
      (select count(*)::int from public.lines where status = 'ativa') as linhas_ativas,
      (select count(*)::int from public.lines where status = 'disponivel') as linhas_disp,
      (select count(*)::int from public.lines where status = 'suspensa') as linhas_bloq,
      -- WhatsApp
      (select count(*)::int from public.wa_conversations where status = 'nova' or (status = 'aberta' and unread_count > 0)) as nao_lidas,
      -- inadimplência (só cobranças de linha)
      (select coalesce(sum(value_cents), 0)::int from public.overdue_payments
        where status = 'em_aberto' and value_cents >= coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = ${MIN_OVERDUE_KEY}), 10000)) as em_aberto_cents,
      (select count(distinct provider_customer_id)::int from public.overdue_payments
        where status = 'em_aberto' and value_cents >= coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = ${MIN_OVERDUE_KEY}), 10000)) as inadimplentes,
      (select count(*)::int from public.line_blocks b where b.unblocked_at is null
        and not exists (select 1 from public.overdue_dismissals x where x.provider_customer_id = b.provider_customer_id)) as bloqueios,
      -- "Para fazer agora" e total recebido (antes eram consultas separadas: cada uma é uma ida e volta ao banco)
      (select count(*)::int from public.orders where status = 'pronto_para_ativacao' and coalesce(ready_at, created_at) >= now() - interval '5 days') as prontos,
      (select count(*)::int from public.orders where status = 'pendencia') as pendencias,
      (select count(*)::int from public.orders where identity_status = 'in_review') as identidades,
      (select coalesce(sum(amount_cents), 0)::int from public.payments where status in ('confirmed', 'received')) as recebido_total,
      (select count(distinct p.provider_customer_id)::int from public.overdue_payments p
        where p.status = 'em_aberto' and p.value_cents >= coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = ${MIN_OVERDUE_KEY}), 10000)
          and not exists (select 1 from public.line_blocks b where b.provider_customer_id = p.provider_customer_id and b.unblocked_at is null)) as bloquear,
      (select count(*)::int from public.line_blocks b
        where b.unblocked_at is null
          and not exists (select 1 from public.overdue_dismissals x where x.provider_customer_id = b.provider_customer_id)
          and not exists (select 1 from public.overdue_payments p where p.provider_customer_id = b.provider_customer_id and p.status = 'em_aberto'
            and p.value_cents >= coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = ${MIN_OVERDUE_KEY}), 10000))) as desbloquear`;
  return k;
}

export type OverviewNumbers = Awaited<ReturnType<typeof overviewNumbers>>;

/** Variação em % (null quando não há base para comparar). */
export const variacao = (atual: number, anterior: number): number | null =>
  anterior > 0 ? Math.round(((atual - anterior) / anterior) * 100) : atual > 0 ? null : 0;
