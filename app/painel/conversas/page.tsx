import type { Metadata } from "next";
import Link from "@/app/painel/link";
import { Suspense } from "react";
import { Ban, Check, ChevronLeft, RotateCcw, Search, User } from "lucide-react";
import { whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { requireStaff } from "@/lib/server/staff-auth";
import { STATUS_LABEL } from "@/lib/server/admin";
import { FILTROS } from "@/lib/domain/wa-situacao";
import { funnelLabel } from "@/lib/domain/funis";
import { formatBRL } from "@/lib/domain/money";
import {
  answeredOpenIds, conversationCounts, getConversation, listConversations, listQuickReplies, markConversationRead, TAB_STATE, templatesForScreen,
} from "@/lib/server/whatsapp";
import type { InboxTemplate } from "@/lib/domain/whatsapp-templates";
import { PanelLoading, PanelShell } from "../shell";
import { LINE_STATUS } from "../status-badge";
import { setConversationStateAction } from "./actions";
import { CloseAnswered } from "./close-answered";
import { AutoRefresh, Composer, ScrollBottom } from "./composer";
import { WaBubble } from "./wa-bubble";
import "./conversas.css";

export const metadata: Metadata = { title: "Conversas" };

const TZ = "America/Sao_Paulo";
const COLORS = ["ad-g-brand", "ad-g-purple", "ad-g-blue", "ad-g-teal", "ad-g-amber", "ad-g-green"];
const colorFor = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
const timeFmt = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: TZ });
const fullDayFmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TZ });
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

const TABS = [
  { key: "abertos", label: "Abertos" },
  { key: "novas", label: "Não lidas" },
  { key: "resolvidas", label: "Resolvidas" },
] as const;
const EMPTY: Record<(typeof TABS)[number]["key"], [string, string]> = {
  abertos: ["Nenhuma conversa aberta", "Aceite as conversas em Não lidas para elas aparecerem aqui."],
  novas: ["Nenhuma conversa nova", "Quem mandar mensagem para o WhatsApp da Gigachip aparece aqui para você aceitar."],
  resolvidas: ["Nada resolvido ainda", "Ao tocar em Resolver, a conversa vem para cá."],
};

function shortWhen(d: Date | null) {
  if (!d) return "";
  if (dayKey(d) === dayKey(new Date())) return timeFmt.format(d);
  if (dayKey(d) === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  return dayFmt.format(d);
}
function dayLabel(key: string) {
  if (key === dayKey(new Date())) return "Hoje";
  if (key === dayKey(new Date(Date.now() - 86_400_000))) return "Ontem";
  const [y, m, d] = key.split("-");
  return `${d}/${m}/${y}`;
}
const telefone = (waId: string) => {
  const d = waId.replace(/^55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `+${waId}`;
};
const linha = (msisdn: string | null) => (msisdn ? telefone(msisdn.replace(/\D/g, "")) : null);
/** Horas que faltam para fechar a janela de 24h da Meta. */
const horasRestantes = (fim: Date | null) => (fim ? Math.max(1, Math.floor((fim.getTime() - Date.now()) / 3_600_000)) : 0);
const initial = (s: string) => (/^[\d(+]/.test(s) ? "?" : s.charAt(0).toUpperCase());
const TICK: Record<string, string> = { enviada: " ✓", entregue: " ✓✓", lida: " ✓✓", pendente: " 🕓" };

async function Content({ searchParams }: { searchParams: PageProps<"/painel/conversas">["searchParams"] }) {
  const staff = await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const tab = TABS.find((x) => x.key === str(sp.t)) ?? TABS[0];
  const filter = FILTROS.some((x) => x.key === str(sp.f)) ? (str(sp.f) as string) : "all";
  const search = (str(sp.q) ?? "").trim();
  const showInfo = str(sp.i) === "1";
  const configured = whatsappConfigured();

  const [convs, counts, answered] = await Promise.all([
    listConversations({ q: search, status: TAB_STATE[tab.key], situacao: filter }),
    conversationCounts(),
    tab.key === "abertos" && !search ? answeredOpenIds() : Promise.resolve([] as string[]),
  ]);
  // No computador, sem conversa escolhida, abre a primeira da lista
  const pickedId = str(sp.c) ?? convs[0]?.id ?? null;
  const conv = pickedId ? await getConversation(pickedId) : null;
  if (conv) await markConversationRead(conv.id).catch(() => undefined);

  const open = conv ? conv.window !== "fechada" : false;
  const hoursLeft = horasRestantes(conv?.windowExpiresAt ?? null);
  let templates: InboxTemplate[] = [];
  let templatesError: string | null = null;
  const rapidas = conv?.status === "aberta" ? await listQuickReplies().catch(() => []) : [];
  if (conv?.status === "aberta" && configured) {
    try {
      templates = await templatesForScreen();
    } catch (e) {
      templatesError = `Não consegui ler os modelos da Meta: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  const href = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const all = { t: tab.key !== "abertos" ? tab.key : undefined, f: filter !== "all" ? filter : undefined, q: search || undefined, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) p.set(k, v);
    const s = p.toString();
    return `/painel/conversas${s ? `?${s}` : ""}`;
  };
  const firstName = conv ? (conv.linked || !/^\+/.test(conv.name) ? conv.name.split(/\s+/)[0] : "") : "";

  const dayKeys = conv ? conv.messages.map((m) => dayKey(m.at)) : [];
  return (
    <PanelShell staff={staff}>
      <AutoRefresh conversationId={conv?.id ?? null} />
      <section className="gc-wc wc-central">
        <div className="wc-top">
          <div>
            <h1>Conversas</h1>
            <p>Central de atendimento no WhatsApp oficial da Gigachip</p>
          </div>
        </div>
        {!configured && (
          <p className="wc-warn">
            O WhatsApp ainda não está conectado. Veja em <Link href="/painel/integracoes">Integrações</Link> quais variáveis criar na Vercel.
          </p>
        )}

        <div className={`wc-inbox ${sp.c && conv ? "open" : ""} ${showInfo && conv ? "with-info" : ""}`}>
          <aside className="ad-card wc-list">
            <div className="wc-srow">
              <form className="wc-search" action="/painel/conversas">
                <Search />
                {tab.key !== "abertos" && <input type="hidden" name="t" value={tab.key} />}
                {filter !== "all" && <input type="hidden" name="f" value={filter} />}
                <input name="q" defaultValue={search} placeholder="Buscar nome ou número" aria-label="Buscar conversa" />
              </form>
              {answered.length > 0 && <CloseAnswered count={answered.length} waiting={counts.aberta - answered.length} />}
            </div>
            <div className="wc-tabs" role="tablist">
              {TABS.map((x) => (
                <Link
                  key={x.key}
                  role="tab"
                  aria-selected={x.key === tab.key && !search}
                  className={`${x.key === tab.key && !search ? "on" : ""} ${x.key === "novas" ? "is-new" : ""}`}
                  href={href({ t: x.key === "abertos" ? undefined : x.key, q: undefined, c: undefined })}
                >
                  {x.label} <small>{counts[TAB_STATE[x.key]]}</small>
                </Link>
              ))}
            </div>
            <div className="wc-filters">
              {FILTROS.map((x) => (
                <Link key={x.key} className={x.key === filter ? "on" : ""} href={href({ f: x.key === "all" ? undefined : x.key, c: undefined })}>
                  {x.label}
                </Link>
              ))}
            </div>
            <div className="wc-convs">
              {convs.length === 0 && (
                <div className="wc-empty">
                  <b>{search ? "Nada encontrado" : filter !== "all" ? "Ninguém nesta situação" : EMPTY[tab.key][0]}</b>
                  {search ? "Tente outro nome ou número." : filter !== "all" ? "Troque o filtro para ver as outras conversas." : EMPTY[tab.key][1]}
                </div>
              )}
              {convs.map((x) => (
                <Link key={x.id} href={href({ c: x.id, i: showInfo ? "1" : undefined })} className={`wc-cv ${x.id === conv?.id ? "on" : ""} ${x.unread ? "unread" : ""}`} data-testid="conv">
                  <span className={`wc-av ${colorFor(x.id)}`}>{initial(x.name)}</span>
                  <span className="wc-t">
                    <b className="wc-nm">
                      <span>{x.firstName || x.name}</span>
                      <span className={`wc-plan ${x.situacao.cat}`}>{x.situacao.label}</span>
                    </b>
                    <small>
                      {x.optedOut && <Ban size={11} aria-label="pediu para sair" />}
                      {x.lastFromUs && <em className="wc-you">Você: </em>}
                      {x.orderCode ? `Pedido ${x.orderCode} · ` : ""}
                      {x.preview ?? ""}
                    </small>
                  </span>
                  <span className="wc-m">
                    {shortWhen(x.lastAt)}
                    {x.unread > 0 && <i>{x.unread}</i>}
                  </span>
                </Link>
              ))}
            </div>
          </aside>

          {conv ? (
            <>
              <section className="ad-card wc-chat" data-testid="chat">
                <div className="wc-hd">
                  <Link className="wc-back" href={href({ c: undefined })} aria-label="Voltar para a lista"><ChevronLeft /></Link>
                  <span className={`wc-av ${colorFor(conv.id)}`} style={{ width: 40, height: 40, fontSize: 15 }}>{initial(conv.name)}</span>
                  <span className="wc-t">
                    <b className="wc-nm">
                      <span>{conv.name}</span> <span className={`wc-plan ${conv.situacao.cat}`}>{conv.situacao.label}</span>
                    </b>
                    <span className="wc-sub">
                      <span className="wc-ph">{telefone(conv.waId)}</span>
                      {conv.orders[0] && <span className="wc-biz">· Pedido {conv.orders[0].code}</span>}
                      {conv.status !== "resolvida" && (
                        <span className={`wc-win ${open ? "" : "closed"}`} data-testid="window" title={open ? `Dá para responder por mais ${hoursLeft}h` : "Passaram 24h: só modelo aprovado"}>
                          <i />
                          <span className="wc-long">{open ? `Responder por ${hoursLeft}h` : "Só modelo aprovado"}</span>
                          <span className="wc-short">{open ? `${hoursLeft}h` : "24h"}</span>
                        </span>
                      )}
                    </span>
                  </span>
                  <Link
                    href={href({ c: conv.id, i: showInfo ? undefined : "1" })}
                    className={`wc-hbtn icon ${showInfo ? "on" : ""}`}
                    aria-label={showInfo ? "Fechar dados do cliente" : "Ver dados do cliente"}
                    title="Dados do cliente"
                    data-testid="toggle-info"
                  >
                    <User />
                  </Link>
                  {conv.status === "aberta" && (
                    <form action={setConversationStateAction}>
                      <input type="hidden" name="id" value={conv.id} />
                      <input type="hidden" name="to" value="resolvida" />
                      <button className="wc-hbtn wc-resolve-btn" aria-label="Resolver" title="Resolver"><Check /> <span className="wc-lbl">Resolver</span></button>
                    </form>
                  )}
                  {conv.status === "resolvida" && <span className="wc-hbtn done" title="Resolvida"><Check /> <span className="wc-lbl">Resolvida</span></span>}
                </div>
                <div className="wc-msgs wc-wall" id="wc-msgs">
                  {conv.messages.length === 0 && <span className="wc-sys">Nenhuma mensagem ainda.</span>}
                  {conv.messages.map((m, idx) => {
                    const k = dayKey(m.at);
                    const day = dayKeys[idx - 1] !== k ? <span className="wc-day">{dayLabel(k)}</span> : null;
                    const out = m.direction === "saida";
                    return (
                      <div key={m.id} style={{ display: "contents" }}>
                        {day}
                        <WaBubble
                          body={m.text ?? `(${m.type})`}
                          out={out}
                          time={`${timeFmt.format(m.at)}${out ? (TICK[m.status] ?? "") : ""}`}
                          read={m.status === "lida"}
                          tag={m.funnelStep ? `🤖 Funil · ${funnelLabel(m.funnelStep)}` : m.templateName ? `Modelo: ${m.templateName}` : undefined}
                          from={out && m.staffName ? m.staffName.split(" ")[0] : out && m.funnelStep ? "Automático" : undefined}
                          failed={m.status === "falhou"}
                          error={m.status === "falhou" ? m.error : null}
                          media={
                            m.media
                              ? { id: m.id, kind: m.media.kind, status: m.media.download, mime: m.media.mime, name: m.media.filename, size: m.media.size, voice: m.media.voice, caption: m.media.caption }
                              : null
                          }
                        />
                      </div>
                    );
                  })}
                  <ScrollBottom dep={`${conv.id}:${conv.messages.length}`} />
                </div>
                {conv.status === "nova" || conv.status === "silenciosa" ? (
                  <form action={setConversationStateAction} className="wc-footbar">
                    <input type="hidden" name="id" value={conv.id} />
                    <input type="hidden" name="to" value="aberta" />
                    {showInfo && <input type="hidden" name="i" value="1" />}
                    <span>{conv.status === "nova" ? "Nova conversa. Aceite para começar o atendimento." : "Esta pessoa ainda não respondeu. Abra a conversa para escrever."}</span>
                    <button className="wc-big ad-g-wa">{conv.status === "nova" ? "Aceitar conversa" : "Abrir conversa"}</button>
                  </form>
                ) : conv.status === "resolvida" ? (
                  <form action={setConversationStateAction} className="wc-footbar">
                    <input type="hidden" name="id" value={conv.id} />
                    <input type="hidden" name="to" value="aberta" />
                    {showInfo && <input type="hidden" name="i" value="1" />}
                    <span>Conversa resolvida.</span>
                    <button className="wc-big ad-g-brand"><RotateCcw /> Reabrir conversa</button>
                  </form>
                ) : (
                  <Composer
                    conversationId={conv.id}
                    windowOpen={open}
                    templates={templates}
                    templatesError={templatesError}
                    optedOut={conv.optedOut}
                    quickReplies={rapidas.map((r) => ({ id: r.id, title: r.title, body: r.body, fileName: r.fileName, fileMime: r.fileMime }))}
                    firstName={firstName}
                  />
                )}
              </section>

              {showInfo && <Link className="wc-shade" href={href({ c: conv.id })} aria-label="Fechar dados do cliente" scroll={false} />}
              {showInfo && (
                <aside className="ad-card wc-side" data-testid="client-info">
                  <Link className="wc-x" href={href({ c: conv.id })} aria-label="Fechar dados do cliente">✕</Link>
                  <div className="wc-who">
                    <span className={`wc-av ${colorFor(conv.id)}`}>{initial(conv.name)}</span>
                    <b>{conv.linked ? conv.name : (conv.profileName ?? "Número sem cadastro")}</b>
                    <small>
                      {telefone(conv.waId)}
                      {conv.profileName && conv.profileName !== conv.name ? ` · no WhatsApp: ${conv.profileName}` : ""}
                    </small>
                    <div style={{ marginTop: 8 }}><span className={`wc-plan ${conv.situacao.cat}`}>{conv.situacao.label}</span></div>
                  </div>
                  {conv.linked && (
                    <div className="wc-kv">
                      <div><span>Pedidos</span><b>{conv.orders.length}</b></div>
                      {conv.orders[0]?.msisdn && <div><span>Linha</span><b>{linha(conv.orders[0].msisdn)}</b></div>}
                      {conv.orders[0]?.lineStatus && <div><span>Situação da linha</span><b>{LINE_STATUS[conv.orders[0].lineStatus]?.label ?? conv.orders[0].lineStatus}</b></div>}
                      {conv.orders[0] && <div><span>Mensalidade</span><b>{formatBRL(conv.orders[0].monthlyCents)}</b></div>}
                      {conv.orders[0]?.watchTv && <div><span>Watch TV</span><b>{conv.orders[0].watchTv === "ativo" ? "Ativa" : conv.orders[0].watchTv === "pendente" ? "A liberar" : "Cancelada"}</b></div>}
                      {conv.customerSince && <div><span>Cliente desde</span><b>{fullDayFmt.format(conv.customerSince)}</b></div>}
                    </div>
                  )}
                  <div className="wc-fstate">
                    <b>💬 Mensagens</b>
                    {conv.optedOut
                      ? `Pediu para sair (SAIR)${conv.optedOutAt ? ` em ${dayFmt.format(conv.optedOutAt)}` : ""}. Não recebe mensagens automáticas.`
                      : !conv.linked
                        ? "Este número não está ligado a nenhum cliente cadastrado."
                        : conv.whatsappOptIn
                          ? "Aceitou receber mensagens no WhatsApp no cadastro."
                          : "Não marcou o aceite de WhatsApp no cadastro: responda só quando ele escrever."}
                  </div>
                  {conv.orders.length > 0 && (
                    <div className="wc-pedidos">
                      {conv.orders.map((o) => (
                        <Link key={o.id} href={`/painel/pedidos/${o.id}`}>
                          <span><b>Pedido {o.code}</b> · {o.planName}</span>
                          <small>{STATUS_LABEL[o.status] ?? o.status}</small>
                        </Link>
                      ))}
                    </div>
                  )}
                  {conv.orders[0] && (
                    <Link className="wc-sbtn" href={`/painel/pedidos/${conv.orders[0].id}`}><User /> Abrir pedido</Link>
                  )}
                </aside>
              )}
            </>
          ) : (
            <section className="ad-card wc-chat">
              <div className="wc-empty" style={{ margin: "auto" }}>
                <b>Nenhuma conversa selecionada</b>
                Escolha uma conversa na lista.
              </div>
            </section>
          )}
        </div>
      </section>
    </PanelShell>
  );
}

export default function ConversasPage({ searchParams }: PageProps<"/painel/conversas">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
