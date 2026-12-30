import type { Metadata } from "next";
import { SoComTeste } from "@/components/site/se-teste";
import Link from "next/link";
import { AlertTriangle, ArrowRight, BadgeCheck, Clock, Cpu, FileText, Gift, MessageCircle, Plus, QrCode, Smartphone } from "lucide-react";
import { TesteComoEnviar } from "@/components/site/teste-como-enviar";
import { TesteRelogio } from "@/components/site/teste-relogio";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import "@/components/site/indique-home.css";
import "@/components/site/teste-relogio.css";
import "../indique/indique.css";

export const metadata: Metadata = {
  title: `Teste grátis por ${TRIAL_HOURS} horas`,
  description: `Experimente a linha Gigachip na rede Vivo por ${TRIAL_HOURS} horas, sem pagar nada, antes de contratar.`,
};

const PASSOS = [
  { Icon: FileText, titulo: "Peça o teste", texto: "Preencha nome, WhatsApp e e-mail e escolha eSIM ou chip físico." },
  { Icon: Smartphone, titulo: "Envie o ID ou a foto do chip", texto: "No eSIM, um print da tela do *#06#. No chip físico, a foto do verso da embalagem." },
  { Icon: MessageCircle, titulo: `Liberamos em até ${TRIAL_ACTIVATION_HOURS} horas`, texto: "A ativação é feita à mão pela nossa equipe. Chamamos você no WhatsApp." },
  { Icon: Gift, titulo: `Use por ${TRIAL_HOURS} horas`, texto: "Internet e ligações de verdade, na rede Vivo. Gostou? É só contratar." },
];

const REGRAS = [
  { q: "É grátis mesmo?", a: "Sim. Você não paga nada e não precisa informar cartão para testar." },
  {
    q: "Quanto tempo leva para liberar?",
    a: `A ativação do teste é feita manualmente pela nossa equipe e leva até ${TRIAL_ACTIVATION_HOURS} horas depois que você envia o pedido. Avisamos no WhatsApp.`,
  },
  { q: `E depois das ${TRIAL_HOURS} horas?`, a: "A linha de teste é desligada. Se você gostou, é só contratar pelo site e seguimos com a sua linha." },
  {
    q: "Como sei se meu celular tem eSIM?",
    a: "Digite *#06# no aplicativo de ligações. Se aparecer um número chamado EID, seu celular tem eSIM. Se não aparecer, escolha o chip físico.",
  },
  {
    q: "O que acontece com o chip físico se eu não contratar?",
    a: "Depois do teste, se você não contratar, aquele chip fica inutilizável e não dá para usar de novo. Por isso, se o seu celular tiver eSIM, prefira o eSIM.",
  },
  { q: "Posso testar mais de uma vez?", a: "O teste grátis é um por pessoa." },
];

/** Página do teste grátis (D78). */
export default function TesteGratisInfoPage() {
  return (
    <SoComTeste>
      <section className="ind-topo">
        <div className="container-site ind-topo-grid">
          <div>
            <span className="ih-pill ih-pill-claro">
              <Clock size={14} /> Teste antes de contratar
            </span>
            <h1 className="ind-h1">
              Teste a linha Gigachip <span>grátis por {TRIAL_HOURS} horas.</span>
            </h1>
            <p className="ind-sub">
              Use a internet e as ligações na rede Vivo, de verdade, antes de pagar qualquer coisa. Sem cartão e sem compromisso.
            </p>
            <ul className="ih-chips ih-chips-claro">
              <li>
                <BadgeCheck size={16} /> Sem cartão
              </li>
              <li>
                <QrCode size={16} /> eSIM ou chip físico
              </li>
              <li>
                <Clock size={16} /> Liberado em até {TRIAL_ACTIVATION_HOURS}h
              </li>
            </ul>
            <div className="ind-botoes">
              <Link href="/teste-gratis/pedir" className="ih-btn ih-btn-claro">
                Quero testar grátis <ArrowRight size={18} />
              </Link>
              <Link href="/#planos" className="ind-btn-borda">
                Já quero contratar
              </Link>
            </div>
          </div>
          <TesteRelogio />
        </div>
      </section>

      <section className="ind-secao">
        <div className="container-site">
          <p className="ind-eyebrow">Como funciona</p>
          <h2 className="ind-h2">
            Em 4 passos, <span>sua linha de teste no ar.</span>
          </h2>
          <ol className="ind-linha">
            {PASSOS.map(({ Icon, titulo, texto }, i) => (
              <li key={titulo} className={i === PASSOS.length - 1 ? "is-fim" : ""}>
                <span className="ind-linha-ic">
                  <Icon size={24} />
                  <em>{i + 1}</em>
                </span>
                <strong>{titulo}</strong>
                <p>{texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="ind-secao ind-secao-cinza">
        <div className="container-site">
          <p className="ind-eyebrow">Escolha como testar</p>
          <h2 className="ind-h2">eSIM ou chip físico</h2>
          <div className="ind-formas2">
            <article>
              <span className="ind-formas2-ic">
                <QrCode size={26} />
              </span>
              <h3>eSIM (mais fácil)</h3>
              <p>
                Chip digital: você manda um print da tela do <b>*#06#</b> e recebe o QR Code no WhatsApp. Precisa de um celular com eSIM.
              </p>
              <span className="ind-tag">Recomendado</span>
            </article>
            <div className="ind-ou" aria-hidden="true">
              ou
            </div>
            <article>
              <span className="ind-formas2-ic ind-formas2-ic-pix">
                <Cpu size={26} />
              </span>
              <h3>Chip físico</h3>
              <p>Você manda a foto do verso do chip Vivo lacrado e ativamos a linha de teste nele.</p>
              <span className="ind-tag tg-tag-alerta">
                <AlertTriangle size={14} /> Sem contratar, o chip fica inutilizável
              </span>
            </article>
          </div>
        </div>
      </section>

      <section className="ind-secao">
        <div className="container-site">
          <p className="ind-eyebrow">Passo a passo</p>
          <h2 className="ind-h2">
            Como enviar o <span>ID do celular</span> ou a <span>foto do chip</span>
          </h2>
          <TesteComoEnviar />
        </div>
      </section>

      <section className="ind-secao ind-secao-cinza">
        <div className="container-site ind-regras-wrap">
          <p className="ind-eyebrow">Dúvidas</p>
          <h2 className="ind-h2">Tudo sobre o teste grátis</h2>
          <div className="ind-regras">
            {REGRAS.map((item) => (
              <details key={item.q}>
                <summary>
                  {item.q}
                  <Plus size={18} aria-hidden="true" />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="ind-final">
        <div className="container-site">
          <h2>
            Bora <span>testar?</span>
          </h2>
          <p>Leva 2 minutos para pedir. A ativação é manual e sai em até {TRIAL_ACTIVATION_HOURS} horas.</p>
          <div className="ind-botoes ind-botoes-centro">
            <Link href="/teste-gratis/pedir" className="ih-btn ih-btn-claro">
              Quero testar grátis <ArrowRight size={18} />
            </Link>
            <Link href="/#planos" className="ind-btn-borda">
              Ver planos
            </Link>
          </div>
        </div>
      </section>
    </SoComTeste>
  );
}
