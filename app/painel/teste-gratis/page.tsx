import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertTriangle, Clock, ImageIcon, MessageCircle } from "lucide-react";
import { formatMsisdn } from "@/lib/domain/lines";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS, TRIAL_STATUS_LABEL, trialRemaining, trialRetryText, trialStepsText } from "@/lib/domain/teste-gratis";
import { formatBRL } from "@/lib/domain/money";
import { INTENCAO_LABEL } from "@/lib/domain/teste-oferta";
import { env } from "@/lib/server/env";
import { requireStaff } from "@/lib/server/staff-auth";
import { listTrials, trialCounts, type TrialAba, type TrialRow } from "@/lib/server/teste-gratis";
import Link from "@/app/painel/link";
import { PanelLoading, PanelShell } from "../shell";
import { AcoesTeste } from "./acoes";
import { NumerosTeste } from "./numeros";
import "./teste-gratis.css";

export const metadata: Metadata = { title: "Testes" };

const TZ = "America/Sao_Paulo";
const quando = (d: Date) => d.toLocaleString("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function haQuanto(d: Date) {
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60_000));
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} dias`;
}

/** Pedido novo esperando há mais das 2 horas prometidas. */
const passouDuasHoras = (t: TrialRow) => t.status === "novo" && Date.now() - t.createdAt.getTime() > TRIAL_ACTIVATION_HOURS * 3600_000;

function Pedido({ t, veImagem }: { t: TrialRow; veImagem: boolean }) {
  const fone = t.phone.replace(/^\+/, "");
  const conversa = (texto: string) => `https://wa.me/${fone}?text=${encodeURIComponent(texto)}`;
  const aberto = t.status === "novo" || t.status === "em_teste";
  // Um botão só: enquanto o teste está aberto, a conversa já abre com o passo a passo de instalação (D92)
  const wa = aberto ? conversa(trialStepsText(t.nome, t.sim)) : `https://wa.me/${fone}`;
  const linkPedido = `${env().APP_URL.replace(/\/$/, "")}/teste/pedir?refazer=1`;
  const resta = t.endsAt ? trialRemaining(t.endsAt) : null;
  const atrasado = passouDuasHoras(t);
  return (
    <li className={`tg2-item ${resta?.acabou ? "is-acabou" : ""} ${atrasado ? "is-atraso" : ""}`}>
      <div className="tg2-top">
        <span className="tg2-num">#{t.numero}</span>
        <b className="tg2-nome">{t.nome}</b>
        <span className={`tg2-tipo ${t.sim === "esim" ? "is-esim" : "is-chip"}`}>{t.sim === "esim" ? "eSIM" : "Chip físico"}</span>
        {t.identificado && <span className="tg2-id">✓ {t.sim === "esim" ? "aparelho" : "chip"} identificado</span>}
        {t.intencao && <span className={`tg2-selo is-${t.intencao}`}>{INTENCAO_LABEL[t.intencao]}</span>}
        {t.feeCents !== null && t.feeStatus === "pago" && <span className="tg2-id">✓ pagou {formatBRL(t.feeCents)}</span>}
        {t.contratou && <span className="tg2-id">✓ contratou pelo site</span>}
        <span className="tg2-quando">
          {t.feeCents !== null ? "pagou" : "pediu"} {haQuanto(t.createdAt)}
        </span>
      </div>
      {t.antes > 0 && (
        <p className="tg2-aviso">
          <AlertTriangle size={14} /> Este WhatsApp ou e-mail já pediu teste {t.antes === 1 ? "1 vez" : `${t.antes} vezes`} antes.
        </p>
      )}
      {atrasado && (
        <p className="tg2-aviso">
          <Clock size={14} /> Passou das 2 horas prometidas — chame o quanto antes.
        </p>
      )}
      {t.status === "novo" && t.feeCents !== null && (
        <p className={t.chamou ? "tg2-fim is-ok" : "tg2-fim"}>{t.chamou ? "✓ Já tocou no botão para chamar no WhatsApp." : "Pagou, mas ainda não chamou no WhatsApp: mande você a primeira mensagem."}</p>
      )}
      {t.feeStatus === "devolver" && t.feeCents !== null && (
        <div className="tg2-aviso is-devolver">
          <AlertTriangle size={14} />
          <span>
            <b>Falta devolver {formatBRL(t.feeCents)}.</b> No Asaas, abra <b>Cobranças</b>, procure por <b>{t.nome}</b>, abra a cobrança do teste e toque em{" "}
            <b>Estornar</b>. Este aviso some sozinho depois.
          </span>
        </div>
      )}
      <dl className="tg2-dados">
        <div>
          <dt>WhatsApp</dt>
          <dd>{formatMsisdn(t.phone.replace(/^\+55/, ""))}</dd>
        </div>
        <div>
          <dt>E-mail</dt>
          <dd>{t.email}</dd>
        </div>
        <div>
          <dt>Plano</dt>
          <dd>{t.plano ?? "Ainda não sabe"}</dd>
        </div>
        {t.msisdn && (
          <div>
            <dt>Linha de teste</dt>
            <dd>{formatMsisdn(t.msisdn)}</dd>
          </div>
        )}
      </dl>
      {t.status === "em_teste" && resta && (
        <p className={`tg2-tempo ${resta.acabou ? "is-bad" : ""}`}>
          <Clock size={15} /> {resta.acabou ? `Teste ${resta.texto} — se não contratou, cancele a linha na Vivo e encerre aqui.` : `Testando · ${resta.texto} (termina ${quando(t.endsAt!)})`}
        </p>
      )}
      {(t.status === "convertido" || t.status === "encerrado") && (
        <p className={`tg2-fim ${t.status === "convertido" ? "is-ok" : ""}`}>
          {t.refazer ? "Pediu outra foto" : TRIAL_STATUS_LABEL[t.status]} {t.closedAt ? `em ${quando(t.closedAt)}` : ""}
          {t.quem ? ` · ${t.quem}` : ""}
          {t.feeStatus === "devolvido" ? " · taxa devolvida" : t.note ? ` · “${t.note}”` : ""}
        </p>
      )}
      <div className="tg2-linha">
        <a href={wa} target="_blank" rel="noopener noreferrer" className="tg2-btn is-wa">
          <MessageCircle size={15} /> Chamar no WhatsApp
        </a>
        {t.temImagem ? (
          veImagem ? (
            <a href={`/painel/teste-gratis/${t.id}/imagem`} target="_blank" rel="noopener noreferrer" className="tg2-btn">
              <ImageIcon size={15} /> {t.sim === "esim" ? "Ver print do *#06#" : "Ver foto do chip"}
            </a>
          ) : (
            <span className="tg2-sem">Imagem enviada (sua função não vê)</span>
          )
        ) : (
          <span className="tg2-sem">Ainda não mandou {t.sim === "esim" ? "o print do *#06#" : "a foto do chip"} — peça no WhatsApp</span>
        )}
      </div>
      {aberto && t.sim === "esim" && <p className="tg2-dica">O WhatsApp abre com o passo a passo pronto. Anexe a imagem do QR code na mesma conversa.</p>}
      {aberto && veImagem && (t.temNumeros || t.temImagem) && <NumerosTeste id={t.id} nome={t.nome} sim={t.sim} />}
      {(t.status === "novo" || t.status === "em_teste") && (
        <AcoesTeste id={t.id} status={t.status} taxa={t.feeStatus === "pago" && t.feeCents !== null && !t.contratou ? formatBRL(t.feeCents) : null} waOutraFoto={conversa(trialRetryText(t.nome, t.sim, linkPedido))} />
      )}
    </li>
  );
}

const ABAS: { chave: TrialAba; label: string }[] = [
  { chave: "novos", label: "Novos pedidos" },
  { chave: "testando", label: "Testando" },
  { chave: "finalizados", label: "Finalizados" },
];

/** Painel → Testes (D78): pedidos do site, liberar, virou cliente ou não. */
async function Content({ searchParams }: { searchParams: PageProps<"/painel/teste-gratis">["searchParams"] }) {
  const staff = await requireStaff(["owner", "admin", "ativador", "atendente"]);
  const sp = await searchParams;
  const aba = (ABAS.find((a) => a.chave === sp.aba)?.chave ?? "novos") as TrialAba;
  const [lista, c] = await Promise.all([listTrials(aba), trialCounts()]);
  const veImagem = ["owner", "admin", "ativador"].includes(staff.role);
  const finalizados30 = c.convertidos30 + c.encerrados30;
  const taxa = finalizados30 ? Math.round((c.convertidos30 / finalizados30) * 100) : null;
  const n: Record<TrialAba, number> = { novos: c.novos, testando: c.testando, finalizados: finalizados30 };
  return (
    <PanelShell staff={staff}>
      <div className="pn-head">
        <h1>Testes</h1>
        <p>
          Pedidos de teste de {TRIAL_HOURS} horas feitos no site. Chame no WhatsApp, libere a linha na Vivo (prometemos até 2 horas) e marque aqui
          “Liberei o teste”. Depois registre se virou cliente. O site já bloqueia quem tenta testar de novo (mesmo CPF, WhatsApp,
          e-mail, aparelho ou chip). Com taxa, o pedido só aparece aqui depois do Pix.
        </p>
      </div>
      <div className="tg2-cards">
        <div className="tg2-card">
          <small>Novos pedidos</small>
          <strong>{c.novos}</strong>
        </div>
        <div className="tg2-card">
          <small>Testando agora</small>
          <strong>{c.testando}</strong>
          {c.acabaram > 0 && <em>{c.acabaram} já passaram do tempo</em>}
        </div>
        <div className="tg2-card">
          <small>Viraram clientes (30 dias)</small>
          <strong>{c.convertidos30}</strong>
        </div>
        <div className="tg2-card">
          <small>Conversão (30 dias)</small>
          <strong>{taxa === null ? "—" : `${taxa}%`}</strong>
        </div>
        {c.semPix30 > 0 && (
          <div className="tg2-card">
            <small>Desistiram no Pix (30 dias)</small>
            <strong>{c.semPix30}</strong>
          </div>
        )}
      </div>
      {c.devolver > 0 && (
        <p className="tg2-aviso mt-3">
          <AlertTriangle size={14} /> {c.devolver === 1 ? "Há 1 taxa" : `Há ${c.devolver} taxas`} para devolver no Asaas. Veja em Finalizados.
        </p>
      )}
      <nav className="tg2-abas" aria-label="Situação">
        {ABAS.map((a) => (
          <Link key={a.chave} href={`/painel/teste-gratis?aba=${a.chave}`} className={a.chave === aba ? "is-on" : ""}>
            {a.label} <span>{n[a.chave]}</span>
          </Link>
        ))}
      </nav>
      {lista.length === 0 ? (
        <p className="tg2-vazio">{aba === "novos" ? "Nenhum pedido novo de teste. 🎉" : aba === "testando" ? "Ninguém testando agora." : "Nada finalizado ainda."}</p>
      ) : (
        <ul className="tg2-lista">
          {lista.map((t) => (
            <Pedido key={t.id} t={t} veImagem={veImagem} />
          ))}
        </ul>
      )}
    </PanelShell>
  );
}

export default function TesteGratisPainelPage({ searchParams }: PageProps<"/painel/teste-gratis">) {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}
