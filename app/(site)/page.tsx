import Link from "next/link";
import { Suspense } from "react";
import { Clock, Gift, Unlock } from "lucide-react";
import { BarraBeneficios } from "@/components/site/beneficios";
import { DepoimentosPalco } from "@/components/site/depoimentos-palco";
import { DesfoqueRodape } from "@/components/site/desfoque";
import { RolagemSuave } from "@/components/site/rolagem-suave";
import { Destaques } from "@/components/site/destaques";
import { IndiqueHome } from "@/components/site/indique-home";
import { SeTeste } from "@/components/site/se-teste";
import { TesteGratisHome } from "@/components/site/teste-home";
import "@/components/site/indique-home.css";
import "@/components/site/home-celular.css";
import "@/components/site/home-codigos.css";
import { AoEntrar } from "@/components/site/efeitos-home";
import { AntesDepois, ArcoUsos, BarraCompra, LuzMouse, TituloFaixa } from "@/components/site/efeitos-codigos";
import { FaqConversa } from "@/components/site/faq";
import { FinalCall } from "@/components/site/final-call";
import { SecaoPassos } from "@/components/site/passos";
import { Pilha } from "@/components/site/pilha";
import { TopoHome } from "@/components/site/topo-home";
import { PlanosChip, PlanosChipEspera } from "@/components/site/planos-chip";
import { whatsappLink } from "@/components/whatsapp";
import { formatBRL } from "@/lib/domain/money";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";
import { listActivePlans } from "@/lib/server/catalog";
import { listDepoimentos } from "@/lib/server/depoimentos";

/**
 * Página inicial — desenhada no Lovable (projeto screenshot-perfect) e aprovada pelos sócios.
 * Planos e preços vêm do cadastro; o resto é texto fixo.
 */

async function Planos() {
  const plans = await listActivePlans();
  return <PlanosChip plans={plans} />;
}

/** Depoimentos em vídeo (D74): some do site se a lista do painel estiver vazia. */
async function Depoimentos() {
  const lista = await listDepoimentos().catch(() => []);
  return lista.length ? <DepoimentosPalco lista={lista} /> : null;
}

async function BotaoFixo() {
  const plans = await listActivePlans();
  if (!plans.length) return null;
  return <BarraCompra preco={formatBRL(Math.min(...plans.map((p) => p.monthlyPriceCents)))} />;
}

export default function Home() {
  const whatsapp = whatsappLink("Olá! Quero tirar uma dúvida sobre os planos da Gigachip.");
  return (
    <div className="px">
      <LuzMouse />
      <RolagemSuave />
      <DesfoqueRodape />
      <Pilha primeira>
      <TopoHome
        vantagem={
          <SeTeste
            senao={
              <li>
                <Unlock size={22} aria-hidden="true" />
                <span>
                  <b>Sem fidelidade</b>
                  Cancele sem pagar multa
                </span>
              </li>
            }
          >
            {(t) => (
              <li>
                <Gift size={22} aria-hidden="true" />
                <span>
                  <b>{t.gratis ? `Teste ${TRIAL_HOURS}h de graça` : `Teste ${TRIAL_HOURS}h por ${t.preco}`}</b>
                  {t.gratis ? "Sem pagar nada e sem cartão" : "Contratou? Vira desconto"}
                </span>
              </li>
            )}
          </SeTeste>
        }
        botao={
          <SeTeste>
            {(t) => (
              <Link href="/#teste" className="px-cta-2">
                {t.gratis ? `Testar grátis por ${TRIAL_HOURS}h` : `Testar por ${t.preco}`}
              </Link>
            )}
          </SeTeste>
        }
      />

      <BarraBeneficios
        extra={
          <SeTeste>
            {(t) => (
              <span className="gc-carousel-chip">
                <span className="gc-carousel-icon" aria-hidden="true">
                  <Clock size={19} />
                </span>
                <span>{t.gratis ? `TESTE GRÁTIS POR ${TRIAL_HOURS}H` : `TESTE ${TRIAL_HOURS}H POR ${t.preco}`}</span>
              </span>
            )}
          </SeTeste>
        }
      />
      </Pilha>
      <Pilha>
        <AntesDepois />
      </Pilha>
      <Pilha id="como-funciona">
        <SecaoPassos />
      </Pilha>
      <Pilha>
        <ArcoUsos />
      </Pilha>

      <Pilha id="planos">
      <section className="section gc-plans-section t-light">
        <div className="container-site">
          <div className="text-center">
            <TituloFaixa
              linhas={["Mais internet por menos.", <span key="f" className="gc-text-gradient">Sem fidelidade.</span>]}
            />
            <p className="section-description">
              Todos com ligações ilimitadas, 100GB de bônus todo mês e linha na rede Vivo.
            </p>
          </div>
          <AoEntrar className="px-planos" limite={0.12}>
            <Suspense fallback={<PlanosChipEspera />}>
              <Planos />
            </Suspense>
          </AoEntrar>
        </div>
      </section>
      </Pilha>

      <SeTeste>
        {(t) => (
          <Pilha id="teste">
            <TesteGratisHome t={t} />
          </Pilha>
        )}
      </SeTeste>
      <Pilha id="depoimentos">
        <Suspense fallback={null}>
          <Depoimentos />
        </Suspense>
      </Pilha>
      <Pilha>
        <Destaques />
      </Pilha>
      <div id="indique-e-ganhe" className="cx-folha">
        <IndiqueHome />
      </div>

      <Pilha id="duvidas">
      <section className="section gc-faq-section">
        <div className="container-site">
          <div className="fq-cab">
            <TituloFaixa
              className="is-esq"
              linhas={["Pergunta que", <span key="d" className="gc-text-gradient">a gente responde.</span>]}
            />
            <Link href="/perguntas-frequentes">Ver todas as perguntas</Link>
          </div>
          <FaqConversa whatsapp={whatsapp} />
        </div>
      </section>

      </Pilha>
      <Pilha>
        <FinalCall />
      </Pilha>
      <Suspense fallback={null}>
        <BotaoFixo />
      </Suspense>
    </div>
  );
}
