import type { Metadata } from "next";
import Link from "@/app/painel/link";
import { Suspense } from "react";
import { AlertTriangle, MessageCircle, RefreshCw, Send } from "lucide-react";
import { EXAMPLE, FUNNELS, fillBody, messagesOfStep, STEPS, type FunnelMessage } from "@/lib/domain/funis";
import { shortOrderNumber } from "@/lib/domain/money";
import { whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { funnelOverview, stuckCustomers, type TemplateState } from "@/lib/server/funis";
import { requireStaff } from "@/lib/server/staff-auth";
import { PanelLoading, PanelShell } from "../shell";
import { WaBubble } from "../conversas/wa-bubble";
import { PendingButton } from "./pending-button";
import { createTemplatesAction, toggleStepAction } from "./actions";
import "../conversas/conversas.css";
import "./funis.css";

export const metadata: Metadata = { title: "Funis" };
// Criar os modelos na Meta pode levar alguns segundos
export const maxDuration = 60;

const STATE: Record<TemplateState, [string, string]> = {
  APPROVED: ["ok", "✓ Aprovado pela Meta"],
  PENDING: ["wait", "Em análise na Meta"],
  REJECTED: ["off", "Recusado pela Meta"],
  PAUSED: ["late", "Pausado pela Meta"],
  DISABLED: ["off", "Desativado pela Meta"],
  NAO_CRIADO: ["gray", "Ainda não criado na Meta"],
  SEM_CONEXAO: ["gray", "Sem conexão com a Meta"],
};
const COLOR: Record<string, string> = { pix: "ad-g-amber", pedido: "ad-g-brand", contrato: "ad-g-purple", linha: "ad-g-green" };
const dt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

function Preview({ m }: { m: FunnelMessage }) {
  const buttons = [...(m.link ? [`🔗 ${m.link.text}`] : []), ...(m.quick ?? [])];
  return (
    <div className="wc-prev fn-prev">
      <WaBubble body={fillBody(m.body, EXAMPLE)} out time="10:30" />
      {buttons.length > 0 && (
        <div className="wc-btns">
          {buttons.map((b) => <span key={b}>{b}</span>)}
        </div>
      )}
    </div>
  );
}

async function Content({ searchParams }: { searchParams: PageProps<"/painel/funis">["searchParams"] }) {
  const staff = await requireStaff(["owner", "admin"]);
  const sp = await searchParams;
  const configured = whatsappConfigured();
  const [overview, stuck] = await Promise.all([funnelOverview(), stuckCustomers()]);
  const missing = overview.steps.flatMap((s) => s.messages).filter((m) => m.state === "NAO_CRIADO");
  const missingCount = new Set(missing.map((m) => m.name)).size;
  const totals = overview.steps.reduce((a, s) => ({ enviadas: a.enviadas + s.stats.enviadas, lidas: a.lidas + s.stats.lidas, cliques: a.cliques + s.stats.cliques, avancaram: a.avancaram + s.stats.avancaram }), { enviadas: 0, lidas: 0, cliques: 0, avancaram: 0 });
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const erro = typeof sp.erro === "string" ? sp.erro : null;

  return (
    <PanelShell staff={staff}>
      <section className="gc-wc fn-page">
        <div className="ad-top fn-top">
          <div>
            <h1>Funis automáticos</h1>
            <p>Mensagens no WhatsApp oficial que acompanham cada pedido. Só saem para quem ainda está parado na etapa.</p>
          </div>
          <div className={`wc-num ${configured ? "" : "off"}`}>
            <span className="ad-ic ad-g-wa"><MessageCircle /></span>
            <span>
              <b>{configured ? "WhatsApp oficial · conectado" : "WhatsApp oficial não configurado"}</b>
              <small>{configured ? `${totals.enviadas} mensagens enviadas pelos funis` : "Veja em Integrações"}</small>
            </span>
          </div>
        </div>

        {ok && <p className="wc-ok" role="status">✓ {ok === "0" ? "Todos os modelos já estavam criados." : `${ok} ${ok === "1" ? "modelo enviado" : "modelos enviados"} para a Meta. A aprovação leva de alguns minutos a 1 dia.`}</p>}
        {erro && <p className="wc-err" role="alert">A Meta recusou: {erro}</p>}
        {overview.templatesError && <p className="wc-err" role="alert">Não consegui consultar os modelos na Meta: {overview.templatesError}</p>}

        <div className="fn-kpis">
          <div className="ad-card"><small>Enviadas</small><b>{totals.enviadas}</b><em>pelos funis</em></div>
          <div className="ad-card"><small>Lidas</small><b>{pct(totals.lidas, totals.enviadas)}</b><em>{totals.lidas} mensagens</em></div>
          <div className="ad-card"><small>Clicaram no botão</small><b>{totals.cliques}</b><em>abriram o formulário</em></div>
          <div className="ad-card win"><small>Avançaram depois</small><b>{totals.avancaram}</b><em>mandaram os dados ou assinaram</em></div>
        </div>

        <div className="wc-acts" style={{ marginTop: 14 }}>
          {configured && (
            <form action={createTemplatesAction}>
              <PendingButton className="wc-btn ad-g-brand" pending="Enviando para a Meta... (pode levar alguns segundos)" disabled={missingCount === 0}>
                <Send /> {missingCount ? `Criar ${missingCount} ${missingCount === 1 ? "modelo" : "modelos"} na Meta` : "Modelos já criados na Meta"}
              </PendingButton>
            </form>
          )}
          <Link className="wc-btn" href="/painel/funis"><RefreshCw /> Atualizar situação</Link>
        </div>

        <div className="wc-fgrid">
          <div className="fn-col">
            {FUNNELS.map((f) => (
              <div className="ad-card fn-funnel" key={f.key}>
                <h3>{f.title}</h3>
                <p className="fn-desc">{f.description}</p>
                {overview.steps
                  .filter((s) => STEPS.find((x) => x.key === s.key)!.funnel === f.key)
                  .map((s) => {
                    const def = STEPS.find((x) => x.key === s.key)!;
                    const msgs = messagesOfStep(def);
                    const st = s.stats;
                    return (
                      <div className={`wc-step ${s.enabled ? "" : "off"}`} key={s.key} data-testid={`step-${s.key}`}>
                        <div className={`wc-dayb ${COLOR[f.key]}`}><small>Passo</small><b>{def.code}</b></div>
                        <div className="wc-sc">
                          <div className="wc-sh">
                            <span className="wc-t"><b>{def.label}</b><small>{def.when}{s.enabled && s.enabledAt ? ` · ligado em ${dt.format(s.enabledAt)}` : ""}</small></span>
                            <form action={toggleStepAction}>
                              <input type="hidden" name="key" value={s.key} />
                              <input type="hidden" name="on" value={s.enabled ? "0" : "1"} />
                              <button className="wc-sw" role="switch" aria-checked={s.enabled} aria-label={`${s.enabled ? "Desligar" : "Ligar"}: ${def.label}`} />
                            </form>
                          </div>
                          <div className="wc-stats">
                            <div><span>Enviadas</span><b>{st.enviadas}</b></div>
                            <div><span>Lidas</span><b>{pct(st.lidas, st.enviadas)}</b></div>
                            <div><span>Clicaram</span><b>{def.base === "contrato_enviado" || def.key === "contrato_assinado" ? "–" : st.cliques}</b></div>
                            {def.reminder ? (
                              <div className="win"><span>Avançaram</span><b>{st.avancaram}</b></div>
                            ) : (
                              <div><span>Puladas</span><b>{st.puladas}</b></div>
                            )}
                          </div>
                          {msgs.map((m) => {
                            const state = s.messages.find((x) => x.name === m.name)?.state ?? "SEM_CONEXAO";
                            const [cls, label] = STATE[state];
                            return (
                              <details className="wc-var-box" key={m.name}>
                                <summary>
                                  {m.variant && <span>{m.variant}</span>}
                                  <span className={`fn-pill ${cls}`}>{label}</span>
                                  <span className="fn-pill gray">{m.category === "UTILITY" ? "Utilidade" : "Marketing"}</span>
                                  <span className="wc-open">Ver texto</span>
                                </summary>
                                <Preview m={m} />
                              </details>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>

          <aside className="fn-col">
            <div className="ad-card">
              <h3><AlertTriangle size={16} /> Precisam de ajuda <small>{stuck.length}</small></h3>
              <p className="fn-desc">Já receberam o último lembrete e continuam parados. Vale uma ligação.</p>
              {stuck.length === 0 ? (
                <p className="fn-empty">Ninguém travado agora. 🎉</p>
              ) : (
                <ul className="fn-stuck">
                  {stuck.map((c) => (
                    <li key={`${c.order_id}-${c.etapa}`}>
                      <Link href={`/painel/pedidos/${c.order_id}`}>
                        <b>{c.full_name.split(/\s+/)[0]} · Pedido {shortOrderNumber(c.code)}</b>
                        <small>{c.etapa} · desde {dt.format(c.desde)}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="ad-card fn-how">
              <h3>Como funciona</h3>
              <ul>
                <li><b>Passos começam desligados.</b> Crie os modelos na Meta, espere a aprovação e ligue um por um.</li>
                <li>Ao ligar, só entram os pedidos <b>daquele momento em diante</b>, nunca os antigos.</li>
                <li>Antes de cada envio o sistema <b>confere a etapa</b>: se o cliente já avançou, não manda (e você não paga).</li>
                <li>Cliente <b>respondeu</b>? Os lembretes param e a conversa cai em <b>Não lidas</b>.</li>
                <li>Só para quem marcou o <b>aceite de WhatsApp</b> no cadastro. Quem mandou <b>SAIR</b> não recebe nada.</li>
                <li>Lembretes longos só das <b>8h às 22h</b>.</li>
              </ul>
            </div>
          </aside>
        </div>
      </section>
    </PanelShell>
  );
}

export default function FunisPage({ searchParams }: PageProps<"/painel/funis">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
