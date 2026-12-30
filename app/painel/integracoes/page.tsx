import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck, CircleX, CreditCard, Database, FileSignature, FileSpreadsheet, Mail, MessageCircle, Phone, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { d4signBudget, d4signConfigured } from "@/lib/integrations/d4sign/client";
import { clicksignConfigured, clicksignMode } from "@/lib/integrations/clicksign/client";
import { CLICKSIGN_AUTH_LABEL } from "@/lib/integrations/clicksign/mapping";
import { getClicksignAuth } from "@/lib/server/contracts";
import { env } from "@/lib/server/env";
import { WHATSAPP_NUMBER } from "@/components/whatsapp";
import { formatWhatsapp } from "@/lib/contract/settings";
import { serviceAccountEmail, sheetsConfigured } from "@/lib/integrations/google/sheets";
import { getSheetConfig } from "@/lib/server/planilha";
import { pendingMigrations } from "@/lib/server/schema-check";
import { requireStaff } from "@/lib/server/staff-auth";
import { dbSpeed } from "@/lib/server/velocidade";
import { listSafesAction, testClicksignAction, testSheetAction, testWhatsAppAction } from "../actions";
import { whatsappConfigured } from "@/lib/integrations/whatsapp/client";
import { ActionButton } from "../forms";
import { ultimasRecusas, ultimoPagamentoCartao } from "@/lib/server/cartao";
import { formatBRL } from "@/lib/domain/money";
import { webhookHealth } from "@/lib/server/payments";
import { PanelShell, PanelLoading } from "../shell";
import "./integracoes.css";

export const metadata: Metadata = { title: "Integrações" };

type Item = { label: string; ok: boolean; hint?: string };

/** Mostra só se a chave existe — o valor nunca aparece na tela. */
function Servico({ icon: Icon, nome, para, itens, extra, children, modo, ajuda, tone = "blue" }: {
  icon: LucideIcon; nome: string; para: string; itens: Item[]; extra?: React.ReactNode; children?: React.ReactNode;
  modo?: { label: string; tone: string }; ajuda?: React.ReactNode; tone?: "blue" | "green" | "violet" | "amber" | "teal";
}) {
  const tudo = itens.every((i) => i.ok);
  const faltam = itens.filter((i) => !i.ok).length;
  return (
    <section className={`ig2-card ${tudo ? "is-ok" : "is-bad"}`}>
      <header>
        <span className={`ig2-icon is-${tone}`}><Icon size={20} /></span>
        <div>
          <h2>{nome}</h2>
          <p>{para}</p>
        </div>
      </header>
      <div className="ig2-status">
        <span className={`ig2-pill ${tudo ? "is-ok" : "is-bad"}`}>
          {tudo ? <CircleCheck size={14} /> : <CircleX size={14} />} {tudo ? "Configurado" : `Falta ${faltam === 1 ? "1 item" : `${faltam} itens`}`}
        </span>
        {modo && <span className={`ig2-pill is-${modo.tone}`}>{modo.label}</span>}
      </div>
      <ul className="ig2-items">
        {itens.map((i) => (
          <li key={i.label} className={i.ok ? "is-ok" : "is-bad"}>
            {i.ok ? <CircleCheck size={15} /> : <CircleX size={15} />}
            <span>{i.label}</span>
          </li>
        ))}
      </ul>
      {extra}
      {children && <div className="ig2-actions">{children}</div>}
      <details className="ig2-help">
        <summary>Como configurar</summary>
        <div>
          <p>
            Variáveis na Vercel:{" "}
            {itens.filter((i) => i.hint).map((i, k) => (
              <span key={i.label}>{k > 0 && ", "}<code>{i.hint}</code></span>
            ))}
          </p>
          {ajuda}
        </div>
      </details>
    </section>
  );
}

async function Content() {
  const staff = await requireStaff(["owner"]);
  const e = env();
  const configured = d4signConfigured();
  const budget = configured ? await d4signBudget() : null;
  const robot = serviceAccountEmail();
  const [sheet, migrations, clickAuth, vel, avisos, avisosMp, cartaoPago, recusas] = await Promise.all([
    getSheetConfig(),
    pendingMigrations(),
    getClicksignAuth().catch(() => null),
    dbSpeed().catch(() => null),
    webhookHealth("asaas").catch(() => null),
    webhookHealth("mercadopago").catch(() => null),
    ultimoPagamentoCartao().catch(() => null),
    ultimasRecusas().catch(() => []),
  ]);
  const clickOn = clicksignConfigured();
  const webhookClicksign = `${e.APP_URL.replace(/\/$/, "")}/api/webhooks/clicksign`;
  const webhookWhatsApp = `${e.APP_URL.replace(/\/$/, "")}/api/webhooks/whatsapp`;
  const asaasHost = (() => {
    try {
      return new URL(e.ASAAS_API_URL).hostname;
    } catch {
      return "";
    }
  })();
  const asaasModo =
    ["api.asaas.com", "www.asaas.com"].includes(asaasHost) ? { label: "Produção — cobranças reais", tone: "green" }
    : /sandbox/i.test(asaasHost) ? { label: "Modo de teste (sandbox) — nenhuma cobrança é real", tone: "amber" }
    : { label: "Servidor de teste — nenhuma cobrança é real", tone: "amber" };
  const whats = WHATSAPP_NUMBER;
  // Resumo do topo: cada serviço está configurado se todas as chaves dele existem
  const servicos = [
    Boolean(e.ASAAS_API_KEY && e.ASAAS_WEBHOOK_TOKEN),
    Boolean(e.MERCADOPAGO_ACCESS_TOKEN && e.MERCADOPAGO_PUBLIC_KEY && e.MERCADOPAGO_WEBHOOK_SECRET),
    Boolean(clickOn && e.CLICKSIGN_WEBHOOK_SECRET),
    Boolean(e.WHATSAPP_ACCESS_TOKEN && e.WHATSAPP_PHONE_NUMBER_ID && e.WHATSAPP_WABA_ID && e.WHATSAPP_APP_SECRET && e.WHATSAPP_VERIFY_TOKEN),
    Boolean(configured && e.D4SIGN_SAFE_UUID && e.D4SIGN_WEBHOOK_SECRET),
    Boolean(sheetsConfigured() && sheet),
    Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    Boolean(whats),
  ];
  const okCount = servicos.filter(Boolean).length;

  return (
    <PanelShell staff={staff}>
      <div className="ig2">
      <div className="pn-head">
        <h1>Integrações</h1>
        <p>Os serviços que o sistema usa. As chaves ficam guardadas na Vercel: aqui só aparece se elas existem, nunca o valor.</p>
      </div>

      <div className={`ig2-sum ${okCount === servicos.length && migrations.length === 0 ? "is-ok" : "is-bad"}`}>
        <span className="ig2-sum-ic">{okCount === servicos.length && migrations.length === 0 ? <ShieldCheck size={22} /> : <TriangleAlert size={22} />}</span>
        <p>
          <strong>
            {okCount} de {servicos.length} serviços configurados
          </strong>
          <small>“Configurado” = as chaves estão na Vercel. Para conferir se funcionam de verdade, use os botões de teste de cada serviço.</small>
        </p>
        <span className={`ig2-pill ${migrations.length ? "is-bad" : "is-ok"}`}>
          <Database size={14} /> {migrations.length ? `${migrations.length} migração pendente` : "Banco atualizado"}
        </span>
      </div>

      {vel && (
        <section className={`ig2-vel ${vel.consultaMs > 30 || !vel.mesmaCidade ? "is-bad" : "is-ok"}`}>
          <strong>Velocidade do banco</strong>
          <span>Servidor: {vel.servidor}</span>
          <span>Banco: {vel.banco}</span>
          <span>Cada consulta: {vel.consultaMs} ms</span>
          <span>Conexão nova: {vel.conexaoNovaMs === null ? "falhou" : `${vel.conexaoNovaMs} ms`}</span>
          <small>
            {vel.mesmaCidade || vel.servidor.startsWith("local")
              ? vel.consultaMs > 30
                ? "O banco está respondendo devagar."
                : "Servidor e banco perto um do outro — tudo certo."
              : "Servidor e banco estão em lugares diferentes: cada consulta atravessa essa distância. Mande um print disso para o Claude."}
          </small>
        </section>
      )}

      {migrations.length > 0 ? (
        <section className="ln-alert ig-db" role="alert">
          <p className="ln-alert-title">
            <TriangleAlert size={18} /> Migração pendente no banco
          </p>
          <p className="mt-1 text-sm">
            Partes do sistema vão falhar até isso ser aplicado (ex.: a escrita na planilha fica “na fila”). Abra o{" "}
            <strong>Supabase → SQL Editor</strong>, cole o conteúdo de cada arquivo abaixo, <strong>na ordem</strong>, clique em Run e
            recarregue esta página.
          </p>
          <ul>
            {migrations.map((m) => (
              <li key={m.file}>
                <p>
                  <code className="select-all font-semibold">supabase/migrations/{m.file}</code>
                  <span>Falta: {m.missing.join(", ")}</span>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="ig2-grid">
        <Servico
          icon={CreditCard}
          tone="blue"
          nome="Asaas"
          para="Pagamentos por PIX e cobranças mensais"
          modo={asaasModo}
          itens={[
            { label: "Chave da API", ok: Boolean(e.ASAAS_API_KEY), hint: "ASAAS_API_KEY" },
            { label: "Senha do aviso de pagamento (webhook)", ok: Boolean(e.ASAAS_WEBHOOK_TOKEN), hint: "ASAAS_WEBHOOK_TOKEN" },
          ]}
          extra={avisos ? (
            <p className="text-sm">
              Último aviso recebido do Asaas:{" "}
              <b>{avisos.last ? avisos.last.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "nenhum"}</b>.
              {avisos.problems > 0 && ` ${avisos.problems} com problema nos últimos 7 dias. O mais recente: ${avisos.lastProblem}.`}{" "}
              Se faz tempo e houve pagamento depois, veja no Asaas, em Integrações → Webhooks, se a fila está pausada.
            </p>
          ) : null}
        />

        <Servico
          icon={CreditCard}
          tone="teal"
          nome="Mercado Pago"
          para="Cartão de crédito com cobrança automática todo mês"
          itens={[
            { label: "Access Token (chave secreta)", ok: Boolean(e.MERCADOPAGO_ACCESS_TOKEN), hint: "MERCADOPAGO_ACCESS_TOKEN" },
            { label: "Public Key (formulário do cartão)", ok: Boolean(e.MERCADOPAGO_PUBLIC_KEY), hint: "MERCADOPAGO_PUBLIC_KEY" },
            { label: "Assinatura secreta do aviso (webhook)", ok: Boolean(e.MERCADOPAGO_WEBHOOK_SECRET), hint: "MERCADOPAGO_WEBHOOK_SECRET" },
          ]}
          extra={
            <p className="text-sm">
              {cartaoPago && (
                <>
                  Último pagamento no cartão: {formatBRL(cartaoPago.bruto)}
                  {cartaoPago.liquido != null && <>, você recebe <b>{formatBRL(cartaoPago.liquido)}</b></>}
                  {cartaoPago.libera_em && <>, liberado em <b>{cartaoPago.libera_em.split("-").reverse().join("/")}</b></>}.{" "}
                </>
              )}
              Último aviso recebido:{" "}
              <b>{avisosMp?.last ? avisosMp.last.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "nenhum"}</b>.
              {avisosMp && avisosMp.problems > 0 && ` ${avisosMp.problems} com problema nos últimos 7 dias. O mais recente: ${avisosMp.lastProblem}`}
              {recusas.length > 0 && (
                <>
                  <br />
                  <b>Cartões que não passaram (7 dias):</b>
                  {recusas.map((r) => (
                    <span key={r.quando.getTime()} className="mt-1 block">
                      <a href={`/painel/pedidos/${r.order_id}`} className="underline">Pedido {r.code}</a>,{" "}
                      {r.quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}: {r.motivo}{" "}
                      <small className="break-words opacity-70">({r.detail || "sem código"})</small>
                    </span>
                  ))}
                </>
              )}
            </p>
          }
          ajuda={
            <div className="ig-robot">
              <span>
                Em mercadopago.com.br/developers → <b>Suas integrações</b>, crie uma aplicação do tipo <b>Assinaturas</b>. Em{" "}
                <b>Credenciais de produção</b> estão a Public Key e o Access Token. Em <b>Webhooks → Configurar notificações</b>, modo
                produção, cole o endereço abaixo, marque <b>Pagamentos</b> e <b>Planos e assinaturas</b> e salve: aparece a assinatura
                secreta. Coloque as três na Vercel e ligue o cartão em Configurações. Endereço do webhook:
              </span>
              <code className="select-all">{`${e.APP_URL.replace(/\/$/, "")}/api/webhooks/mercadopago`}</code>
            </div>
          }
        />

        <Servico
          icon={FileSignature}
          tone="violet"
          nome="Clicksign"
          para="Contratos novos: assinatura no e-mail, com documento e rosto"
          modo={
            !clickOn ? undefined
            : clicksignMode() === "producao" ? { label: "Produção — contratos válidos", tone: "green" }
            : clicksignMode() === "sandbox" ? { label: "Modo de teste (sandbox) — contratos sem valor jurídico", tone: "amber" }
            : { label: "Servidor de teste — contratos sem valor jurídico", tone: "amber" }
          }
          itens={[
            { label: "Chave da API (access token)", ok: clickOn, hint: "CLICKSIGN_ACCESS_TOKEN" },
            { label: "Senha do aviso de assinatura (HMAC do webhook)", ok: Boolean(e.CLICKSIGN_WEBHOOK_SECRET), hint: "CLICKSIGN_WEBHOOK_SECRET" },
          ]}
          extra={clickAuth && <p className="ig2-note">Identificação do cliente: <b>{CLICKSIGN_AUTH_LABEL[clickAuth]}</b> (muda em Configurações)</p>}
          ajuda={
            <div className="ig-robot">
              <span>
                Na Clicksign: <b>Configurações → API → Adicionar Webhook</b> com este endereço e os eventos <b>sign</b>,{" "}
                <b>auto_close</b>, <b>document_closed</b>, <b>cancel</b> e <b>refusal</b>. Depois copie o “HMAC SHA256 Secret” para a
                Vercel na variável CLICKSIGN_WEBHOOK_SECRET. Endereço do webhook:
              </span>
              <code className="select-all">{webhookClicksign}</code>
            </div>
          }
        >
          {clickOn && <ActionButton action={testClicksignAction} label="Testar Clicksign" />}
        </Servico>

        <Servico
          icon={MessageCircle}
          tone="green"
          nome="WhatsApp oficial (Meta)"
          para="Caixa de conversas no painel e, depois, os funis automáticos"
          itens={[
            { label: "Token permanente", ok: Boolean(e.WHATSAPP_ACCESS_TOKEN), hint: "WHATSAPP_ACCESS_TOKEN" },
            { label: "ID do número de telefone", ok: Boolean(e.WHATSAPP_PHONE_NUMBER_ID), hint: "WHATSAPP_PHONE_NUMBER_ID" },
            { label: "ID da conta do WhatsApp Business (modelos)", ok: Boolean(e.WHATSAPP_WABA_ID), hint: "WHATSAPP_WABA_ID" },
            { label: "Chave secreta do app (confere os avisos)", ok: Boolean(e.WHATSAPP_APP_SECRET), hint: "WHATSAPP_APP_SECRET" },
            { label: "Senha de verificação do webhook", ok: Boolean(e.WHATSAPP_VERIFY_TOKEN), hint: "WHATSAPP_VERIFY_TOKEN" },
          ]}
          ajuda={
            <div className="ig-robot">
              <span>
                No app da Meta: <b>WhatsApp → Configuração → Webhook</b>. URL de retorno de chamada (endereço abaixo) e o mesmo
                “token de verificação” que você colocou em WHATSAPP_VERIFY_TOKEN. Depois, em <b>Campos do webhook</b>, assine{" "}
                <b>messages</b>. Endereço do webhook:
              </span>
              <code className="select-all">{webhookWhatsApp}</code>
            </div>
          }
        >
          {whatsappConfigured() && <ActionButton action={testWhatsAppAction} label="Testar WhatsApp" />}
        </Servico>

        <Servico
          icon={FileSignature}
          tone="amber"
          nome="D4Sign (contratos antigos)"
          para={clickOn ? "Só termina os contratos que já foram enviados por ela" : "Contrato no e-mail, com documento e selfie"}
          itens={[
            { label: "Chaves", ok: configured, hint: "D4SIGN_TOKEN_API e D4SIGN_CRYPT_KEY" },
            { label: "Cofre dos contratos", ok: Boolean(e.D4SIGN_SAFE_UUID), hint: "D4SIGN_SAFE_UUID" },
            { label: "Senha do aviso de assinatura", ok: Boolean(e.D4SIGN_WEBHOOK_SECRET), hint: "D4SIGN_WEBHOOK_SECRET" },
          ]}
          extra={
            budget !== null && (
              <div className="ig-meter">
                <span>Chamadas livres na última hora</span>
                <b>{budget} de {e.D4SIGN_RATE_LIMIT_PER_HOUR}</b>
                <i><em style={{ width: `${Math.min(100, (budget / e.D4SIGN_RATE_LIMIT_PER_HOUR) * 100)}%` }} /></i>
              </div>
            )
          }
        >
          {configured && (
            <>
              <p className="ig-help">Descobre o código do cofre onde os contratos são criados. Gasta 1 chamada da D4Sign.</p>
              <ActionButton action={listSafesAction} label="Listar meus cofres" />
            </>
          )}
        </Servico>

        <Servico
          icon={FileSpreadsheet}
          tone="green"
          nome="Google Planilhas"
          para="Planilha do gestor: lê os números e escreve as vendas"
          itens={[
            { label: "Usuário robô", ok: sheetsConfigured(), hint: "GOOGLE_SERVICE_ACCOUNT_JSON" },
            { label: "Link da planilha", ok: Boolean(sheet), hint: "em Configurações" },
          ]}
          extra={
            robot && (
              <div className="ig-robot">
                <span>Compartilhe a planilha com este e-mail como <b>Editor</b>:</span>
                <code className="select-all">{robot}</code>
              </div>
            )
          }
        >
          {sheetsConfigured() && sheet && (
            <>
              <p className="ig-help">Confere se o robô abre a planilha e quais colunas achou. Só lê; não altera nada.</p>
              <ActionButton action={testSheetAction} label="Testar planilha" />
            </>
          )}
        </Servico>

        <Servico
          icon={Mail}
          tone="teal"
          nome="E-mails (Resend)"
          para="Confirmação de compra, link de ativação e recuperação de senha"
          itens={[
            { label: "Chave do Resend", ok: Boolean(process.env.RESEND_API_KEY), hint: "RESEND_API_KEY" },
            { label: "Remetente", ok: Boolean(process.env.EMAIL_FROM), hint: process.env.EMAIL_FROM ? process.env.EMAIL_FROM : "EMAIL_FROM" },
          ]}
        />

        <Servico
          icon={Phone}
          tone="teal"
          nome="WhatsApp do site"
          para="Botão do cliente para pedir a ativação e atendimento no contrato"
          itens={[{ label: "Número de atendimento", ok: Boolean(whats), hint: whats ? `+55 ${formatWhatsapp(whats) ?? whats}` : "NEXT_PUBLIC_WHATSAPP_NUMBER" }]}
        />
      </div>
      </div>
    </PanelShell>
  );
}

export default function IntegracoesPage() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <Content />
    </Suspense>
  );
}
