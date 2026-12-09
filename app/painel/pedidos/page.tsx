import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, FileSignature, IdCard, Search, Smartphone } from "lucide-react";
import { formatBRL, shortOrderNumber } from "@/lib/domain/money";
import { listOrders, orderStatusCounts, ORDER_VIEWS, STATUS_LABEL, type OrderView } from "@/lib/server/admin";
import { requireStaff } from "@/lib/server/staff-auth";
import { pendingWatchTv } from "@/lib/server/watch-tv";
import { PanelShell, PanelLoading } from "../shell";
import "./pedidos.css";
import { OrderMenu } from "./order-menu";
import { staffCanClose, type OrderStatus } from "@/lib/domain/order-status";
import { StatusBadge } from "../status-badge";

export const metadata: Metadata = { title: "Pedidos" };

/**
 * Abas (D69, na ordem do dia a dia). "Em aberto" é o padrão. "Prontos para ativar" e "Cliente
 * concluindo" mostram só os dos últimos 5 dias; os mais antigos vão para "Esperando o cliente".
 */
const CHIPS: { key: string; label: string; status?: string; ver?: OrderView; hot?: boolean; muted?: boolean }[] = [
  { key: "abertos", label: "Em aberto", ver: "abertos" },
  { key: "pronto_para_ativacao", label: "Prontos para ativar", status: "pronto_para_ativacao", ver: "abertos", hot: true },
  { key: "em_andamento", label: "Cliente concluindo", status: "em_andamento", ver: "abertos" },
  { key: "pendencia", label: "Pendência", status: "pendencia" },
  { key: "esperando", label: "Esperando o cliente (+5 dias)", ver: "esperando" },
  { key: "aguardando", label: "Aguardando pagamento", ver: "aguardando" },
  { key: "ativado", label: "Ativados", status: "ativado" },
  { key: "arquivo", label: "Arquivo (expirados e cancelados)", ver: "arquivo", muted: true },
];

/** Etapa do cliente: ok / esperando / problema / ainda não. */
function etapa(v: string): "ok" | "wait" | "bad" | "none" {
  if (["approved", "signed", "confirmed"].includes(v)) return "ok";
  if (["in_review", "pending_documents", "sent", "queued", "submitted"].includes(v)) return "wait";
  if (["rejected", "error", "retry_required", "refused", "invalid"].includes(v)) return "bad";
  return "none";
}
const ETAPA_TXT = { ok: "feito", wait: "aguardando", bad: "com problema", none: "ainda não" } as const;

const haQuanto = (d: Date) => {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const dias = Math.round(h / 24);
  return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
};

async function Content({ searchParams }: { searchParams: PageProps<"/painel/pedidos">["searchParams"] }) {
  const staff = await requireStaff();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && STATUS_LABEL[sp.status] ? sp.status : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const identidade = sp.identidade === "1";
  const ver = (ORDER_VIEWS as readonly string[]).includes(String(sp.ver)) ? (sp.ver as OrderView) : undefined;
  // Padrão: "Em aberto". A busca (sem aba escolhida) procura em todos os pedidos.
  const view: OrderView | null = ver ?? (status || identidade || q ? null : "abertos");
  const ativa = CHIPS.find((c) => (c.status ?? null) === (status ?? null) && (c.ver ?? null) === view)?.key;
  const [orders, counts, tvs] = await Promise.all([
    listOrders(staff, { status, q, identityReview: identidade, view }),
    orderStatusCounts(staff),
    pendingWatchTv().catch(() => []), // antes da migração 0016 a lista só fica vazia
  ]);
  const total = counts.total ?? 0;
  const podeFechar = ["owner", "admin"].includes(staff.role);
  const podeAvancar = ["owner", "admin", "ativador"].includes(staff.role);
  const href = (c: { status?: string; ver?: OrderView }) => {
    const u = new URLSearchParams();
    if (c.status) u.set("status", c.status);
    if (c.ver && c.ver !== "abertos") u.set("ver", c.ver);
    else if (c.ver === "abertos" && c.status) u.set("ver", "abertos");
    const t = u.toString();
    return `/painel/pedidos${t ? `?${t}` : ""}`;
  };

  return (
    <PanelShell staff={staff}>
      <div className="pn-head">
        <h1>Pedidos</h1>
        <p>
          {identidade
            ? "Mostrando só identidades para analisar"
            : q && !status
              ? `Busca em todos os ${total} pedidos`
              : `${counts.abertos ?? 0} em aberto · ${total} no total`}
        </p>
      </div>

      {tvs.length > 0 && (
        <div className="pd-watch">
          <strong>📺 Watch TV para liberar ({tvs.length})</strong>
          <p>Gere o acesso no sistema da Watch com o e-mail do cliente e marque &quot;Já liberei&quot; no pedido.</p>
          <ul>
            {tvs.map((t) => (
              <li key={t.id}>
                <Link href={`/painel/pedidos/${t.id}`}>
                  {shortOrderNumber(t.code)} · {t.full_name} <ChevronRight size={14} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="pl2">
      <form className="pl2-search">
        <Search size={18} aria-hidden="true" />
        <input name="q" defaultValue={q} placeholder="Buscar por número, nome ou e-mail" aria-label="Buscar pedidos" />
        {status && <input type="hidden" name="status" value={status} />}
        {ver && <input type="hidden" name="ver" value={ver} />}
        <button>Buscar</button>
      </form>

      <div className="pd-chips" role="group" aria-label="Filtrar pedidos">
        {CHIPS.map((c) => (
          <Link
            key={c.key}
            href={href(c)}
            className={`sc-chip ${ativa === c.key ? "is-on" : ""} ${c.hot && counts[c.key] ? "is-hot" : ""} ${c.muted ? "is-muted" : ""}`}
          >
            {c.label} <em>{counts[c.key] ?? 0}</em>
          </Link>
        ))}
      </div>
      {view === "esperando" && (
        <p className="pl2-hint">
          Pagos há mais de 5 dias e o cliente ainda não terminou (ou não mandou os dados no WhatsApp). Vale mandar uma mensagem
          para ele. Quando andar, o pedido volta sozinho para a aba certa.
        </p>
      )}
      {view === "aguardando" && (
        <p className="pl2-hint">Pix gerado há mais de 24 h e ainda não pago. Se não pagar em 48 h, o pedido expira e vai para o arquivo.</p>
      )}

      <div className="pl2-list">
        {orders.map((o) => {
          const steps = [
            { k: o.simType === "esim" ? "eSIM" : "Chip", v: etapa(o.deviceStatus), Icon: Smartphone },
            { k: "Contrato", v: etapa(o.contractStatus), Icon: FileSignature },
            { k: "Identidade", v: etapa(o.identityStatus), Icon: IdCard },
          ];
          const pago = !["aguardando_pagamento", "rascunho", "expirado", "cancelado"].includes(o.status);
          return (
            <div key={o.id} className="pl2-item">
            <Link href={`/painel/pedidos/${o.id}`} className={`pl2-row ${o.status === "pronto_para_ativacao" ? "is-hot" : ""}`}>
              <span className="pl2-av">{o.customerName.charAt(0).toUpperCase()}</span>
              <span className="pl2-who">
                <b>{o.customerName}</b>
                <small>
                  Pedido {shortOrderNumber(o.code)} · {o.planName.replace(/^Plano\s+/i, "")} · {o.simType === "esim" ? "eSIM" : "Chip físico"} · {formatBRL(o.monthlyCents)}/mês
                  {o.watchTvStatus && o.watchTvStatus !== "cancelado" && <> · 📺 Watch{o.watchTvStatus === "pendente" ? " (falta liberar)" : ""}</>}
                </small>
              </span>
              <span className="pl2-steps">
                {pago &&
                  steps.map(({ k, v, Icon }) => (
                    <span key={k} className={`pl2-step is-${v}`} title={`${k}: ${ETAPA_TXT[v]}`}>
                      <Icon size={12} /> {k}
                    </span>
                  ))}
              </span>
              <span className="pl2-end">
                <StatusBadge status={o.status} />
                <small>{haQuanto(o.since)}</small>
              </span>
            </Link>
            <OrderMenu
              orderId={o.id}
              code={shortOrderNumber(o.code)}
              status={o.status}
              contractSigned={o.contractStatus === "signed"}
              canClose={podeFechar}
              canCancel={staffCanClose(o.status as OrderStatus, "cancelado")}
              canRefund={staffCanClose(o.status as OrderStatus, "cancelado_reembolso")}
              canAdvance={podeAvancar}
            />
            </div>
          );
        })}
        {orders.length === 0 && (
          <p className="pl2-empty">
            {q ? "Nenhum pedido encontrado." : view === "abertos" ? "Nenhum pedido em aberto agora. 🎉" : "Nenhum pedido aqui."}
          </p>
        )}
      </div>
      </div>
    </PanelShell>
  );
}

export default function PedidosPage({ searchParams }: PageProps<"/painel/pedidos">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
