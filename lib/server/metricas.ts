import "server-only";
import { diaAnterior, diaSp, montaMetricas, type RespostaMetricas, type SituacaoFila } from "@/lib/domain/metricas";
import { vendasPorPeriodo } from "./admin";
import { sql } from "./db";
import { overviewKpis } from "./visao-geral";

/**
 * Métricas do dia para o widget do dono (GET /api/metricas). Só leitura e só números: reaproveita
 * as consultas da Visão geral (vendas, receita, ativadas, inadimplência, conversas) e do gráfico
 * por hora, para o widget mostrar exatamente o que o painel mostra.
 */
export async function metricasDoDia(agora: Date = new Date()): Promise<RespostaMetricas> {
  const hoje = diaSp(agora);
  const ontem = diaAnterior(hoje);
  const [numeros, serie, fila] = await Promise.all([
    overviewKpis(hoje, hoje),
    // ontem + hoje numa consulta só: 48 baldes de 1 hora (horário de São Paulo)
    vendasPorPeriodo(ontem, hoje, "hora"),
    filaDeAtivacao(),
  ]);
  return montaMetricas({ agora, numeros, serie, fila });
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
