"use client";

import { useActionState } from "react";
import { Ban, CircleCheck, Download, ExternalLink, FileSearch, Files, History, LoaderCircle, UserX, WalletMinimal, type LucideIcon } from "lucide-react";
import type { AuditItem, AuditKind } from "@/lib/domain/auditoria";
import { csvCell, formatMsisdn } from "@/lib/domain/lines";
import { formatBRL } from "@/lib/domain/money";
import type { AuditReport } from "@/lib/server/auditoria";
import { runAuditAction, type AuditState } from "./actions";

const KINDS: Record<AuditKind, { title: string; hint: string; tone: "red" | "amber"; icon: LucideIcon }> = {
  em_atraso: { title: "Em atraso e usando", hint: "Tem cobrança vencida no Asaas e a linha continua ativa. Bloqueie pela tela Inadimplência.", tone: "red", icon: Ban },
  sem_pagamento: { title: "Usando sem pagamento recente", hint: "Não está vencido, mas não paga há mais de 45 dias ou o pagamento foi estornado. Veja se a assinatura foi apagada.", tone: "red", icon: WalletMinimal },
  sem_cadastro: { title: "Usando e não achei no Asaas", hint: "Pode ser que ninguém cobre, que pague por fora ou que o nome esteja diferente. Confira um por um.", tone: "amber", icon: UserX },
  cobranca_antiga: { title: "Pagou a última, mas tem cobrança antiga aberta", hint: "Pode ser cobrança velha que ficou sem apagar no Asaas, ou um mês que não foi pago.", tone: "amber", icon: History },
  cobra_a_menos: { title: "Mais linhas do que cobranças", hint: "O mesmo cliente usa mais linhas do que as cobradas por mês.", tone: "amber", icon: Files },
};
const ORDER: AuditKind[] = ["em_atraso", "sem_pagamento", "sem_cadastro", "cobranca_antiga", "cobra_a_menos"];
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const dias = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

function baixar(r: AuditReport) {
  const reais = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
  const rows: (string | number | null)[][] = [
    ["Situação", "Cliente", "Número", "Linha na planilha", "Mensalidade", "Em atraso", "Dias de atraso", "Detalhe", "Conferir nome no Asaas", "Em vermelho na planilha", "Baixa no painel"],
    ...r.items.map((i) => [
      KINDS[i.kind].title, i.name, formatMsisdn(i.msisdn), i.sheetRow, reais(i.priceCents), i.overdueCents ? reais(i.overdueCents) : "", i.daysLate || "",
      i.detail, i.check, i.red ? "Sim" : "", i.dismissed,
    ]),
  ];
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((l) => l.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `auditoria-gigachip-${r.at.slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function Secao({ id, tone, icon: Icon, title, hint, count, children }: {
  id: string; tone: "red" | "amber"; icon: LucideIcon; title: string; hint: string; count: number; children: React.ReactNode;
}) {
  return (
    <section id={id} className={`in-sec is-${tone}`}>
      <header>
        <span className="in-sec-icon"><Icon size={18} /></span>
        <div>
          <h2>{title} <em>{count}</em></h2>
          <p>{hint}</p>
        </div>
      </header>
      <div className="in-list">{children}</div>
    </section>
  );
}

function Fatura({ url }: { url: string | null }) {
  return url && (
    <a className="au-link" href={url} target="_blank" rel="noopener noreferrer">
      cobrança no Asaas <ExternalLink size={11} />
    </a>
  );
}

function Linha({ i }: { i: AuditItem }) {
  return (
    <div className="in-row">
      <span className="in-avatar">{i.sheetRow ? `L${i.sheetRow}` : "–"}</span>
      <div className="in-main">
        <strong>{i.name ?? "(sem nome)"}</strong>
        <p className="in-nums"><span><b>{formatMsisdn(i.msisdn)}</b></span></p>
        <p className="in-note">{i.detail} <Fatura url={i.url} /></p>
        {i.check && <p className="au-check">Achei pelo nome: no Asaas está “{i.check}”. Confira se é a mesma pessoa.</p>}
        {i.dismissed && <p className="au-check">Recebeu baixa na Inadimplência ({i.dismissed}), mas a linha continua ativa.</p>}
      </div>
      <div className="in-total">
        {i.overdueCents > 0 ? <strong>{formatBRL(i.overdueCents)}</strong> : i.priceCents !== null && <strong>{formatBRL(i.priceCents)}/mês</strong>}
        {i.daysLate > 0 && <span className="pd-badge is-red">{dias(i.daysLate)} de atraso</span>}
        {i.red && <span className="pd-badge is-gray">Em vermelho na planilha</span>}
      </div>
    </div>
  );
}

function Resultado({ r }: { r: AuditReport }) {
  // Nome em vermelho costuma ser linha que o gestor já bloqueou: vai separado, para não misturar
  const vivos = r.items.filter((i) => !i.red);
  const vermelhos = r.items.filter((i) => i.red);
  // Cliente com mais de uma linha: a dívida conta uma vez só
  const devido = [...new Map(vivos.filter((i) => i.kind === "em_atraso").map((i) => [i.customerKey, i.overdueCents])).values()].reduce((a, b) => a + b, 0);
  return (
    <>
      {r.warnings.map((w) => <p key={w} className="au-aviso">{w}</p>)}
      <div className="in-kpis">
        <div className="in-kpi"><span>Linhas em uso</span><strong>{r.inUse}</strong><small>conferidas agora</small></div>
        <div className="in-kpi is-green"><span><CircleCheck size={16} /> Tudo certo</span><strong>{r.ok}</strong><small>com pagamento em dia</small></div>
        <div className={`in-kpi is-red ${vivos.length ? "is-on" : ""}`}><span><Ban size={16} /> Para conferir</span><strong>{vivos.length}</strong><small>linhas usando com algum problema</small></div>
        <div className="in-kpi"><span>Vencido</span><strong>{formatBRL(devido)}</strong><small>de quem continua usando</small></div>
      </div>
      {ORDER.map((k) => {
        const list = vivos.filter((i) => i.kind === k);
        return (
          <Secao key={k} id={k} {...KINDS[k]} count={list.length}>
            {list.length ? list.map((i) => <Linha key={i.lineId} i={i} />) : <p className="pd-empty">Nenhuma linha aqui.</p>}
          </Secao>
        );
      })}
      {vermelhos.length > 0 && (
        <Secao id="vermelho" tone="amber" icon={Ban} title="Em vermelho na planilha, mas ativas no painel" count={vermelhos.length}
          hint="Provavelmente já estão bloqueadas. Confirme na Vivo e registre o bloqueio na Inadimplência.">
          {vermelhos.map((i) => <Linha key={i.lineId} i={i} />)}
        </Secao>
      )}
      <p className="in-foot">
        Feita em {quando(r.at)}{r.sheetReadAt ? ` · planilha lida em ${quando(r.sheetReadAt)}` : ""} · só cobranças de {formatBRL(r.minCents)} ou mais (Configurações).
        {r.sheetProblems > 0 && ` ${r.sheetProblems} linha(s) da planilha estão com preenchimento errado e podem ter ficado de fora: veja em Integrações → Testar planilha.`}
      </p>
    </>
  );
}

export function Relatorio() {
  const [s, run, pending] = useActionState<AuditState>(runAuditAction, {});
  return (
    <>
      <div className="au-bar">
        <form action={run}>
          <button className="au-run" disabled={pending}>
            {pending ? <LoaderCircle size={17} className="animate-spin" /> : <FileSearch size={17} />}
            {pending ? "Conferindo planilha e Asaas... pode levar até 1 minuto" : s.report ? "Fazer de novo" : "Fazer auditoria agora"}
          </button>
        </form>
        {s.report && !pending && (
          <button type="button" className="au-csv" onClick={() => baixar(s.report!)}><Download size={16} /> Baixar relatório (Excel)</button>
        )}
      </div>
      {s.error && <p className="au-aviso">{s.error}</p>}
      {s.report && <Resultado r={s.report} />}
    </>
  );
}
