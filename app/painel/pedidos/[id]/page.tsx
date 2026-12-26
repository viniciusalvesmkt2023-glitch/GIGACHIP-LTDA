import type { Metadata } from "next";
import Link from "@/app/painel/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { deviceNumbers, getOrderDetail, orderPayments, revealSensitive, STATUS_LABEL } from "@/lib/server/admin";
import { headers } from "next/headers";
import { getContractInfo } from "@/lib/server/contracts";
import { getIdentityReview } from "@/lib/server/identity";
import { activationDefaults, availableNumbers, lineForOrder, sheetLinesForCustomer } from "@/lib/server/lines";
import { formatMsisdn } from "@/lib/domain/lines";
import { AutoRefresh } from "@/components/auto-refresh";
import { identityMode } from "@/lib/server/identity-mode";
import { sheetEnabled } from "@/lib/server/planilha";
import { requireStaff } from "@/lib/server/staff-auth";
import { activateLineAction, linkReferralAction, sendEsimQrAction, cancelWatchTvAction, changeEmailAction, manualSignAction, markWatchTvAction, decideIdentityAction, importSheetAction, retryContractAction, checkPaymentAction, syncContractAction } from "../../actions";
import { ActionButton, ReferralForm, CancelWatchTvForm, ChangeEmailForm, ManualSignForm, IdentityDecisionForm } from "../../forms";
import { SheetStatus } from "../../sheet-status";
import { PanelShell, PanelLoading } from "../../shell";
import { ArrowLeft, Check, Download, CircleDollarSign, CreditCard, FileSignature, Gift, History, IdCard, MessageCircle, QrCode, Smartphone, Tv, User, Zap, type LucideIcon } from "lucide-react";
import { OrderMenu } from "../order-menu";
import { CopyButton } from "../copy";
import { QrUpload } from "../qr-upload";
import { ActivateForm } from "../activate-form";
import { TrocarNumero } from "../trocar-numero";
import { AparelhoPelaEquipe } from "../aparelho-equipe";
import { reopenInfo } from "@/lib/server/pedido-acoes";
import { staffCanClose, type OrderStatus } from "@/lib/domain/order-status";
import "../pedidos.css";
import { StatusBadge } from "../../status-badge";
import { openOrderConversationAction } from "../../conversas/actions";
import { WATCH_TV_STATUS, totalMensalCents } from "@/lib/domain/watch-tv";
import { esimQrState } from "@/lib/server/funis";
import { referralForOrder } from "@/lib/server/indicacao";

export const metadata: Metadata = { title: "Pedido" };

/** Cartão do detalhe do pedido (mesmo visual da Visão geral). */
function Card({
  title, children, className = "", icon: Icon, badge, id,
}: { title?: string; children: React.ReactNode; className?: string; icon?: LucideIcon; badge?: { text: string; tone: string }; id?: string }) {
  return (
    <section className={`od2-card ${className}`} id={id}>
      {title && (
        <div className="od2-card-head">
          {Icon && (
            <span className="od2-card-ic">
              <Icon size={16} />
            </span>
          )}
          <h2 className="od2-card-title">{title}</h2>
          {badge && <span className={`od2-pill is-${badge.tone}`}>{badge.text}</span>}
        </div>
      )}
      {children}
    </section>
  );
}

/** Linha "rótulo → valor" dos cartões. */
function Kv({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}
const TOM: Record<string, string> = {
  confirmed: "ok", received: "ok", approved: "ok", signed: "ok",
  pending: "wait", sent: "wait", queued: "wait", in_review: "wait", pending_documents: "wait", submitted: "wait", not_started: "off", not_created: "off",
  overdue: "bad", refunded: "bad", chargeback: "bad", rejected: "bad", retry_required: "bad", refused: "bad", error: "bad", cancelled: "off", invalid: "bad",
};
const pill = (v: string) => ({ text: SUB[v] ?? v, tone: TOM[v] ?? "off" });
const telefone = (e164: string) => {
  const d = e164.replace(/^\+55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : e164;
};

const TZ = "America/Sao_Paulo";
const hojeIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const curto = (d: Date | null) =>
  d ? d.toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;
const haQuanto = (d: Date) => {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
};

/** O que falta para este pedido andar (frase do cabeçalho). */
function proximoPasso(o: { status: string; payment_status: string; device_status: string; contract_status: string; identity_status: string; sim_type: string }) {
  const pago = ["confirmed", "received"].includes(o.payment_status);
  if (o.status === "ativado") return { tone: "ok", txt: "Linha ativada. Tudo concluído ✓" };
  if (["expirado", "cancelado", "cancelado_reembolso"].includes(o.status)) return { tone: "off", txt: o.status === "expirado" ? "Pedido expirou sem pagamento." : "Pedido cancelado." };
  if (o.status === "pendencia") return { tone: "bad", txt: "Pedido com pendência: veja o motivo e resolva com o cliente." };
  if (o.status === "pronto_para_ativacao" || o.status === "em_ativacao") return { tone: "hot", txt: "Pronto! Ative a linha na Vivo e registre aqui embaixo." };
  if (!pago) return { tone: "wait", txt: "Esperando o cliente pagar a 1ª mensalidade." };
  if (!["submitted", "confirmed"].includes(o.device_status))
    return { tone: "wait", txt: o.sim_type === "esim" ? "Esperando o cliente enviar o print do *#06# (registro do eSIM)." : "Esperando o cliente enviar a foto do chip." };
  if (o.contract_status !== "signed") return { tone: "wait", txt: "Esperando o cliente assinar o contrato (enviado no e-mail)." };
  if (o.identity_status === "in_review") return { tone: "hot", txt: "Confira a identidade do cliente para liberar a ativação." };
  return { tone: "wait", txt: "Esperando o sistema concluir as etapas." };
}

const SUB: Record<string, string> = {
  pending: "Pendente", confirmed: "Confirmado", received: "Recebido", overdue: "Vencido", refunded: "Estornado", chargeback: "Chargeback", cancelled: "Cancelado",
  not_started: "Não iniciado", pending_documents: "Aguardando fotos", in_review: "Em análise", approved: "Aprovado", rejected: "Recusado", retry_required: "Novas fotos pedidas",
  not_created: "Não criado", queued: "Na fila", sent: "Enviado", signed: "Assinado", refused: "Recusado", error: "Erro", submitted: "Enviado", invalid: "Inválido",
};
const CAMPO: Record<string, string> = { watch_tv_status: "Watch TV", status: "Pedido", payment_status: "Pagamento", identity_status: "Identidade", contract_status: "Contrato", device_status: "Aparelho/chip" };
const KIND: Record<string, string> = { doc_front: "Documento (frente)", doc_back: "Documento (verso)", selfie: "Selfie" };
const fmtTime = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const fmt = (d: Date | null) => (d ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

async function Content({ params }: { params: PageProps<"/painel/pedidos/[id]">["params"] }) {
  const staff = await requireStaff();
  const { id } = await params;
  const o = await getOrderDetail(staff, id);
  if (!o) notFound();
  const identityModeLabel = identityMode();
  const canActivate = ["owner", "admin", "ativador"].includes(staff.role) && ["pronto_para_ativacao", "em_ativacao"].includes(o.status);
  // "Trocar número" (D67): pedido ativado, para quem pode ativar
  const canSwap = ["owner", "admin", "ativador"].includes(staff.role) && o.status === "ativado";
  const canSee = ["owner", "admin", "ativador"].includes(staff.role);
  const temLinha = ["ativado", "pronto_para_ativacao", "em_ativacao"].includes(o.status);
  const ip = canSee ? ((await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null) : null;
  // Tudo ao mesmo tempo (antes era uma consulta depois da outra — cada uma é uma ida e volta ao banco)
  const [identity, contract, [act, estoque, naPlanilha], line, qr, ind, sheetLigada, reopen, nums, cpf, mensalidades] = await Promise.all([
    getIdentityReview(id),
    getContractInfo(id),
    canActivate || canSwap
      ? Promise.all([activationDefaults(id), availableNumbers(), sheetLinesForCustomer(o.full_name)])
      : Promise.resolve([null, [], []] as const),
    temLinha ? lineForOrder(id) : Promise.resolve(null),
    o.sim_type === "esim" && o.status === "ativado" ? esimQrState(id).catch(() => null) : Promise.resolve(null),
    referralForOrder(id).catch(() => null),
    canActivate || temLinha ? sheetEnabled() : Promise.resolve(false),
    // "Desfazer cancelamento" (D67): só dono/administrador, em pedido cancelado há pouco
    o.status === "cancelado" && ["owner", "admin"].includes(staff.role) ? reopenInfo(id).catch(() => null) : Promise.resolve(null),
    // CPF e números do aparelho já abertos (sem precisar clicar em "ver") para quem pode ver — ficam na auditoria
    canSee && o.has_device ? deviceNumbers(staff, id, ip).catch(() => null) : Promise.resolve(null),
    canSee ? revealSensitive(staff, id, "cpf", ip).catch(() => null) : Promise.resolve(null),
    orderPayments(id).catch(() => []),
  ]);
  const renovacoesPagas = mensalidades.filter((m) => !m.primeira && ["confirmed", "received"].includes(m.status)).length;
  const sheetOn = sheetLigada && (canActivate || Boolean(line));
  // Linhas que já estão na planilha com o nome do cliente vêm primeiro
  const numbers = [
    ...naPlanilha.map((n) => ({ id: n.id, label: `${formatMsisdn(n.msisdn)} — já na planilha com "${n.name}"${n.sheet_row ? ` (linha ${n.sheet_row})` : ""}` })),
    ...estoque.map((n) => ({ id: n.id, label: formatMsisdn(n.msisdn) })),
  ];
  const brMoney = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  // "Assinou fora do sistema" (D46): só dono/administrador, com pagamento confirmado e contrato ainda não assinado
  const canManualSign =
    ["owner", "admin"].includes(staff.role) &&
    ["confirmed", "received"].includes(o.payment_status) &&
    o.contract_status !== "signed" &&
    ["em_andamento", "pendencia"].includes(o.status);
  const passo = proximoPasso(o);
  const cpfFmt = cpf && /^\d{11}$/.test(cpf) ? `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}` : cpf;
  const bad = (v: string) => ["rejected", "error", "refused", "invalid", "retry_required", "overdue", "chargeback"].includes(v);
  const etapasBase: { label: string; v: string; okV: string[]; Icon: LucideIcon; when: string | null }[] = [
    { label: "Pagamento", v: o.payment_status, okV: ["confirmed", "received"], Icon: CircleDollarSign, when: curto(o.paid_at) },
    { label: o.sim_type === "esim" ? "Registro do eSIM" : "Dados do chip", v: o.device_status, okV: ["confirmed"], Icon: Smartphone, when: null },
    { label: "Contrato", v: o.contract_status, okV: ["signed"], Icon: FileSignature, when: curto(contract?.signed_at ?? null) },
    { label: "Identidade", v: o.identity_status, okV: ["approved"], Icon: IdCard, when: null },
    { label: "Linha ativada", v: o.status === "ativado" ? "ativado" : o.status, okV: ["ativado"], Icon: Zap, when: curto(line?.activated_at ?? null) },
  ];
  const primeiraAberta = etapasBase.findIndex((e) => !e.okV.includes(e.v));
  const etapas = etapasBase.map((e, i) => ({
    ...e,
    ok: e.okV.includes(e.v),
    bad: bad(e.v),
    now: i === primeiraAberta,
    sub: SUB[e.v] ?? (e.label === "Linha ativada" ? "Aguardando" : e.v),
  }));

  return (
    <PanelShell staff={staff}>
      <div className="od2">
      <Link href="/painel/pedidos" className="od2-back"><ArrowLeft size={15} /> Pedidos</Link>
      {/* Atualiza sozinha: esperando o cliente (15 s). Pronto para ativar: não, para não atrapalhar quem digita. */}
      {["aguardando_pagamento", "em_andamento"].includes(o.status) ? <AutoRefresh seconds={15} /> : null}
      <header className="od2-hero">
        <span className="od2-av">{o.full_name.charAt(0).toUpperCase()}</span>
        <div className="od2-hero-t">
          <div className="od2-hero-top">
            <h1>{o.full_name}</h1>
            <StatusBadge status={o.status} />
            {o.watch_tv_status && <span className={`pd-badge is-${WATCH_TV_STATUS[o.watch_tv_status].tone}`}>📺 Watch TV · {WATCH_TV_STATUS[o.watch_tv_status].label}</span>}
          </div>
          <p>
            Pedido <b>{shortOrderNumber(o.code)}</b> · {o.plan_name} · {o.sim_type === "esim" ? "eSIM" : "Chip físico"} ·{" "}
            {formatBRL(totalMensalCents(o.monthly_price_cents, o.watch_tv_cents, o.watch_tv_status ?? null))}/mês · criado {haQuanto(o.created_at)}
          </p>
        </div>
        <div className="od2-hero-acts">
          <form action={openOrderConversationAction}>
            <input type="hidden" name="orderId" value={o.id} />
            <button className="od2-wa"><MessageCircle size={16} /> Conversar no WhatsApp</button>
          </form>
          <OrderMenu
            onDetail
            orderId={o.id}
            code={shortOrderNumber(o.code)}
            status={o.status}
            contractSigned={o.contract_status === "signed"}
            canClose={["owner", "admin"].includes(staff.role)}
            canCancel={staffCanClose(o.status as OrderStatus, "cancelado")}
            canRefund={staffCanClose(o.status as OrderStatus, "cancelado_reembolso")}
            canAdvance={canSee}
            reopen={reopen}
          />
        </div>
      </header>

      <div className={`od2-next is-${passo.tone}`}>
        <b>Próximo passo</b>
        <span>{passo.txt}</span>
        {o.problem_reason && <em>Motivo: {o.problem_reason}</em>}
      </div>

      {/* andamento do pedido */}
      <ol className="od2-track">
        {etapas.map((st) => (
          <li key={st.label} className={st.ok ? "is-ok" : st.bad ? "is-bad" : st.now ? "is-now" : ""}>
            <span className="od2-dot">{st.ok ? <Check size={15} /> : <st.Icon size={15} />}</span>
            <strong>{st.label}</strong>
            <small>{st.ok ? st.when ?? "Concluído" : st.sub}</small>
          </li>
        ))}
      </ol>

      <div className="od2-grid">
      <div className="od2-main">
      {canActivate && act && (
        <Card title="Ativar linha" icon={Zap} className="od2-hot" id="ativar">
          <p className="af-intro">Depois de ativar no portal da Vivo, escolha o número usado e confira o chip. O resto já vem preenchido.</p>
          <ActivateForm
            action={activateLineAction}
            orderId={o.id}
            numbers={numbers}
            defaults={{
              customer: act.customer,
              iccid: act.iccidSuggestion,
              simType: act.simType,
              smartDados: act.smartDados,
              salePrice: brMoney(act.salePriceCents),
              cost: brMoney(act.costCents),
              nextDue: act.nextDueDate ? act.nextDueDate.split("-").reverse().join("/") : "—",
            }}
          />
          {sheetOn && (
            <div className="af-sheet">
              <span>Não achou o número? A lista vem da planilha do gestor (lida de hora em hora).</span>
              <ActionButton action={importSheetAction} label="Ler planilha agora" />
            </div>
          )}
        </Card>
      )}

      {line && (
        <Card title="Linha ativada" icon={Check} className="od2-ok" badge={{ text: "Ativa", tone: "ok" }} id="linha">
          <p className="text-sm">
            Número <strong className="font-mono">{formatMsisdn(line.msisdn)}</strong> · ICCID <span className="font-mono">{line.iccid ?? "—"}</span> ·
            ativada em {fmt(line.activated_at)}
          </p>
          {sheetOn && (
            <div className="mt-2 text-sm">
              <SheetStatus
                now={new Date()}
                canRetry={canSee}
                line={{ id: line.id, pending: line.sheet_pending, error: line.sheet_error, syncedAt: line.sheet_synced_at, updatedAt: line.updated_at }}
              />
            </div>
          )}
          {canSwap && <TrocarNumero orderId={o.id} numeroAtual={formatMsisdn(line.msisdn)} numbers={numbers} />}
        </Card>
      )}

      {o.sim_type === "esim" && o.status === "ativado" && (
        <Card title="QR code do eSIM" icon={QrCode} badge={qr?.installedAt ? { text: "Instalado", tone: "ok" } : qr?.deliveredAt ? { text: "Entregue", tone: "wait" } : { text: qr ? "Guardado" : "Falta enviar", tone: qr ? "wait" : "bad" }}>
          <ol className="qu-steps">
            {[
              { t: "Enviado ao sistema", d: qr?.uploadedAt ?? null },
              {
                t: qr?.deliveredAt ? "Entregue no WhatsApp" : qr?.promptedAt ? "Aviso \"Receber QR code\" enviado" : "Entregue no WhatsApp",
                d: qr?.deliveredAt ?? qr?.promptedAt ?? null,
                espera: qr && !qr.deliveredAt ? (qr.promptedAt ? "o QR vai quando o cliente tocar" : "vai quando o cliente mandar mensagem") : null,
              },
              { t: "Cliente instalou (tocou em \"Instalei\")", d: qr?.installedAt ?? null, espera: qr?.deliveredAt && !qr.installedAt ? "esperando o cliente" : null },
            ].map((st, i, all) => {
              const feito = Boolean(st.d) && !(i === 1 && qr && !qr.deliveredAt);
              const atual = !feito && (i === 0 || Boolean(all[i - 1]!.d));
              return (
                <li key={i} className={feito ? "is-ok" : atual ? "is-now" : ""}>
                  <span className="qu-dot">{feito ? <Check size={13} /> : i + 1}</span>
                  <span>
                    <b>{st.t}</b>
                    <small>{st.d ? fmt(st.d) : "espera" in st && st.espera ? st.espera : i === 0 ? "suba o PDF abaixo" : "—"}</small>
                  </span>
                </li>
              );
            })}
          </ol>
          {!qr && (
            <p className="od2-note qu-help">
              Gere o eSIM no sistema da Vivo e suba aqui o PDF com o QR code. Ele vai pelo WhatsApp com o passo a passo de instalação e os
              botões &quot;Instalei&quot; e &quot;Preciso de ajuda&quot;.
            </p>
          )}
          {canSee && <QrUpload action={sendEsimQrAction} orderId={o.id} resend={Boolean(qr)} />}

        </Card>
      )}

      {o.watch_tv_status && (
        <Card title="Watch TV" icon={Tv} badge={{ text: WATCH_TV_STATUS[o.watch_tv_status].label, tone: o.watch_tv_status === "ativo" ? "ok" : o.watch_tv_status === "pendente" ? "wait" : "off" }}>
          {o.watch_tv_status === "pendente" ? (
            ["confirmed", "received"].includes(o.payment_status) ? (
              <div className="space-y-3 text-sm">
                <p>
                  O cliente levou a Watch TV ({formatBRL(o.watch_tv_cents ?? 0)}/mês). Gere o acesso no sistema da Watch com o e-mail
                  abaixo e mande para ele. Depois, marque aqui.
                </p>
                <p className="rounded-lg bg-surface p-3">
                  E-mail do cliente: <strong className="select-all font-mono">{o.email}</strong>
                </p>
                {canSee && <ActionButton action={markWatchTvAction} orderId={o.id} label="Já liberei a Watch TV" variant="primary" />}
              </div>
            ) : (
              <p className="text-sm text-muted">O cliente levou a Watch TV. Libere depois que o pagamento for confirmado.</p>
            )
          ) : o.watch_tv_status === "ativo" ? (
            <p className="text-sm">Liberada em {fmt(o.watch_tv_activated_at)} para <strong className="font-mono">{o.email}</strong>.</p>
          ) : (
            <p className="text-sm text-muted">Cancelada em {fmt(o.watch_tv_cancelled_at)}. A assinatura cobra só a linha.</p>
          )}
          {o.watch_tv_status !== "cancelado" && ["owner", "admin"].includes(staff.role) && (
            <div >
              <CancelWatchTvForm action={cancelWatchTvAction} orderId={o.id} novoValor={formatBRL(o.monthly_price_cents)} />
            </div>
          )}
        </Card>
      )}

      <Card title="Contrato" icon={FileSignature} badge={pill(o.contract_status)} id="contrato">
        {contract ? (
          <div className="space-y-3 text-sm">
            <dl className="od2-kv">
              <Kv k="Plataforma">{contract.provider === "clicksign" ? "Clicksign" : "D4Sign"}</Kv>
              <Kv k="Enviado">{curto(contract.sent_at) ?? "—"}</Kv>
              <Kv k="Assinado">{curto(contract.signed_at) ?? "—"}</Kv>
              {contract.status === "queued" && <Kv k="Envio">etapa {contract.step} · {contract.attempts} tentativas</Kv>}
            </dl>
            {contract.d4sign && (
              <p className="rounded-lg bg-surface p-2 text-xs text-muted">
                Chamadas livres na D4Sign agora: {contract.d4sign.free} de {contract.d4sign.limit} por hora · este envio precisa de {contract.d4sign.needed}.
                {contract.d4sign.freesAt
                  ? <> Aguardando o limite: libera por volta de {fmtTime(contract.d4sign.freesAt)} e a rotina envia sozinha.</>
                  : <> Próxima tentativa automática: {contract.next_attempt_at && contract.next_attempt_at > new Date() ? fmtTime(contract.next_attempt_at) : "na próxima rodada da rotina"}.</>}
              </p>
            )}
            {contract.last_error && <p className="rounded-lg bg-red-50 p-2 text-xs text-danger">Último erro: {contract.last_error}</p>}
            <div className="flex flex-wrap items-start gap-3">
              {contract.has_file && canSee && (
                <a href={`/painel/contratos/${o.id}`} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-brand px-4 py-2 font-semibold text-white">
                  Baixar contrato assinado
                </a>
              )}
              {canSee && ["queued", "error", "refused", "cancelled"].includes(contract.status) && (
                <ActionButton action={retryContractAction} orderId={o.id} label={contract.status === "queued" ? "Enviar agora" : "Enviar de novo"} />
              )}
              {canSee && contract.status === "sent" && <ActionButton action={syncContractAction} orderId={o.id} label={`Conferir assinatura na ${contract.provider === "clicksign" ? "Clicksign" : "D4Sign"}`} />}
            </div>
            {canManualSign && (
              <a href={`/painel/contratos/${o.id}/para-assinar`} className="od2-btn">
                <Download size={15} /> Baixar contrato para assinar fora (PDF)
              </a>
            )}
            {canManualSign && <ManualSignForm action={manualSignAction} orderId={o.id} />}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">O contrato é gerado e enviado automaticamente depois do registro do chip.</p>
            {canManualSign && <ManualSignForm action={manualSignAction} orderId={o.id} />}
          </div>
        )}
      </Card>

      <Card title="Identidade" icon={IdCard} badge={pill(o.identity_status)}>
        {identity?.provider === "manual_fora_do_sistema" ? (
          <div className="space-y-3 text-sm">
            <p>
              ✅ Aprovada pela equipe: o cliente concluiu <strong>fora do sistema</strong> (documentos pelo WhatsApp ou contrato
              mandado à mão). O motivo e quem aprovou ficam na auditoria.
            </p>
            {identity.files.length > 0 &&
              (canSee ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  {identity.files.map((f) => (
                    <a key={f.id} href={`/painel/arquivos/${f.id}`} target="_blank" rel="noopener noreferrer" className="block">
                      <p className="mb-1 text-xs text-muted">{KIND[f.kind]}</p>
                      {/* eslint-disable-next-line @next/next/no-img-element -- imagem protegida, servida pelo painel */}
                      <img src={`/painel/arquivos/${f.id}`} alt={KIND[f.kind]} className="h-48 w-full rounded-lg border border-border object-contain bg-surface" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-muted">Sua função não permite ver documentos.</p>
              ))}
          </div>
        ) : identity?.provider === "clicksign" ? (
          <p className="text-sm">
            ✅ Validada automaticamente na assinatura do contrato: a Clicksign fez a <strong>biometria facial</strong> (foto do
            documento + rosto comparados). As imagens e o resultado ficam no relatório do documento, na Clicksign.
          </p>
        ) : identity?.provider === "clicksign_selfie" ? (
          <div className="space-y-3 text-sm">
            <p>
              ⚠️ O cliente assinou com <strong>selfie + foto do documento</strong> na Clicksign, sem comparação automática do rosto.
              Abra o documento na Clicksign, confira se a selfie é da mesma pessoa do documento e, se estiver certo, aprove.
            </p>
            {o.identity_status === "in_review" && canSee && <IdentityDecisionForm action={decideIdentityAction} orderId={o.id} />}
          </div>
        ) : identity?.provider === "d4sign" ? (
          <p className="text-sm">
            ✅ Validada automaticamente na assinatura do contrato: a D4Sign exigiu <strong>foto do documento + selfie com
            reconhecimento facial</strong>. As imagens e o resultado ficam no relatório do documento, na D4Sign.
          </p>
        ) : identity?.provider === "d4sign_sem_selfie" ? (
          <div className="space-y-3 text-sm">
            <p>
              ⚠️ O contrato foi assinado <strong>sem</strong> a exigência de documento + selfie (enviado antes dessa opção ser
              ligada). Confira os dados do cliente e, se estiver tudo certo, aprove.
            </p>
            {o.identity_status === "in_review" && canSee && <IdentityDecisionForm action={decideIdentityAction} orderId={o.id} />}
          </div>
        ) : identity && identity.files.length > 0 ? (
          <div className="space-y-4">
            {canSee ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {identity.files.map((f) => (
                  <a key={f.id} href={`/painel/arquivos/${f.id}`} target="_blank" rel="noopener noreferrer" className="block">
                    <p className="mb-1 text-xs text-muted">{KIND[f.kind]}</p>
                    {/* eslint-disable-next-line @next/next/no-img-element -- imagem protegida, servida pelo painel */}
                    <img src={`/painel/arquivos/${f.id}`} alt={KIND[f.kind]} className="h-48 w-full rounded-lg border border-border object-contain bg-surface" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">Sua função não permite ver documentos.</p>
            )}
            <p className="text-xs text-muted">Tentativa {identity.attempts} de 3. Abrir as imagens fica registrado na auditoria.</p>
            {o.identity_status === "in_review" && canSee && <IdentityDecisionForm action={decideIdentityAction} orderId={o.id} />}
            {identity.rejectionReason && <p className="text-sm">Último motivo: {identity.rejectionReason}</p>}
          </div>
        ) : (
          <p className="text-sm text-muted">
            {identityModeLabel === "d4sign"
              ? "Será validada na assinatura do contrato (documento + rosto na plataforma de assinatura)."
              : "O cliente ainda não enviou as fotos."}
          </p>
        )}
      </Card>

      <details className="od2-card od2-hist">
        <summary>
          <span className="od2-card-ic"><History size={16} /></span>
          <b>Histórico</b>
          <small>{o.events.length} {o.events.length === 1 ? "alteração" : "alterações"} · toque para ver</small>
        </summary>
        <ul className="od-timeline">
          {o.events.map((e, i) => (
            <li key={i}>
              <span className="od-when">{fmt(e.created_at)}</span>
              <span>
                {CAMPO[e.field] ?? e.field}: {SUB[e.from_value ?? ""] ?? STATUS_LABEL[e.from_value ?? ""] ?? e.from_value} →{" "}
                <strong>{SUB[e.to_value ?? ""] ?? STATUS_LABEL[e.to_value ?? ""] ?? e.to_value}</strong>
                <em>{e.actor_type === "staff" ? "equipe" : e.actor_type === "system" ? "sistema" : e.actor_type === "customer" ? "cliente" : e.actor_type}</em>
                {e.reason ? <small> — {e.reason}</small> : null}
              </span>
            </li>
          ))}
        </ul>
      </details>
      </div>
      <aside className="od2-side">
        <Card title="Cliente" icon={User}>
          <dl className="od2-kv">
            <Kv k="Nome">{o.full_name}</Kv>
            <Kv k="CPF">
              {cpf ? (
                <>
                  <span className="od2-num">{cpfFmt}</span>
                  <CopyButton value={cpf} label="CPF" />
                </>
              ) : (
                <span className="font-mono">{o.cpfMasked}</span>
              )}
            </Kv>
            <Kv k="Nascimento">{o.birth_date.split("-").reverse().join("/")}</Kv>
            <Kv k="E-mail">
              <span className="od2-break">{o.email}</span>
              <CopyButton value={o.email} label="e-mail" />
            </Kv>
            <Kv k="Celular">
              {telefone(o.phone_e164)}
              <CopyButton value={o.phone_e164.replace(/^\+55/, "")} label="celular" />
            </Kv>
          </dl>
          {canSee && o.status !== "ativado" && <div className="od2-more"><ChangeEmailForm action={changeEmailAction} orderId={o.id} current={o.email} /></div>}
        </Card>
        <Card
          title="Plano e pagamento"
          icon={CreditCard}
          badge={renovacoesPagas > 0 ? { text: `${renovacoesPagas} ${renovacoesPagas === 1 ? "renovação" : "renovações"}`, tone: "ok" } : pill(o.payment_status)}
        >
          <div className="od2-price">
            <b>{formatBRL(totalMensalCents(o.monthly_price_cents, o.watch_tv_cents, o.watch_tv_status ?? null))}</b>
            <span>/mês</span>
          </div>
          <dl className="od2-kv">
            <Kv k="Plano">{o.plan_name}</Kv>
            <Kv k="Chip">{o.sim_type === "esim" ? "eSIM" : "Chip físico lacrado"}</Kv>
            {o.watch_tv_status && o.watch_tv_status !== "cancelado" && (
              <Kv k="Composição">linha {formatBRL(o.monthly_price_cents)} + Watch {formatBRL(o.watch_tv_cents ?? 0)}</Kv>
            )}
            <Kv k="Pago em">{curto(o.paid_at) ?? "—"}</Kv>
            <Kv k="Criado em">{curto(o.created_at) ?? "—"}</Kv>
            <Kv k="Pronto em">{curto(o.ready_at) ?? "—"}</Kv>
          </dl>
          {o.status === "aguardando_pagamento" && ["owner", "admin", "ativador", "financeiro"].includes(staff.role) && (
            <div className="od2-more">
              <ActionButton action={checkPaymentAction} orderId={o.id} label="Conferir pagamento no Asaas" variant="primary" />
            </div>
          )}
          {mensalidades.length > 0 && (
            <div className="od2-mens">
              <p className="od2-mens-t">Mensalidades</p>
              <ul>
                {mensalidades.map((m) => {
                  const paga = ["confirmed", "received"].includes(m.status);
                  const atrasada = !paga && (m.status === "overdue" || (m.status === "pending" && m.dueDate < hojeIso()));
                  return (
                    <li key={m.id}>
                      <span className={`od2-mens-tipo ${m.primeira ? "is-nova" : "is-renov"}`}>
                        {m.primeira ? "Venda nova" : `Renovação`}
                      </span>
                      <span className="od2-mens-info">
                        <b>{m.numero}ª mensalidade · {formatBRL(m.valor)}</b>
                        <small>
                          vence {m.dueDate.split("-").reverse().join("/")}
                          {m.paidAt ? ` · paga em ${curto(m.paidAt)}` : ""}
                        </small>
                      </span>
                      <span className={`od2-mens-st ${paga ? "is-ok" : atrasada ? "is-bad" : m.status === "refunded" || m.status === "chargeback" ? "is-off" : "is-wait"}`}>
                        {paga ? "Paga" : atrasada ? "Vencida" : m.status === "refunded" ? "Estornada" : m.status === "chargeback" ? "Contestada" : "Em aberto"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </Card>
        <Card title={o.sim_type === "esim" ? "Aparelho (eSIM)" : "Chip físico"} icon={Smartphone} badge={pill(o.device_status)}>
          {o.has_device ? (
            <>
              <dl className="od2-kv od2-kv-mono">
                {nums ? (
                  <>
                    {nums.imei && (
                      <Kv k="IMEI">
                        <span className="od2-num">{nums.imei}</span>
                        <CopyButton value={nums.imei} label="IMEI" />
                      </Kv>
                    )}
                    {o.sim_type === "esim" && nums.eid && (
                      <Kv k="EID">
                        <span className="od2-num">{nums.eid}</span>
                        <CopyButton value={nums.eid} label="EID" />
                      </Kv>
                    )}
                    {o.sim_type !== "esim" && nums.iccid && (
                      <Kv k="ICCID">
                        <span className="od2-num">{nums.iccid}</span>
                        <CopyButton value={nums.iccid} label="ICCID" />
                      </Kv>
                    )}
                  </>
                ) : (
                  <>
                    {o.imei_last4 && <Kv k="IMEI"><span className="font-mono">•••• {o.imei_last4}</span></Kv>}
                    <Kv k={o.sim_type === "esim" ? "EID" : "ICCID"}>•••</Kv>
                  </>
                )}
              </dl>
              {o.has_print && canSee && (
                <a href={`/painel/prints/${o.id}`} target="_blank" rel="noopener noreferrer" className="od2-linkbtn">
                  {o.sim_type === "esim" ? "Ver print do registro do eSIM" : "Ver foto enviada do chip"}
                </a>
              )}
              {o.device_source === "ocr_confirmed" && <p className="od2-note">Números lidos da imagem e confirmados pelo cliente.</p>}
              {o.checksum_warnings && o.checksum_warnings.length > 0 && (
                <p className="od2-warn">⚠️ O cliente confirmou um número com dígito verificador suspeito. Confira antes de ativar.</p>
              )}
            </>
          ) : (
            <p className="od2-muted">Ainda não informado pelo cliente.</p>
          )}
          {canSee && o.device_status !== "confirmed" && ["em_andamento", "pendencia"].includes(o.status) && (
            <AparelhoPelaEquipe orderId={o.id} esim={o.sim_type === "esim"} />
          )}
        </Card>
      {(ind || ["owner", "admin"].includes(staff.role)) && !["expirado", "cancelado", "cancelado_reembolso"].includes(o.status) && (
        <Card title="Indicação" icon={Gift} badge={ind ? { text: ind.reward_status === "disponivel" || ind.reward_status === "aplicado" ? "R$ 50 liberados" : ind.reward_status === "aguardando" ? "R$ 50 a liberar" : ind.reward_status === "cancelada" ? "Não valeu" : "Indicado", tone: ind.reward_status === "disponivel" || ind.reward_status === "aplicado" ? "ok" : ind.reward_status === "cancelada" ? "bad" : "wait" } : undefined}>
          {ind ? (
            <p className="text-sm">
              Indicado por <strong>{ind.name}</strong> ({ind.via === "manual" ? "vinculado no painel" : "pelo link"}).{" "}
              {ind.reward_status === "disponivel" || ind.reward_status === "aplicado"
                ? "✓ Os R$ 50 já estão no saldo de quem indicou (desconto ou Pix, ele escolhe)."
                : ind.reward_status === "aguardando"
                  ? "Linha ativada: os R$ 50 de quem indicou são liberados 7 dias depois da ativação."
                  : ind.reward_status === "cancelada"
                    ? "A linha foi cancelada antes de 7 dias: a indicação não valeu."
                    : "Quando a linha for ativada, quem indicou ganha R$ 50 (liberados 7 dias depois)."}
            </p>
          ) : (
            <ReferralForm action={linkReferralAction} orderId={o.id} />
          )}
        </Card>
      )}

      </aside>
      </div>
      </div>
    </PanelShell>
  );
}

export default function PedidoPage({ params }: PageProps<"/painel/pedidos/[id]">) {
  return <Suspense fallback={<PanelLoading />}><Content params={params} /></Suspense>;
}
