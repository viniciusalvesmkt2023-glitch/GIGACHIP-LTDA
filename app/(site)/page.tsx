import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, BadgeCheck, Tag, Unlock } from "lucide-react";
import { BarraBeneficios } from "@/components/site/beneficios";
import { DepoimentosPalco } from "@/components/site/depoimentos-palco";
import { Destaques } from "@/components/site/destaques";
import { IndiqueHome } from "@/components/site/indique-home";
import { TesteGratisHome } from "@/components/site/teste-home";
import "@/components/site/indique-home.css";
import "@/components/site/home-celular.css";
import "@/components/site/home-codigos.css";
import { AoEntrar, Inclina } from "@/components/site/efeitos-home";
import { AntesDepois, ArcoUsos, BarraCompra, GradeCursor, LuzMouse, TextoTroca, TituloFaixa } from "@/components/site/efeitos-codigos";
import { FaqContato, FaqList } from "@/components/site/faq";
import { FinalCall } from "@/components/site/final-call";
import { SecaoPassos } from "@/components/site/passos";
import { PhoneHero } from "@/components/site/phone-hero";
import { Pilha } from "@/components/site/pilha";
import { PlanosChip, PlanosChipEspera } from "@/components/site/planos-chip";
import { whatsappLink } from "@/components/whatsapp";
import { formatBRL } from "@/lib/domain/money";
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

async function APartirDe() {
  const plans = await listActivePlans();
  const menor = plans.length ? Math.min(...plans.map((p) => p.monthlyPriceCents)) : null;
  if (menor === null) return null;
  return (
    <span>
      <Tag size={14} /> A partir de <strong>{formatBRL(menor)}/mês</strong>
    </span>
  );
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
      <Pilha primeira>
      <section className="hero-section">
        <GradeCursor />
        <span className="px-ondas px-hero-ondas" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </span>
        <Inclina className="container-site hero-content" forca={10}>
          <div className="hero-copy">
            <div className="hero-eyebrow">
              <span className="status-dot" aria-hidden="true" />
              <strong>+800 linhas vendidas</strong> na rede Vivo
            </div>
            <h1 className="hero-title">
              <span className="px-sobe">Use sem medo.</span>{" "}
              <span className="highlight px-sobe"><span className="cx-grad">Sua internet não acaba no meio</span>{" "}
                <TextoTroca opcoes={["do mês.", "do filme.", "da live.", "do jogo.", "da aula."]} />
              </span>
            </h1>
            <p className="hero-description">
              Linha Vivo com até 400GB, ligações ilimitadas e zero fidelidade. Sem consulta ao SPC/Serasa e sem sair de
              casa: você contrata pelo celular em poucos minutos.
            </p>
            <div className="hero-actions">
              <Link href="/#planos" className="gc-hero-cta">
                <span className="gc-hero-cta-text">
                  Escolher meu plano
                  <span className="gc-hero-cta-arrow" aria-hidden="true">
                    <ArrowRight size={20} />
                  </span>
                </span>
              </Link>
              <Link href="/#teste" className="px-cta-2">
                Testar grátis por 24h
              </Link>
            </div>
            <div className="hero-seals">
              <span>
                <Unlock size={14} /> Sem fidelidade
              </span>
              <span>
                <BadgeCheck size={14} /> Sem consulta SPC/Serasa
              </span>
              <Suspense fallback={null}>
                <APartirDe />
              </Suspense>
            </div>
          </div>
          <div className="px-palco" data-inclina>
            <span className="cx-orbita" aria-hidden="true">
              <i />
              <i />
            </span>
            <span className="px-disco" aria-hidden="true" />
            <PhoneHero />
          </div>
        </Inclina>
      </section>

      <BarraBeneficios />
      </Pilha>
      <div className="cx-folha">
        <AntesDepois />
      </div>
      <Pilha id="como-funciona" primeira>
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

      <Pilha id="teste">
        <TesteGratisHome />
      </Pilha>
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

      <Pilha id="duvidas" primeira>
      <section className="section gc-faq-section">
        <div className="container-site faq-grid">
          <div className="gc-faq-side">
            <TituloFaixa
              className="is-esq"
              linhas={["Ficou com", <span key="d" className="gc-text-gradient">alguma dúvida?</span>]}
            />
            <p className="section-description">Sem letras miúdas. Veja o que você precisa saber antes de contratar.</p>
            <Link href="/perguntas-frequentes" className="gc-faq-all">
              Ver todas as perguntas →
            </Link>
            <FaqContato whatsapp={whatsapp} />
          </div>
          <FaqList />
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
