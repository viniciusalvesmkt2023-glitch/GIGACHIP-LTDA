import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Ban, Check, CheckCheck, Clock, Search, TriangleAlert } from "lucide-react";
import { AutoRefresh } from "@/components/auto-refresh";
import { whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { requireStaff } from "@/lib/server/staff-auth";
import { approvedTemplates, getConversation, listConversations, markConversationRead } from "@/lib/server/whatsapp";
import type { InboxTemplate } from "@/lib/domain/whatsapp-templates";
import { PanelLoading, PanelShell } from "../shell";
import { StatusBadge } from "../status-badge";
import { Composer } from "./composer";
import { ThreadScroll } from "./scroll";
import "./conversas.css";

export const metadata: Metadata = { title: "Conversas" };

const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const dia = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const quando = (d: Date | null) => {
  if (!d) return "";
  return dia(d) === dia(new Date()) ? hora(d) : dia(d);
};
const telefone = (waId: string) => {
  const d = waId.replace(/^55/, "");
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `+${waId}`;
};

function Tique({ status }: { status: string }) {
  if (status === "pendente") return <Clock size={13} aria-label="enviando" />;
  if (status === "enviada") return <Check size={14} aria-label="enviada" />;
  if (status === "entregue") return <CheckCheck size={14} aria-label="entregue" />;
  if (status === "lida") return <CheckCheck size={14} className="cv-lida" aria-label="lida" />;
  if (status === "falhou") return <TriangleAlert size={13} className="cv-falhou" aria-label="falhou" />;
  return null;
}

const JANELA = {
  aberta: { label: "Janela aberta", tone: "green" },
  acabando: { label: "Janela fechando (menos de 1 h)", tone: "amber" },
  fechada: { label: "Janela fechada · só modelo", tone: "gray" },
} as const;

async function Content({ searchParams }: { searchParams: PageProps<"/painel/conversas">["searchParams"] }) {
  const staff = await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const naoLidas = sp.f === "nao-lidas";
  const selected = typeof sp.c === "string" ? sp.c : null;
  const configured = whatsappConfigured();

  const [list, conv] = await Promise.all([listConversations({ q, unread: naoLidas }), selected ? getConversation(selected) : Promise.resolve(null)]);
  if (conv) await markConversationRead(conv.id).catch(() => undefined);
  let templates: InboxTemplate[] = [];
  let templatesError: string | null = null;
  if (conv && configured) {
    try {
      templates = await approvedTemplates();
    } catch (e) {
      templatesError = `Não consegui ler os modelos da Meta: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  const href = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    const all = { q, f: naoLidas ? "nao-lidas" : undefined, c: selected ?? undefined, ...extra };
    for (const [k, v] of Object.entries(all)) if (v) u.set(k, v);
    return `/painel/conversas${u.toString() ? `?${u}` : ""}`;
  };

  return (
    <PanelShell staff={staff}>
      <AutoRefresh seconds={8} />
      <div className="pn-head">
        <h1>Conversas</h1>
        <p>WhatsApp oficial da Gigachip. As mensagens dos clientes chegam aqui e você responde pelo painel.</p>
      </div>
      {!configured && (
        <p className="cv-warn">
          O WhatsApp ainda não está conectado. Veja em <Link href="/painel/integracoes">Integrações</Link> quais variáveis criar na Vercel.
        </p>
      )}

      <div className={`cv-grid ${conv ? "has-thread" : ""}`}>
        <aside className="cv-list">
          <form className="cv-search">
            <Search size={16} aria-hidden="true" />
            <input name="q" defaultValue={q} placeholder="Nome ou número" aria-label="Buscar conversa" />
            {naoLidas && <input type="hidden" name="f" value="nao-lidas" />}
          </form>
          <div className="cv-filtros">
            <Link href={href({ f: undefined, c: undefined })} className={!naoLidas ? "is-on" : ""}>Todas</Link>
            <Link href={href({ f: "nao-lidas", c: undefined })} className={naoLidas ? "is-on" : ""}>Não lidas</Link>
          </div>
          {list.length === 0 ? (
            <p className="cv-vazio">{q || naoLidas ? "Nada encontrado." : "Nenhuma conversa ainda. Quando um cliente mandar mensagem, ela aparece aqui."}</p>
          ) : (
            <ul>
              {list.map((c) => (
                <li key={c.id}>
                  <Link href={href({ c: c.id })} className={`cv-item ${c.id === selected ? "is-on" : ""} ${c.unread ? "is-unread" : ""}`}>
                    <span className="cv-avatar">{c.name.replace(/^\+/, "").slice(0, 1).toUpperCase()}</span>
                    <span className="cv-item-body">
                      <span className="cv-item-top">
                        <strong>{c.name}</strong>
                        <small>{quando(c.lastAt)}</small>
                      </span>
                      <span className="cv-item-bottom">
                        <span className="cv-prev">
                          {c.optedOut && <Ban size={12} aria-label="pediu para sair" />} {c.preview ?? "—"}
                        </span>
                        {c.unread > 0 && <em>{c.unread}</em>}
                      </span>
                      {c.orderCode && <span className="cv-tag">Pedido {c.orderCode}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="cv-panel">
          {!conv ? (
            <p className="cv-vazio cv-vazio-centro">Escolha uma conversa ao lado.</p>
          ) : (
            <>
              <header className="cv-head">
                <Link href={href({ c: undefined })} className="cv-voltar">← Conversas</Link>
                <div>
                  <h2>{conv.name}</h2>
                  <p>
                    {telefone(conv.waId)}
                    {conv.profileName && conv.profileName !== conv.name ? ` · no WhatsApp: ${conv.profileName}` : ""}
                  </p>
                </div>
                <span className={`pd-badge is-${JANELA[conv.window].tone}`}>{JANELA[conv.window].label}</span>
              </header>
              {conv.orders.length > 0 && (
                <div className="cv-pedidos">
                  {conv.orders.map((o) => (
                    <Link key={o.id} href={`/painel/pedidos/${o.id}`}>
                      Pedido {o.code} · {o.planName} <StatusBadge status={o.status} />
                    </Link>
                  ))}
                </div>
              )}
              <ThreadScroll count={conv.messages.length}>
                {conv.messages.length === 0 && <p className="cv-vazio">Nenhuma mensagem ainda.</p>}
                {conv.messages.map((m) => (
                  <div key={m.id} className={`cv-msg is-${m.direction} ${m.status === "falhou" ? "is-falhou" : ""}`}>
                    {m.templateName && <span className="cv-msg-tpl">Modelo: {m.templateName}</span>}
                    <p>{m.text ?? `(${m.type})`}</p>
                    <span className="cv-msg-meta">
                      {m.direction === "saida" && m.staffName ? `${m.staffName.split(" ")[0]} · ` : ""}
                      {dia(m.at)} {hora(m.at)} {m.direction === "saida" && <Tique status={m.status} />}
                    </span>
                    {m.error && <span className="cv-msg-erro">{m.error}</span>}
                  </div>
                ))}
              </ThreadScroll>
              <Composer
                conversationId={conv.id}
                windowOpen={conv.window !== "fechada"}
                templates={templates}
                templatesError={templatesError}
                optedOut={conv.optedOut}
              />
            </>
          )}
        </section>
      </div>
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
