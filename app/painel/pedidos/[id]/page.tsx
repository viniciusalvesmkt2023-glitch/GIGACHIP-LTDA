import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { getOrderDetail, STATUS_LABEL } from "@/lib/server/admin";
import { getContractInfo } from "@/lib/server/contracts";
import { getIdentityReview } from "@/lib/server/identity";
import { activationDefaults, availableNumbers, lineForOrder, sheetLinesForCustomer } from "@/lib/server/lines";
import { formatMsisdn } from "@/lib/domain/lines";
import { AutoRefresh } from "@/components/auto-refresh";
import { identityMode } from "@/lib/server/identity-mode";
import { sheetEnabled } from "@/lib/server/planilha";
import { requireStaff } from "@/lib/server/staff-auth";
import { activateLineAction, linkReferralAction, sendEsimQrAction, cancelWatchTvAction, changeEmailAction, manualSignAction, markWatchTvAction, decideIdentityAction, importSheetAction, retryContractAction, revealAction, syncContractAction } from "../../actions";
import { ActionButton, ActivateLineForm, EsimQrForm, ReferralForm, CancelWatchTvForm, ChangeEmailForm, ManualSignForm, IdentityDecisionForm, RevealButton } from "../../forms";
import { SheetStatus } from "../../sheet-status";
import { Card, PanelShell, PanelLoading } from "../../shell";
import { StatusBadge } from "../../status-badge";
import { openOrderConversationAction } from "../../conversas/actions";
import { WATCH_TV_STATUS, totalMensalCents } from "@/lib/domain/watch-tv";
import { esimQrState } from "@/lib/server/funis";
import { referralForOrder } from "@/lib/server/indicacao";

export const metadata: Metadata = { title: "Pedido" };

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
  const identity = await getIdentityReview(id);
  const contract = await getContractInfo(id);
  const identityModeLabel = identityMode();
  const canActivate = ["owner", "admin", "ativador"].includes(staff.role) && ["pronto_para_ativacao", "em_ativacao"].includes(o.status);
  const [act, estoque, naPlanilha] = canActivate
    ? await Promise.all([activationDefaults(id), availableNumbers(), sheetLinesForCustomer(o.full_name)])
    : [null, [], []];
  // Linhas que já estão na planilha com o nome do cliente vêm primeiro
  const numbers = [
    ...naPlanilha.map((n) => ({ id: n.id, label: `${formatMsisdn(n.msisdn)} — já na planilha com "${n.name}"${n.sheet_row ? ` (linha ${n.sheet_row})` : ""}` })),
    ...estoque.map((n) => ({ id: n.id, label: formatMsisdn(n.msisdn) })),
  ];
  const brMoney = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const canSee = ["owner", "admin", "ativador"].includes(staff.role);
  // "Assinou fora do sistema" (D46): só dono/administrador, com pagamento confirmado e contrato ainda não assinado
  const canManualSign =
    ["owner", "admin"].includes(staff.role) &&
    ["confirmed", "received"].includes(o.payment_status) &&
    o.contract_status !== "signed" &&
    ["em_andamento", "pendencia"].includes(o.status);
  const line = ["ativado", "pronto_para_ativacao", "em_ativacao"].includes(o.status) ? await lineForOrder(id) : null;
  const qr = o.sim_type === "esim" && o.status === "ativado" ? await esimQrState(id).catch(() => null) : null;
  const ind = await referralForOrder(id).catch(() => null);
  const sheetOn = canActivate || line ? await sheetEnabled() : false;

  return (
    <PanelShell staff={staff}>
      <Link href="/painel/pedidos" className="od-back">← Pedidos</Link>
      <div className="od-head">
        <h1>Pedido {shortOrderNumber(o.code)}</h1>
        <StatusBadge status={o.status} />
        {/* Atualiza sozinha: esperando o cliente (15 s). Pronto para ativar: não, para não atrapalhar quem digita. */}
        {/* (a situação "escrevendo" da planilha já atualiza a página sozinha — ver SheetStatus) */}
        {["aguardando_pagamento", "em_andamento"].includes(o.status) ? <AutoRefresh seconds={15} /> : null}
        {o.problem_reason && <span className="pd-badge is-red">{o.problem_reason}</span>}
        {o.watch_tv_status && <span className={`pd-badge is-${WATCH_TV_STATUS[o.watch_tv_status].tone}`}>📺 Watch TV · {WATCH_TV_STATUS[o.watch_tv_status].label}</span>}
        <span className="od-sub">
          {o.full_name} · {o.plan_name} · {o.sim_type === "esim" ? "eSIM" : "Chip físico"}
        </span>
      </div>

      {/* andamento do pedido */}
      <ol className="od-track">
        {[
          { label: "Pagamento", v: o.payment_status, ok: ["confirmed", "received"] },
          { label: o.sim_type === "esim" ? "Registro do eSIM" : "Dados do chip", v: o.device_status, ok: ["confirmed"] },
          { label: "Contrato", v: o.contract_status, ok: ["signed"] },
          { label: "Identidade", v: o.identity_status, ok: ["approved"] },
          { label: "Linha ativada", v: o.status === "ativado" ? "ativado" : o.status, ok: ["ativado"] },
        ].map((st) => {
          const ok = st.ok.includes(st.v);
          const bad = ["rejected", "error", "refused", "invalid", "retry_required", "overdue", "chargeback"].includes(st.v);
          return (
            <li key={st.label} className={ok ? "is-ok" : bad ? "is-bad" : ""}>
              <span>{ok ? "✓" : bad ? "!" : ""}</span>
              <strong>{st.label}</strong>
              <small>{ok ? "Concluído" : SUB[st.v] ?? (st.label === "Linha ativada" ? "Aguardando" : st.v)}</small>
            </li>
          );
        })}
      </ol>

      {canActivate && act && (
        <Card title="⚡ Ativar linha" className="od-activate mt-6">
          <p className="mb-4 text-sm text-muted">
            Depois de ativar no portal da Vivo, escolha o número usado e digite o ICCID. O resto já vem preenchido — confira e confirme.
          </p>
          <ActivateLineForm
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
            <div className="mt-4 border-t border-border pt-4 text-sm">
              <p className="mb-2 text-muted">
                Os números disponíveis vêm da planilha do gestor (lida de hora em hora). Ao confirmar, o sistema preenche a linha do
                número na planilha. Não achou o número? Leia a planilha agora:
              </p>
              <ActionButton action={importSheetAction} label="Ler planilha agora" />
            </div>
          )}
        </Card>
      )}

      {line && (
        <Card title="✅ Linha ativada" className="od-done mt-6">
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
        </Card>
      )}

      {o.sim_type === "esim" && o.status === "ativado" && (
        <Card title="📲 QR code do eSIM" className="mt-6">
          <div className="space-y-3 text-sm">
            {!qr ? (
              <p className="text-muted">
                Suba aqui o PDF que a Vivo gera com o QR code do eSIM. Ele vai pelo WhatsApp oficial com o passo a passo de instalação e os botões
                “Instalei” e “Preciso de ajuda”. Quando o cliente tocar em “Instalei”, sai a mensagem “Sua linha está ativa”.
              </p>
            ) : (
              <ul className="space-y-1">
                <li>Enviado ao sistema em {fmt(qr.uploadedAt)}</li>
                {qr.deliveredAt ? (
                  <li>✓ Entregue no WhatsApp do cliente em {fmt(qr.deliveredAt)}</li>
                ) : qr.promptedAt ? (
                  <li>⏳ Aviso “Receber QR code” enviado em {fmt(qr.promptedAt)}. O QR vai quando o cliente tocar.</li>
                ) : (
                  <li>⏳ Guardado: vai assim que o cliente mandar mensagem (conversa fechada há mais de 24 h).</li>
                )}
                {qr.installedAt ? <li>✅ Cliente tocou em “Instalei” em {fmt(qr.installedAt)}</li> : qr.deliveredAt ? <li className="text-muted">Esperando o cliente tocar em “Instalei”.</li> : null}
              </ul>
            )}
            {canSee && <EsimQrForm action={sendEsimQrAction} orderId={o.id} resend={Boolean(qr)} />}
          </div>
        </Card>
      )}

      {(ind || ["owner", "admin"].includes(staff.role)) && !["expirado", "cancelado", "cancelado_reembolso"].includes(o.status) && (
        <Card title="🤝 Indicação" className="mt-6">
          {ind ? (
            <p className="text-sm">
              Indicado por <strong>{ind.name}</strong> ({ind.via === "manual" ? "vinculado no painel" : "pelo link"}).{" "}
              {ind.reward_status === "aplicado"
                ? "✓ Os 20% já foram aplicados na fatura de quem indicou."
                : ind.reward_status === "pendente"
                  ? "Os 20% vão para a próxima fatura em aberto de quem indicou."
                  : "Quando a linha for ativada, quem indicou ganha 20% na fatura em aberto."}
            </p>
          ) : (
            <ReferralForm action={linkReferralAction} orderId={o.id} />
          )}
        </Card>
      )}

      {o.watch_tv_status && (
        <Card title={`📺 Watch TV — ${WATCH_TV_STATUS[o.watch_tv_status].label}`} className="mt-6">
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
            <div className="mt-4">
              <CancelWatchTvForm action={cancelWatchTvAction} orderId={o.id} novoValor={formatBRL(o.monthly_price_cents)} />
            </div>
          )}
        </Card>
      )}

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="Cliente">
          <dl className="space-y-1 text-sm">
            <div><dt className="inline text-muted">Nome: </dt><dd className="inline">{o.full_name}</dd></div>
            <div><dt className="inline text-muted">CPF: </dt><dd className="inline font-mono">{o.cpfMasked}</dd>{canSee && <> · <RevealButton action={revealAction} orderId={o.id} field="cpf" label="ver completo" /></>}</div>
            <div><dt className="inline text-muted">Nascimento: </dt><dd className="inline">{o.birth_date.split("-").reverse().join("/")}</dd></div>
            <div><dt className="inline text-muted">E-mail: </dt><dd className="inline">{o.email}</dd></div>
            <div><dt className="inline text-muted">Celular: </dt><dd className="inline">{o.phone_e164}</dd></div>
          </dl>
          <form action={openOrderConversationAction} className="mt-3">
            <input type="hidden" name="orderId" value={o.id} />
            <button className="text-sm font-medium text-brand underline">💬 Conversar no WhatsApp (Gigachip)</button>
          </form>
          {canSee && o.status !== "ativado" && <ChangeEmailForm action={changeEmailAction} orderId={o.id} current={o.email} />}
        </Card>
        <Card title="Plano e pagamento">
          <dl className="space-y-1 text-sm">
            <div><dt className="inline text-muted">Plano: </dt><dd className="inline">{o.plan_name} · {o.sim_type === "esim" ? "eSIM" : "Chip físico lacrado"}</dd></div>
            <div><dt className="inline text-muted">Mensalidade: </dt><dd className="inline">{o.watch_tv_status && o.watch_tv_status !== "cancelado"
              ? `${formatBRL(totalMensalCents(o.monthly_price_cents, o.watch_tv_cents, o.watch_tv_status))} (linha ${formatBRL(o.monthly_price_cents)} + Watch TV ${formatBRL(o.watch_tv_cents ?? 0)})`
              : formatBRL(o.monthly_price_cents)}</dd></div>
            <div><dt className="inline text-muted">Pagamento: </dt><dd className="inline">{SUB[o.payment_status]} ({fmt(o.paid_at)})</dd></div>
            <div><dt className="inline text-muted">Criado: </dt><dd className="inline">{fmt(o.created_at)}</dd></div>
            <div><dt className="inline text-muted">Pronto em: </dt><dd className="inline">{fmt(o.ready_at)}</dd></div>
          </dl>
        </Card>
        <Card title="Aparelho / chip">
          {o.has_device ? (
            <dl className="space-y-1 text-sm">
              {o.imei_last4 && <div><dt className="inline text-muted">IMEI: </dt><dd className="inline font-mono">•••• {o.imei_last4}</dd>{canSee && <> · <RevealButton action={revealAction} orderId={o.id} field="imei" label="ver" /></>}</div>}
              {o.sim_type === "esim" ? (
                <div><dt className="inline text-muted">EID: </dt>{canSee ? <RevealButton action={revealAction} orderId={o.id} field="eid" label="ver" /> : "•••"}</div>
              ) : (
                <div><dt className="inline text-muted">ICCID: </dt>{canSee ? <RevealButton action={revealAction} orderId={o.id} field="iccid" label="ver" /> : "•••"}</div>
              )}
              {o.has_print && canSee && (
                <div className="pt-2">
                  <a href={`/painel/prints/${o.id}`} target="_blank" rel="noopener noreferrer" className="font-medium text-brand underline">
                    {o.sim_type === "esim" ? "Ver print do registro do eSIM" : "Ver imagem enviada (chip)"}
                  </a>
                  {o.device_source === "ocr_confirmed" && <span className="ml-2 text-xs text-muted">(números lidos da imagem e confirmados pelo cliente)</span>}
                </div>
              )}
              {o.checksum_warnings && o.checksum_warnings.length > 0 && (
                <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs">⚠️ O cliente confirmou um número com dígito verificador suspeito. Confira antes de ativar.</p>
              )}
            </dl>
          ) : (
            <p className="text-sm text-muted">Ainda não informado.</p>
          )}
        </Card>
      </div>

      <Card title={`Identidade — ${SUB[o.identity_status] ?? o.identity_status}`} className="mt-4">
        {identity?.provider === "manual_fora_do_sistema" ? (
          <p className="text-sm">
            ✅ Aprovada pela equipe: o cliente assinou <strong>fora do sistema</strong> (ex.: contrato mandado à mão). O motivo e quem
            aprovou ficam na auditoria.
          </p>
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

      <Card title={`Contrato — ${SUB[o.contract_status] ?? o.contract_status}`} className="mt-4">
        {contract ? (
          <div className="space-y-3 text-sm">
            <p>
              Plataforma: <strong>{contract.provider === "clicksign" ? "Clicksign" : "D4Sign"}</strong> · Enviado: {fmt(contract.sent_at)} · Assinado: {fmt(contract.signed_at)}
              {contract.status === "queued" && <> · Etapa: {contract.step} · tentativas: {contract.attempts}</>}
            </p>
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
              <a href={`/painel/contratos/${o.id}/para-assinar`} className="inline-block text-sm font-medium text-brand underline">
                Baixar contrato para assinar fora (PDF para subir na D4Sign)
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

      <Card title="Histórico" className="mt-4">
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
      </Card>
    </PanelShell>
  );
}

export default function PedidoPage({ params }: PageProps<"/painel/pedidos/[id]">) {
  return <Suspense fallback={<PanelLoading />}><Content params={params} /></Suspense>;
}
