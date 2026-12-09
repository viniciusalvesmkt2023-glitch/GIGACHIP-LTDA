import type { Metadata } from "next";
import { Suspense } from "react";
import { Gift, Trophy, Wallet } from "lucide-react";
import { PIX_KEY_LABEL } from "@/lib/domain/indicacao";
import { formatBRL } from "@/lib/domain/money";
import { pixToPay, referralOverview } from "@/lib/server/indicacao";
import { requireStaff } from "@/lib/server/staff-auth";
import Link from "@/app/painel/link";
import { PanelLoading, PanelShell } from "../shell";
import { PixRow } from "./pix-row";
import "./indicacoes.css";

export const metadata: Metadata = { title: "Indicações" };

const dia = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const STATUS: Record<string, { txt: string; tone: string }> = {
  aguardando: { txt: "a liberar", tone: "wait" },
  disponivel: { txt: "liberado", tone: "ok" },
  cancelada: { txt: "não valeu", tone: "off" },
  aplicado: { txt: "20% (antigo)", tone: "off" },
};

/** Painel → Indicações (D72): Pix para pagar, números do programa e quem mais indica. */
async function Content() {
  const staff = await requireStaff(["owner", "admin"]);
  const [pix, { n, ranking, recentes }] = await Promise.all([pixToPay(staff), referralOverview()]);
  const cards = [
    { label: "Amigos indicados", value: String(n?.indicados ?? 0) },
    { label: "Ativaram a linha", value: String(n?.ativados ?? 0) },
    { label: "A liberar (7 dias)", value: formatBRL(n?.aguardando ?? 0) },
    { label: "Já em desconto", value: formatBRL(n?.descontos ?? 0) },
    { label: "Pix pagos", value: formatBRL(n?.pix_pago ?? 0) },
  ];
  return (
    <PanelShell staff={staff}>
      <div className="pn-head">
        <h1>Indicações</h1>
        <p>Cada amigo que ativa a linha pelo link vale R$ 50 para quem indicou (liberados 7 dias depois). O cliente escolhe desconto ou Pix.</p>
      </div>

      <div className="ix">
        <div className="ix-cards">
          {cards.map((c) => (
            <div key={c.label} className="ix-card">
              <small>{c.label}</small>
              <strong>{c.value}</strong>
            </div>
          ))}
        </div>

        <section className="ix-box">
          <h2>
            <Wallet size={18} /> Pix para pagar {pix.length > 0 && <em>{pix.length}</em>}
          </h2>
          {pix.length === 0 ? (
            <p className="ix-empty">Nenhum Pix pendente. 🎉</p>
          ) : (
            <>
              <p className="ix-hint">Faça o Pix pelo seu banco e marque &quot;Paguei&quot;. O sistema não envia dinheiro sozinho.</p>
              <ul className="ix-pix-list">
                {pix.map((p) => (
                  <PixRow key={p.id} id={p.id} nome={p.name} valor={formatBRL(p.valor)} quando={dia(p.quando)} tipo={PIX_KEY_LABEL[p.tipo]} chave={p.chave} />
                ))}
              </ul>
            </>
          )}
        </section>

        <div className="ix-cols">
          <section className="ix-box">
            <h2>
              <Trophy size={18} /> Quem mais indica
            </h2>
            {ranking.length === 0 ? (
              <p className="ix-empty">Ninguém indicou ainda.</p>
            ) : (
              <table className="ix-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Indicou</th>
                    <th>Ativaram</th>
                    <th>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((r) => (
                    <tr key={r.customer_id}>
                      <td>{r.name}</td>
                      <td>{r.indicados}</td>
                      <td>{r.ativados}</td>
                      <td>{formatBRL(Math.max(r.saldo, 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="ix-box">
            <h2>
              <Gift size={18} /> Últimas recompensas
            </h2>
            {recentes.length === 0 ? (
              <p className="ix-empty">Nenhuma ainda.</p>
            ) : (
              <ul className="ix-rec">
                {recentes.map((r) => {
                  const st = STATUS[r.status] ?? { txt: r.status, tone: "off" };
                  return (
                    <li key={r.order_id}>
                      <Link href={`/painel/pedidos/${r.order_id}`}>
                        <b>{r.quem}</b> indicou <b>{r.amigo}</b>
                      </Link>
                      <span className={`ix-tag is-${st.tone}`}>
                        {r.amount_cents ? formatBRL(r.amount_cents) : ""} {st.txt}
                        {r.status === "aguardando" && r.available_at ? ` em ${dia(r.available_at)}` : ""}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PanelShell>
  );
}

export default function IndicacoesPage() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content />
    </Suspense>
  );
}
