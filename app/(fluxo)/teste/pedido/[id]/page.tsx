import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Check, Clock, Cpu, QrCode, TriangleAlert } from "lucide-react";
import { formatBRL } from "@/lib/domain/money";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";
import { TESTE_CREDITO_DIAS } from "@/lib/domain/teste-oferta";
import { trialCallText } from "@/lib/domain/teste-gratis";
import { getTestePedido, numerosParaChamar } from "@/lib/server/teste-gratis";
import { whatsappLink } from "@/components/whatsapp";
import { LinhaPedido } from "../../../linha-pedido";
import { Pix } from "../../../pix";
import { BotaoChamar, EsperaPix } from "./espera";
import "../../teste-gratis.css";

export const metadata: Metadata = { title: "Seu teste", robots: { index: false } };

/** Pix da taxa e confirmação do pedido de teste (D96). Quem confirma é o Asaas, nunca esta tela. */
async function Conteudo({ params }: { params: PageProps<"/teste/pedido/[id]">["params"] }) {
  const { id } = await params;
  const t = await getTestePedido(id);
  if (!t) notFound();
  const valor = t.feeCents ? formatBRL(t.feeCents) : null;
  const esperando = t.status === "aguardando_pix";
  const aberto = t.status === "novo" || t.status === "em_teste";
  const wa = aberto ? whatsappLink(trialCallText(t.numero, Boolean(valor), t.sim, await numerosParaChamar(id))) : null;
  return (
    <div className="ck-card">
      <LinhaPedido texto={`Teste nº ${t.numero} · ${t.sim === "esim" ? "eSIM" : "Chip físico"}${valor ? ` · ${valor}` : ""}`} />
      {esperando && (
        <div>
          <p className="ck-kicker">Falta só o Pix</p>
          <h1 className="ck-title">Pague {valor} para liberar o teste</h1>
          <p className="ck-sub ac-sub-big">
            Uma vez só. Se contratar no Pix em até {TESTE_CREDITO_DIAS} dias depois do teste, com o mesmo CPF, o valor sai da 1ª mensalidade.
          </p>
          {t.paymentId ? (
            <Suspense fallback={<div className="pg-pix-wrap" style={{ minHeight: 320 }} />}>
              <Pix paymentId={t.paymentId} invoiceUrl={t.invoiceUrl} />
            </Suspense>
          ) : (
            <p className="pg-wait">
              <span className="pg-wait-dot" /> Preparando a cobrança…
            </p>
          )}
          <EsperaPix id={id} />
        </div>
      )}
      {aberto && (
        <div className="tg-ok">
          <span className="tg-ok-ic">
            <Check size={30} strokeWidth={3} />
          </span>
          <p className="ck-kicker">{valor ? "Pagamento confirmado ✓" : "Pedido recebido ✓"}</p>
          <h1 className="ck-title">Agora chame a gente no WhatsApp</h1>
          <p className="ck-sub">
            Toque no botão e mande a mensagem pronta. Assim já começamos a conversa e liberamos a sua linha em <b>até {TRIAL_ACTIVATION_HOURS} horas</b>.
          </p>
          {wa && <BotaoChamar id={id} href={wa} />}
          <ul className="tg-ok-lista">
            <li>
              <Clock size={18} />
              <span>
                Depois de liberada, você usa a linha por <b>{TRIAL_HOURS} horas</b>, de verdade, na rede Vivo.
              </span>
            </li>
            <li>
              {t.sim === "esim" ? <QrCode size={18} /> : <Cpu size={18} />}
              <span>
                {t.sim === "esim" ? "O QR Code do eSIM chega pelo WhatsApp. Deixe o celular no Wi-Fi para instalar." : "Deixe o chip à mão: avisamos no WhatsApp quando a linha estiver ativa nele."}
              </span>
            </li>
          </ul>
        </div>
      )}
      {!esperando && !aberto && (
        <div>
          <h1 className="ck-title">{t.status === "expirado" ? "Este pedido de teste venceu" : "Este teste já terminou"}</h1>
          {t.status === "expirado" ? (
            <p className="ck-alert">
              <TriangleAlert size={16} className="mr-1 inline" /> O Pix não foi pago no prazo. Nada foi cobrado: se quiser, peça de novo.
            </p>
          ) : t.feeStatus === "pago" ? (
            <p className="ck-sub">
              Gostou? Contrate no Pix em até {TESTE_CREDITO_DIAS} dias depois do teste, com o mesmo CPF, e os {valor} saem da 1ª mensalidade.
            </p>
          ) : t.feeStatus === "devolver" || t.feeStatus === "devolvido" ? (
            <p className="ck-sub">{t.feeStatus === "devolvido" ? `Devolvemos os ${valor} no Pix.` : `Não conseguimos liberar a linha. Vamos devolver os ${valor} no Pix.`}</p>
          ) : null}
          <Link href={t.status === "expirado" ? "/teste/pedir" : "/planos"} className="ck-btn">
            {t.status === "expirado" ? "Pedir de novo" : "Ver os planos"} <ArrowRight size={18} />
          </Link>
        </div>
      )}
      {valor && (
        <p className="ck-trust">
          <Building2 size={14} /> Gigachip Ltda · CNPJ 51.968.628/0001-16 · pagamentos pelo Asaas
        </p>
      )}
    </div>
  );
}

export default function TestePedidoPage({ params }: PageProps<"/teste/pedido/[id]">) {
  return (
    <div className="ck-page">
      <div className="container-site ck-grid is-single">
        <Suspense fallback={<div className="ck-card" style={{ minHeight: 520 }} />}>
          <Conteudo params={params} />
        </Suspense>
      </div>
    </div>
  );
}
