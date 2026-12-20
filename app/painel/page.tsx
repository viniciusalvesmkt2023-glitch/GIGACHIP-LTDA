import type { Metadata } from "next";
import Link from "@/app/painel/link";
import { Suspense } from "react";
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, Ban, CircleDollarSign, IdCard, MessageCircle, Repeat, ShoppingBag,
  Smartphone, Sparkles, TriangleAlert, Unlock, Wallet, Zap, type LucideIcon,
} from "lucide-react";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { salesSeries } from "@/lib/server/admin";
import { diasEntre, parsePeriodo } from "@/lib/domain/periodo";
import { PeriodoPersonalizado } from "./sales-chart";
import { RevenueChart } from "./revenue-chart";
import { PeriodTabs } from "./period-tabs";
import { overviewNumbers, variacao, type OverviewNumbers } from "@/lib/server/visao-geral";
import { requireStaff } from "@/lib/server/staff-auth";
import { PanelShell, PanelLoading } from "./shell";
import { StatusBadge } from "./status-badge";
import "./visao-geral.css";

export const metadata: Metadata = { title: "Visão geral" };

const PRESETS = [
  { chave: "hoje", label: "Hoje" },
  { chave: "7", label: "7 dias" },
  { chave: "30", label: "30 dias" },
] as const;

const TZ = "America/Sao_Paulo";
const somaDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const saudacao = () => {
  const h = Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: TZ }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};
const hojeLongo = () =>
  new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(new Date());
const haQuanto = (d: Date) => {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
};

/** Linha fina com os valores do período (mesma série do gráfico). */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const w = 120;
  const h = 34;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - (v / max) * (h - 6)).toFixed(1)}`);
  return (
    <svg className="vg-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={`0,${h} ${pts.join(" ")} ${w},${h}`} className="vg-spark-fill" />
      <polyline points={pts.join(" ")} className="vg-spark-line" />
    </svg>
  );
}

function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="vg-delta is-new">novo</span>;
  if (v === 0) return <span className="vg-delta">= período anterior</span>;
  const up = v > 0;
  return (
    <span className={`vg-delta ${up ? "is-up" : "is-down"}`}>
      {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
      {Math.abs(v)}% vs período anterior
    </span>
  );
}

type Kpi = { label: string; value: string; icon: LucideIcon; tone: string; delta?: number | null; sub?: string; det?: string; spark?: number[]; href?: string; hero?: boolean };

function KpiCard({ k }: { k: Kpi }) {
  const Icon = k.icon;
  const body = (
    <>
      <div className="vg-kpi-top">
        <span className={`vg-ic ${k.tone}`}>
          <Icon size={18} />
        </span>
        <span className="vg-kpi-label">{k.label}</span>
      </div>
      <strong className="vg-kpi-value">{k.value}</strong>
      {k.det && <span className="vg-kpi-det">{k.det}</span>}
      {k.delta !== undefined ? <Delta v={k.delta} /> : <span className="vg-delta">{k.sub}</span>}
      {k.spark && <Sparkline values={k.spark} />}
    </>
  );
  return k.href ? (
    <Link href={k.href} className={`vg-card vg-kpi ${k.hero ? "is-hero" : ""}`}>
      {body}
    </Link>
  ) : (
    <div className={`vg-card vg-kpi ${k.hero ? "is-hero" : ""}`}>{body}</div>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/painel">["searchParams"] }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  // Ao abrir, mostra o dia de hoje (D57)
  const periodo = parsePeriodo({ periodo: str(sp.periodo) ?? "hoje", de: str(sp.de), ate: str(sp.ate) }, hoje);
  // Período anterior do mesmo tamanho (hoje → ontem), para o gráfico comparar
  const dias = diasEntre(periodo.de, periodo.ate);
  const antDe = somaDias(periodo.de, -dias);
  const antAte = somaDias(periodo.ate, -dias);
  // Cada parte se vira sozinha: se uma consulta falhar ou demorar, o resto da tela aparece
  const seguro = <T,>(nome: string, p: Promise<T>, vazio: T): Promise<T> =>
    p.catch((e: unknown) => {
      console.error(`[visao-geral] ${nome}: ${e instanceof Error ? e.message : String(e)}`);
      return vazio;
    });
  const [serie, serieAnt, nums] = await Promise.all([
    seguro("grafico", salesSeries(staff, periodo.de, periodo.ate, periodo.agrupar), [] as Awaited<ReturnType<typeof salesSeries>>),
    seguro("grafico-anterior", salesSeries(staff, antDe, antAte, periodo.agrupar), [] as Awaited<ReturnType<typeof salesSeries>>),
    seguro("numeros", overviewNumbers(periodo.de, periodo.ate), null as OverviewNumbers | null),
  ]);
  const N = nums;

  // O que precisa de alguém da equipe agora
  const todo = [
    { label: "Prontos para ativar", hint: "Ativar na Vivo e registrar", value: N?.prontos ?? 0, href: "/painel/pedidos?status=pronto_para_ativacao&ver=abertos", icon: Zap, tone: "vg-g-brand" },
    { label: "Bloquear — sem pagamento", hint: "Bloquear na Vivo", value: N?.bloquear ?? 0, href: "/painel/inadimplencia", icon: Ban, tone: "vg-g-red" },
    { label: "Desbloquear — pagou", hint: "Desbloquear na Vivo", value: N?.desbloquear ?? 0, href: "/painel/inadimplencia", icon: Unlock, tone: "vg-g-green" },
    { label: "Identidades para analisar", hint: "Conferir documento", value: N?.identidades ?? 0, href: "/painel/pedidos?identidade=1", icon: IdCard, tone: "vg-g-purple" },
    { label: "Pendências", hint: "Pedidos com problema", value: N?.pendencias ?? 0, href: "/painel/pedidos?status=pendencia", icon: TriangleAlert, tone: "vg-g-amber" },
    { label: "Conversas não lidas", hint: "Responder no WhatsApp", value: N?.nao_lidas ?? 0, href: "/painel/conversas?t=novas", icon: MessageCircle, tone: "vg-g-wa" },
  ];
  const tarefas = todo.filter((t) => t.value > 0);

  const kpis: Kpi[] = [
    {
      label: "Faturamento", hero: true, value: formatBRL(N?.receita ?? 0), icon: CircleDollarSign, tone: "vg-g-glass",
      delta: N ? variacao(N.receita, N.receita_ant) : 0, spark: serie.map((p) => p.receitaCents),
      det: N && N.renovacoes > 0 ? `${formatBRL(N.receita - N.receita_renov)} em vendas novas · ${formatBRL(N.receita_renov)} em renovações` : undefined,
    },
    { label: "Vendas novas", value: String(N?.vendas ?? 0), icon: ShoppingBag, tone: "vg-g-green", delta: N ? variacao(N.vendas, N.vendas_ant) : 0, spark: serie.map((p) => p.vendas) },
    { label: "Receita mensal recorrente", value: formatBRL(N?.mrr ?? 0), icon: Repeat, tone: "vg-g-purple", sub: `${N?.mrr_linhas ?? 0} ${N?.mrr_linhas === 1 ? "linha vendida" : "linhas vendidas"} pelo painel` },
    { label: "Linhas ativas", value: String(N?.linhas_ativas ?? 0), icon: Smartphone, tone: "vg-g-teal", sub: `+${N?.ativadas ?? 0} ativadas no período`, href: "/painel/linhas" },
  ];


  return (
    <PanelShell staff={staff}>
      <div className="vg">
        <header className="vg-head">
          <div>
            <p className="vg-date">{hojeLongo()}</p>
            <h1>
              {saudacao()}, {staff.name.split(" ")[0]}! 👋
            </h1>
            <p className="vg-sub">
              {tarefas.length
                ? `${tarefas.reduce((a, t) => a + t.value, 0)} ${tarefas.length === 1 ? "coisa" : "coisas"} esperando por você.`
                : "Tudo em dia por aqui. ✨"}
            </p>
          </div>
          <div className="vg-period" role="group" aria-label="Período">
            <PeriodTabs atual={periodo.chave} presets={PRESETS} />
            <PeriodoPersonalizado de={periodo.de} ate={periodo.ate} hoje={hoje} aberto={periodo.chave === "personalizado"} />
          </div>
        </header>

        <div className="vg-kpis">
          {kpis.map((k) => (
            <KpiCard key={k.label} k={k} />
          ))}
        </div>

        <div className="vg-row vg-row-main">
          <section className="vg-card vg-chart">
            <div className="vg-card-head">
              <div>
                <h2>Receita</h2>
                <p>
                  {periodo.rotulo} · {N?.vendas ?? 0} {N?.vendas === 1 ? "venda nova" : "vendas novas"} · {N?.renovacoes ?? 0}{" "}
                  {N?.renovacoes === 1 ? "renovação" : "renovações"}
                </p>
              </div>
              <span className="vg-big">{formatBRL(N?.receita ?? 0)}</span>
            </div>
            <RevenueChart
              atual={serie}
              anterior={serieAnt}
              porHora={periodo.agrupar === "hora"}
              acumulado={periodo.agrupar === "hora"}
              ateIndice={
                periodo.agrupar === "hora" && periodo.ate === hoje
                  ? Number(new Intl.DateTimeFormat("en-US", { hour: "2-digit", hourCycle: "h23", timeZone: TZ }).format(new Date()))
                  : serie.length - 1
              }
              rotuloAtual={periodo.chave === "hoje" ? "Hoje" : "Este período"}
              rotuloAnterior={periodo.chave === "hoje" ? "Ontem" : "Período anterior"}
            />
          </section>

          <section className="vg-card vg-todo">
            <div className="vg-card-head">
              <div>
                <h2>Para fazer agora</h2>
                <p>{tarefas.length ? "Toque para resolver" : "Nada pendente"}</p>
              </div>
            </div>
            {tarefas.length === 0 ? (
              <div className="vg-empty">
                <Sparkles size={22} />
                <b>Tudo em dia!</b>
                <span>Quando chegar algo para ativar, bloquear ou responder, aparece aqui.</span>
              </div>
            ) : (
              <ul>
                {tarefas.map((t) => {
                  const Icon = t.icon;
                  return (
                    <li key={t.label}>
                      <Link href={t.href}>
                        <span className={`vg-ic ${t.tone}`}>
                          <Icon size={17} />
                        </span>
                        <span className="vg-todo-t">
                          <b>{t.label}</b>
                          <small>{t.hint}</small>
                        </span>
                        <em>{t.value}</em>
                        <ArrowRight size={16} className="vg-go" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="vg-row vg-row-bottom">
          <section className="vg-card">
            <div className="vg-card-head">
              <div>
                <h2>Últimos pagamentos</h2>
                <p>Vendas novas e renovações</p>
              </div>
              <Link href="/painel/pedidos" className="vg-link">
                Ver pedidos <ArrowRight size={13} />
              </Link>
            </div>
            {(N?.ultimas.length ?? 0) === 0 ? (
              <p className="vg-muted">Nenhum pagamento ainda.</p>
            ) : (
              <ul className="vg-feed">
                {N!.ultimas.map((v) => (
                  <li key={v.id}>
                    <Link href={`/painel/pedidos/${v.id}`}>
                      <span className="vg-av">{v.nome.charAt(0).toUpperCase()}</span>
                      <span className="vg-feed-t">
                        <b>{v.nome.split(/\s+/).slice(0, 2).join(" ")}</b>
                        <small>
                          <span className={`vg-tipo ${v.primeira ? "is-nova" : "is-renov"}`}>
                            {v.primeira ? "Venda nova" : `Renovação · ${Math.max(v.numero, 2)}ª mensalidade`}
                          </span>{" "}
                          Pedido {shortOrderNumber(v.code)} · {v.plano.replace(/^Plano\s+/i, "")} · {v.sim === "esim" ? "eSIM" : "Chip"}
                          {v.watch ? " · 📺 Watch" : ""}
                        </small>
                      </span>
                      <span className="vg-feed-when">{haQuanto(v.paid_at)}</span>
                      <span className="vg-feed-r">
                        <b>{formatBRL(v.valor)}</b>
                        <StatusBadge status={v.status} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="vg-card">
            <div className="vg-card-head">
              <div>
                <h2>Resumo</h2>
                <p>Agora</p>
              </div>
            </div>
            <div className="vg-minis">
              <Link href="/painel/inadimplencia" className={`vg-mini ${(N?.em_aberto_cents ?? 0) > 0 ? "is-alert" : ""}`}>
                <span className="vg-ic vg-g-red"><Wallet size={16} /></span>
                <b>{formatBRL(N?.em_aberto_cents ?? 0)}</b>
                <small>em atraso · {N?.inadimplentes ?? 0} {N?.inadimplentes === 1 ? "cliente" : "clientes"}</small>
              </Link>
              <Link href="/painel/inadimplencia" className="vg-mini">
                <span className="vg-ic vg-g-amber"><Ban size={16} /></span>
                <b>{N?.bloqueios ?? 0}</b>
                <small>linhas bloqueadas</small>
              </Link>
              <Link href="/painel/linhas?status=disponivel" className={`vg-mini ${(N?.linhas_disp ?? 0) < 3 ? "is-warn" : ""}`}>
                <span className="vg-ic vg-g-teal"><Smartphone size={16} /></span>
                <b>{N?.linhas_disp ?? 0}</b>
                <small>números disponíveis{(N?.linhas_disp ?? 0) < 3 ? " · repor" : ""}</small>
              </Link>
              <div className="vg-mini">
                <span className="vg-ic vg-g-green"><CircleDollarSign size={16} /></span>
                <b>{formatBRL(N?.recebido_total ?? 0)}</b>
                <small>recebido desde o início</small>
              </div>
            </div>
          </section>
        </div>
      </div>
    </PanelShell>
  );
}

export default function PainelPage({ searchParams }: PageProps<"/painel">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
