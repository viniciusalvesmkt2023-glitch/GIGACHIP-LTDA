import type { Metadata } from "next";
import { Suspense } from "react";
import { configPageSettings } from "@/lib/server/planilha";
import { listDepoimentos } from "@/lib/server/depoimentos";
import { getAlertEmail } from "@/lib/server/avisos";
import { emailConfigured } from "@/lib/server/email";
import { effectiveTemplates } from "@/lib/domain/planilha-modelos";
import { requireStaff } from "@/lib/server/staff-auth";
import { getClicksignAuth } from "@/lib/server/contracts";
import { CLICKSIGN_AUTH_LABEL } from "@/lib/integrations/clicksign/mapping";
import { formatBRL } from "@/lib/domain/money";
import { precoCartaoCents } from "@/lib/domain/preco-cartao";
import { mercadoPagoConfigured } from "@/lib/integrations/mercadopago/client";
import { getConfigCartao } from "@/lib/server/cartao";
import { TESTE_CREDITO_DIAS } from "@/lib/domain/teste-oferta";
import { ofertaTeste } from "@/lib/server/teste-site";
import { listActivePlans } from "@/lib/server/catalog";
import { setCartaoAction, setClicksignAuthAction, setAlertEmailAction, setColumnNamesAction, setCostAction, setDepoimentosAction, testAlertEmailAction, setMinOverdueAction, setSheetConfigAction, setSheetRulesAction, setTemplatesAction, setTesteSiteAction } from "../actions";
import { AlertEmailForm, CartaoForm, ClicksignAuthForm, CostForm, MinOverdueForm, SheetConfigForm, TesteSiteForm } from "../forms";
import { Card, PanelShell, PanelLoading } from "../shell";
import { SheetRulesEditor } from "./regras-planilha";
import { ColumnNamesForm } from "./nomes-colunas";
import { TemplatesForm } from "./modelos-planilha";
import { DepoimentosEditor } from "./depoimentos";

export const metadata: Metadata = { title: "Configurações" };

async function Content() {
  const staff = await requireStaff(["owner"]);
  const [{ costCents: cost, minOverdueCents, sheet, rules, names, templates }, clickAuth, depoimentos] = await Promise.all([
    configPageSettings(),
    getClicksignAuth(),
    listDepoimentos(),
  ]);
  const [alertEmail, cartao, planos, teste] = await Promise.all([getAlertEmail(), getConfigCartao(), listActivePlans(), ofertaTeste()]);
  return (
    <PanelShell staff={staff}>
      <div className="pn-head">
        <h1>Configurações</h1>
        <p>Só o dono vê esta página.</p>
      </div>
      <Card title="Avisos por e-mail" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          Para onde o sistema manda avisos — por enquanto, quando um cliente pede o <b>Pix da indicação</b>. O e-mail não leva chave
          Pix nem documentos: só o nome, o valor e o link do painel.
          {!emailConfigured() && " ⚠️ O envio de e-mails ainda não está configurado na Vercel (Resend); os avisos só saem depois disso."}
        </p>
        <AlertEmailForm action={setAlertEmailAction} testAction={testAlertEmailAction} current={alertEmail ?? ""} />
      </Card>
      <Card title="Cartão de crédito no site" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          O cartão é cobrado todo mês pelo <b>Mercado Pago</b>; o Pix continua no Asaas. O valor a mais cobre a taxa e aparece para o
          cliente <b>antes</b> da compra, ao lado do preço no Pix. Mudar aqui vale só para as próximas compras.
          {!mercadoPagoConfigured() && " ⚠️ As chaves do Mercado Pago ainda não estão na Vercel: veja como configurar em Integrações."}
        </p>
        <CartaoForm
          action={setCartaoAction}
          ligado={cartao.ligado}
          acrescimo={String(cartao.acrescimo).replace(".", ",")}
          pode={mercadoPagoConfigured()}
          exemplos={`Com ${String(cartao.acrescimo).replace(".", ",")}%: ${planos.map((p) => `${p.dataTotalGb} GB ${formatBRL(precoCartaoCents(p.monthlyPriceCents, cartao.acrescimo))} (Pix ${formatBRL(p.monthlyPriceCents)})`).join(" · ")}`}
        />
      </Card>
      <Card title="Teste da linha no site" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          A pessoa paga essa taxa no <b>Pix</b> e só depois o pedido chega para você. Se ela contratar no Pix em até {TESTE_CREDITO_DIAS} dias
          depois do teste, com o mesmo CPF, o valor sai sozinho da 1ª mensalidade. Coloque 0 para deixar grátis. Desmarcado, o teste some
          do site; os pedidos que já chegaram continuam em <b>Testes</b>, no menu do painel.
        </p>
        <TesteSiteForm action={setTesteSiteAction} ligado={teste.ligado} valor={(teste.valorCents / 100).toFixed(2).replace(".", ",")} />
      </Card>
      <Card title="Depoimentos em vídeo (site)" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          Suba o vídeo no YouTube como <b>Shorts</b> ou <b>Não listado</b>, copie o link e cole aqui. Eles aparecem na página
          inicial, nesta ordem, logo depois dos planos. O nome do cliente não aparece no site. O vídeo só carrega quando o visitante toca para assistir.
        </p>
        <DepoimentosEditor action={setDepoimentosAction} initial={depoimentos} />
      </Card>
      <Card title="Valor do gestor" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          Valor pago ao gestor por linha (coluna “Valor” da planilha). Usado como padrão nas próximas ativações — as linhas já
          ativadas mantêm o valor da época.
        </p>
        <CostForm action={setCostAction} current={(cost / 100).toFixed(2).replace(".", ",")} />
      </Card>
      <Card title="Inadimplência: valor mínimo da cobrança" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          O Asaas também tem cobranças de outros produtos. Na tela Inadimplência (e nos contadores do menu) só entram cobranças a
          partir deste valor, que são as de linha. Use 0,00 para considerar todas.
        </p>
        <MinOverdueForm action={setMinOverdueAction} current={(minOverdueCents / 100).toFixed(2).replace(".", ",")} />
      </Card>
      <Card title="Contrato: como o cliente se identifica (Clicksign)" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          Na hora de assinar, a Clicksign pede um código no e-mail e mais a identificação abaixo. Com a biometria facial, contrato
          assinado = identidade aprovada sozinha. Com selfie + documento, a equipe confere e aprova no pedido. Vale para os próximos
          contratos.
        </p>
        <ClicksignAuthForm
          action={setClicksignAuthAction}
          current={clickAuth}
          options={Object.entries(CLICKSIGN_AUTH_LABEL).map(([value, label]) => ({ value, label }))}
        />
      </Card>
      <Card title="Planilha do gestor (Google Planilhas)" className="mt-4">
        <p className="mb-3 text-sm text-muted">
          O sistema lê os números que o gestor coloca na planilha e, ao ativar ou bloquear uma linha, preenche a linha do número
          (Cliente, ICCID, Smart-Dados, Ativação, Venda final, Valor e Vencimento) e aplica as regras abaixo. A coluna Número
          nunca é alterada.
        </p>
        <SheetConfigForm
          action={setSheetConfigAction}
          url={sheet ? `https://docs.google.com/spreadsheets/d/${sheet.spreadsheetId}/edit` : ""}
          tab={sheet?.tab ?? ""}
        />
      </Card>
      <Card title="Nomes das colunas da planilha" className="mt-4">
        <p className="mb-4 text-sm text-muted">
          O sistema acha cada coluna pelo nome do cabeçalho. Se o gestor mudar um nome (ex.: <b>ICCID</b> virou <b>CD</b>),
          escreva aqui o nome novo e a planilha continua funcionando. Em branco = o sistema reconhece sozinho pelos nomes de
          sempre. Se a coluna tiver nomes diferentes em abas diferentes, separe com “;”. Depois de salvar, confira em
          Integrações → “Testar planilha”.
        </p>
        <ColumnNamesForm action={setColumnNamesAction} initial={names} />
      </Card>
      <Card title="O que escrever em cada coluna (na ativação)" className="mt-4">
        <p className="mb-4 text-sm text-muted">
          Monte o texto de cada coluna com as <b>etiquetas</b> (clique nelas) e o seu próprio texto. Ex.: na coluna Cliente,{" "}
          <b>[Nome do cliente] - pedido [Número do pedido]</b> fica “Beatriz Rocha - pedido 8”. Deixe em branco para o sistema
          não escrever naquela coluna (menos Cliente, que precisa do nome). A prévia embaixo de cada campo mostra como fica.
        </p>
        <TemplatesForm action={setTemplatesAction} initial={effectiveTemplates(templates)} />
      </Card>
      <Card title="Regras da planilha" className="mt-4">
        <p className="mb-4 text-sm text-muted">
          O que muda na planilha em cada momento. Ex.: ao ativar, a coluna <b>Gestor</b> passa para <b>Gestor Ativo</b>. Se o
          gestor pedir outro texto (ex.: só <b>Ativo</b>) ou outra cor, é só mudar aqui. O nome da coluna tem que ser igual ao
          cabeçalho da planilha (maiúsculas e acentos não importam). O texto também aceita as etiquetas acima (ex.:{" "}
          <b>Ativo desde [Data de ativação]</b>). Para conferir, use “Testar planilha” em Integrações.
        </p>
        <SheetRulesEditor action={setSheetRulesAction} initial={rules} />
      </Card>
    </PanelShell>
  );
}

export default function ConfiguracoesPage() {
  return <Suspense fallback={<PanelLoading />}><Content /></Suspense>;
}
