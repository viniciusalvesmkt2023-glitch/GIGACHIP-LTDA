import type { Metadata } from "next";
import Link from "@/app/painel/link";
import { Suspense } from "react";
import { Ban, CircleDollarSign, Download, ExternalLink, FileSpreadsheet, ListTodo, PhoneCall, Plus, Search, Smartphone, TriangleAlert } from "lucide-react";
import { formatMsisdn } from "@/lib/domain/lines";
import { AutoRefresh } from "@/components/auto-refresh";
import { formatBRL } from "@/lib/domain/money";
import { sheetWriteState } from "@/lib/domain/planilha";
import { lineCounts, lineTotals, listLines } from "@/lib/server/lines";
import { getSheetConfig, lastSheetRead, sheetEnabled, sheetQueueCounts } from "@/lib/server/planilha";
import { requireStaff } from "@/lib/server/staff-auth";
import { addNumbersAction, importSheetAction, retrySheetAction } from "../actions";
import { ActionButton, AddNumbersForm, HiddenFieldsButton } from "../forms";
import { sheetBadge } from "../sheet-status";
import { PanelShell, PanelLoading } from "../shell";
import { LineBadge, LINE_STATUS } from "../status-badge";
import { LineMenu } from "./line-menu";
import "../pedidos/pedidos.css";
import "./linhas.css";

export const metadata: Metadata = { title: "Linhas" };

const STATUS = LINE_STATUS;
/** Filtros rápidos, na ordem do dia a dia. */
const CHIPS = ["ativa", "disponivel", "suspensao_pendente", "reativacao_pendente", "cancelamento_pendente", "suspensa", "cancelada"];
const TAREFA = new Set(["suspensao_pendente", "reativacao_pendente", "cancelamento_pendente"]);

const brDate = (d: Date | string | null) => {
  if (!d) return "—";
  // Data de calendário em São Paulo (ativação às 22h do dia 20 continua sendo dia 20)
  const iso = typeof d === "string" ? d : new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  const [y, m, day] = iso.slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
};

async function Content({ searchParams }: { searchParams: PageProps<"/painel/linhas">["searchParams"] }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && STATUS[sp.status] ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const [rows, counts, sheetOn, totals] = await Promise.all([listLines({ status, q }), lineCounts(), sheetEnabled(), lineTotals()]);
  const [lastRead, queue, sheetCfg] = sheetOn ? await Promise.all([lastSheetRead(), sheetQueueCounts(), getSheetConfig()]) : [null, null, null];
  const sheetUrl = sheetCfg ? `https://docs.google.com/spreadsheets/d/${sheetCfg.spreadsheetId}/edit` : null;
  const rowUrl = (gid: number | null, row: number) => `${sheetUrl}#gid=${gid ?? 0}&range=A${row}`;
  const now = new Date();
  const stateOf = (r: (typeof rows)[number]) =>
    sheetWriteState({ pending: r.sheetPending, error: r.sheetError, syncedAt: r.sheetSyncedAt, updatedAt: r.updatedAt }, now);
  // Com erro ou presas na fila (pendentes há mais de 2 min sem erro registrado)
  const sheetErrors = rows.filter((r) => ["erro", "na_fila"].includes(stateOf(r)));
  const writing = rows.some((r) => stateOf(r) === "escrevendo");
  const canAct = ["owner", "admin", "ativador"].includes(staff.role);
  const canEdit = ["owner", "admin"].includes(staff.role);
  const canExport = ["owner", "admin", "financeiro"].includes(staff.role);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const tarefas = (counts.suspensao_pendente ?? 0) + (counts.reativacao_pendente ?? 0) + (counts.cancelamento_pendente ?? 0);
  const href = (s?: string) => {
    const u = new URLSearchParams();
    if (s) u.set("status", s);
    if (q) u.set("q", q);
    const t = u.toString();
    return `/painel/linhas${t ? `?${t}` : ""}`;
  };
  const lida = lastRead
    ? lastRead.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  const erroItem = (r: (typeof rows)[number]) => (
    <li key={r.id}>
      <p>
        <b>{formatMsisdn(r.msisdn)}</b> · {r.customer ?? "—"}
        <span className={r.sheetError ? "text-danger" : "text-amber-700"}>
          {r.sheetError ?? "Na fila — a rotina tenta de novo em até 10 minutos."}
        </span>
      </p>
      {canAct && <HiddenFieldsButton action={retrySheetAction} fields={{ lineId: r.id }} label="Tentar de novo" />}
    </li>
  );

  return (
    <PanelShell staff={staff}>
      <div className="ln2">
      <div className="ln2-top">
        <div className="pn-head">
          <h1>Linhas</h1>
          <p>Todos os números da Gigachip, na mesma ordem da planilha do gestor.</p>
        </div>
        {canExport && (
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- download de arquivo (route handler), não é página
          <a href="/painel/linhas/exportar" className="ln-btn">
            <Download size={16} /> Baixar Excel
          </a>
        )}
      </div>

      <div className="ln2-kpis">
        <Link href={href("ativa")} className="ln2-kpi is-green">
          <span><PhoneCall size={18} /></span>
          <p><small>Ativas</small><strong>{counts.ativa ?? 0}</strong></p>
        </Link>
        <Link href={href("disponivel")} className="ln2-kpi is-blue">
          <span><Smartphone size={18} /></span>
          <p><small>Disponíveis para vender</small><strong>{counts.disponivel ?? 0}</strong></p>
        </Link>
        <Link href={href("suspensa")} className="ln2-kpi is-amber">
          <span><Ban size={18} /></span>
          <p><small>Bloqueadas</small><strong>{counts.suspensa ?? 0}</strong></p>
        </Link>
        <div className={`ln2-kpi ${tarefas ? "is-red" : "is-gray"}`}>
          <span><ListTodo size={18} /></span>
          <p><small>Para fazer na Vivo</small><strong>{tarefas}</strong></p>
        </div>
        {canExport && (
          <div className="ln2-kpi is-money">
            <span><CircleDollarSign size={18} /></span>
            <p>
              <small>Venda mensal das linhas</small>
              <strong>{formatBRL(totals.venda)}</strong>
              <em>gestor {formatBRL(totals.custo)} · sobra {formatBRL(totals.venda - totals.custo)}</em>
            </p>
          </div>
        )}
      </div>

      {/* Atualiza sozinha só enquanto algo acabou de ir para a planilha (não para sempre) */}
      {writing && <AutoRefresh seconds={3} />}
      {sheetOn && (
        <div className="ln-sheet">
          <span className="ln-sheet-icon">
            <FileSpreadsheet size={20} />
          </span>
          <p>
            <strong>Planilha do gestor conectada</strong>
            <small>
              {lida ? `Lida em ${lida}` : "Ainda não foi lida"}
              {queue && queue.pending > 0 && <> · {queue.pending} para escrever</>}
              {queue && queue.errors > 0 && <b> · {queue.errors} com aviso</b>}
            </small>
          </p>
          <div className="ln-sheet-actions">
            {sheetUrl && (
              <a href={sheetUrl} target="_blank" rel="noopener noreferrer" className="ln-btn">
                Abrir planilha <ExternalLink size={14} />
              </a>
            )}
            {canAct && <ActionButton action={importSheetAction} label="Ler planilha agora" />}
          </div>
        </div>
      )}

      {sheetErrors.length > 0 && (
        <div className="ln-alert" role="alert">
          <p className="ln-alert-title">
            <TriangleAlert size={18} /> {sheetErrors.length === 1 ? "1 linha não foi escrita na planilha" : `${sheetErrors.length} linhas não foram escritas na planilha`}
          </p>
          <ul>{sheetErrors.slice(0, 3).map(erroItem)}</ul>
          {sheetErrors.length > 3 && (
            <details>
              <summary>Ver mais {sheetErrors.length - 3}</summary>
              <ul>{sheetErrors.slice(3).map(erroItem)}</ul>
            </details>
          )}
        </div>
      )}

      <form className="pl2-search">
        <Search size={18} aria-hidden="true" />
        <input name="q" defaultValue={q} placeholder="Buscar por número, cliente, ICCID ou pedido" aria-label="Buscar linhas" />
        {status && <input type="hidden" name="status" value={status} />}
        <button>Buscar</button>
      </form>

      <div className="pd-chips" role="group" aria-label="Filtrar por situação">
        <Link href={href()} className={`sc-chip ${!status ? "is-on" : ""}`}>
          Todas <em>{total}</em>
        </Link>
        {CHIPS.filter((s) => !TAREFA.has(s) || counts[s] || status === s).map((s) => (
          <Link key={s} href={href(s)} className={`sc-chip ${status === s ? "is-on" : ""} ${TAREFA.has(s) && counts[s] ? "is-hot" : ""}`}>
            {STATUS[s]!.label} <em>{counts[s] ?? 0}</em>
          </Link>
        ))}
      </div>

      <div className="ln2-list">
        {rows.map((r) => {
          const badge = sheetOn ? sheetBadge(stateOf(r)) : null;
          const livre = r.status === "disponivel";
          return (
            <div key={r.id} className={`ln2-row ${TAREFA.has(r.status) ? "is-hot" : ""} ${livre ? "is-free" : ""} is-${r.status}`}>
              <span className="ln2-ic"><Smartphone size={18} /></span>
              <span className="ln2-num">
                <strong>{formatMsisdn(r.msisdn)}</strong>
                <small>
                  {r.sheetRow && sheetUrl ? (
                    <a href={rowUrl(r.sheetGid, r.sheetRow)} target="_blank" rel="noopener noreferrer" title={r.sheetTab ? `Aba “${r.sheetTab}”, linha ${r.sheetRow}` : undefined}>
                      planilha L{r.sheetRow}
                    </a>
                  ) : (
                    "fora da planilha"
                  )}
                  {r.vivoLogin && <> · login {r.vivoLogin}</>}
                </small>
              </span>
              <span className="ln2-who">
                {livre ? (
                  <b className="ln2-free">Livre para vender</b>
                ) : r.orderId ? (
                  <Link href={`/painel/pedidos/${r.orderId}`} className="ln2-client">
                    {r.customer}
                  </Link>
                ) : (
                  <b>{r.customer ?? "—"}</b>
                )}
                <small>
                  {livre
                    ? r.planoPj ?? "—"
                    : [r.orderCode ? `Pedido ${r.orderCode}` : "Cliente da planilha", r.iccid ? `ICCID ${r.iccid}` : "sem ICCID"].join(" · ")}
                </small>
              </span>
              <span className="ln2-plan">
                {!livre && (
                  <>
                    <b>{r.smartDados || r.planoPj || "—"}</b>
                    {r.smartDados && r.planoPj && <small title={r.planoPj}>{r.planoPj}</small>}
                  </>
                )}
              </span>
              <span className="ln2-dates">
                {!livre && (
                  <>
                    <small>Ativação</small>
                    <b>{brDate(r.activatedAt)}</b>
                    <small>Vence {brDate(r.dueDate).slice(0, 5)}</small>
                  </>
                )}
              </span>
              <span className="ln2-money">
                {!livre && (
                  <>
                    <b>{r.salePriceCents !== null ? `${formatBRL(r.salePriceCents)}/mês` : "—"}</b>
                    <small>
                      {r.costCents !== null ? `gestor ${formatBRL(r.costCents)}` : ""}
                      {r.paymentMethod && <>{r.costCents !== null ? " · " : ""}{r.paymentMethod}</>}
                    </small>
                  </>
                )}
              </span>
              <span className="ln2-end">
                <LineBadge status={r.status} />
                {badge && <small className={badge.className}>{badge.label}</small>}
              </span>
              <span className="ln2-act">
                {((canAct && !livre) || r.orderId || (r.sheetRow && sheetUrl)) && (
                  <LineMenu
                    lineId={r.id}
                    numero={formatMsisdn(r.msisdn)}
                    cliente={r.customer}
                    orderId={r.orderId}
                    orderCode={r.orderCode}
                    orderOpen={r.orderOpen}
                    sheetUrl={r.sheetRow && sheetUrl ? rowUrl(r.sheetGid, r.sheetRow) : null}
                    sheetOn={sheetOn}
                    canEdit={canAct && !livre}
                    canRelease={canEdit && !livre}
                  />
                )}
              </span>
            </div>
          );
        })}
        {rows.length === 0 && <p className="pl2-empty">Nenhuma linha encontrada.</p>}
        {rows.length === 500 && <p className="ln2-more">Mostrando as primeiras 500. Use a busca ou os filtros para achar o resto.</p>}
      </div>

      {canEdit && (
        <details className="pn-card ln-add">
          <summary>
            <Plus size={18} /> {sheetOn ? "Adicionar números à mão (normalmente vêm da planilha)" : "Adicionar números disponíveis ao estoque"}
          </summary>
          <div className="mt-4">
            <AddNumbersForm action={addNumbersAction} />
          </div>
        </details>
      )}
      </div>
    </PanelShell>
  );
}

export default function LinhasPage({ searchParams }: PageProps<"/painel/linhas">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
