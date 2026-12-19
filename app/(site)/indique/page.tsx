import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BadgePercent, CalendarClock, Gift, InfinityIcon as Sem, Link2, Plus, Send, Smartphone, Wallet } from "lucide-react";
import { IndiqueAnimacao } from "@/components/site/indique-animacao";
import "@/components/site/indique-home.css";
import "./indique.css";

export const metadata: Metadata = {
  title: "Indique e ganhe R$ 50",
  description: "Cliente Gigachip ganha R$ 50 a cada amigo que ativar a linha pelo seu link — em desconto na mensalidade ou por Pix.",
};

const PASSOS = [
  { Icon: Link2, titulo: "Pegue seu link", texto: "Na Área do Cliente tem o seu link pessoal de indicação. Ele é só seu." },
  { Icon: Send, titulo: "Mande para quem quiser", texto: "Amigos, família, grupo do trabalho… Um toque e o link vai pelo WhatsApp." },
  { Icon: Smartphone, titulo: "Seu amigo ativa a linha", texto: "Ele contrata pelo seu link e ativa a linha Gigachip normalmente." },
  { Icon: Gift, titulo: "Você ganha R$ 50", texto: "7 dias depois da ativação, os R$ 50 aparecem no seu saldo." },
];

const REGRAS = [
  { q: "Quem pode indicar?", a: "Todo cliente Gigachip com a linha ativa. O link fica na sua Área do Cliente." },
  { q: "Tem limite de indicações?", a: "Não. Cada amigo que ativar a linha pelo seu link vale R$ 50 para você." },
  {
    q: "Como eu recebo?",
    a: "Você escolhe na Área do Cliente: usar o saldo como desconto na mensalidade (já entra na sua fatura em aberto) ou receber por Pix na sua chave, em até 2 dias úteis.",
  },
  {
    q: "Por que os R$ 50 demoram 7 dias?",
    a: "É o tempo para confirmar que a linha do seu amigo está funcionando. Se ele cancelar antes disso, essa indicação não vale.",
  },
  { q: "Meu amigo ganha desconto?", a: "Ele contrata pelo preço normal do plano, com o mesmo atendimento de todo cliente Gigachip." },
  {
    q: "E se meu amigo comprar em outro celular?",
    a: "O link fica guardado por 30 dias no aparelho em que foi aberto. Se ele comprar em outro, fale com a gente no WhatsApp que vinculamos a indicação a você.",
  },
];

/** Página pública do programa de indicação (D72), no visual azul do bloco da página inicial. */
export default function IndiquePage() {
  return (
    <>
      <section className="ind-topo">
        <div className="container-site ind-topo-grid">
          <div>
            <span className="ih-pill ih-pill-claro">
              <Gift size={14} /> Programa de indicação
            </span>
            <h1 className="ind-h1">
              Indique um amigo e ganhe <span>R$ 50.</span>
            </h1>
            <p className="ind-sub">
              A cada amigo que ativar a linha Gigachip pelo seu link, você ganha R$ 50. Use como desconto na mensalidade ou receba por
              Pix — você escolhe.
            </p>
            <ul className="ih-chips ih-chips-claro">
              <li>
                <Sem size={16} /> Sem limite de indicações
              </li>
              <li>
                <BadgePercent size={16} /> Desconto na mensalidade
              </li>
              <li>
                <Wallet size={16} /> Ou Pix na sua conta
              </li>
            </ul>
            <div className="ind-botoes">
              <Link href="/minha-area#indique" className="ih-btn ih-btn-claro">
                Pegar meu link na Área do Cliente <ArrowRight size={18} />
              </Link>
              <Link href="/#planos" className="ind-btn-borda">
                Ainda não sou cliente
              </Link>
            </div>
          </div>
          <IndiqueAnimacao />
        </div>
      </section>

      <section className="ind-secao">
        <div className="container-site">
          <p className="ind-eyebrow">Como funciona</p>
          <h2 className="ind-h2">
            Em 4 passos, <span>R$ 50 no seu bolso.</span>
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
          <p className="ind-eyebrow">Seus R$ 50, do seu jeito</p>
          <h2 className="ind-h2">Escolha como receber</h2>
          <div className="ind-formas2">
            <article>
              <span className="ind-formas2-ic">
                <BadgePercent size={26} />
              </span>
              <h3>Desconto na mensalidade</h3>
              <p>O saldo entra direto na sua fatura em aberto. Se for maior que a fatura, o que sobra fica guardado para a próxima.</p>
              <span className="ind-tag">Na sua fatura em aberto</span>
            </article>
            <div className="ind-ou" aria-hidden="true">
              ou
            </div>
            <article>
              <span className="ind-formas2-ic ind-formas2-ic-pix">
                <Wallet size={26} />
              </span>
              <h3>Pix na sua conta</h3>
              <p>Você informa sua chave Pix na Área do Cliente e a gente envia o valor para você.</p>
              <span className="ind-tag">
                <CalendarClock size={14} /> Em até 2 dias úteis
              </span>
            </article>
          </div>
        </div>
      </section>

      <section className="ind-secao">
        <div className="container-site ind-regras-wrap">
          <p className="ind-eyebrow">Regras</p>
          <h2 className="ind-h2">Tudo o que você precisa saber</h2>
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
            Bora começar a <span>ganhar?</span>
          </h2>
          <p>Seu link já está te esperando na Área do Cliente.</p>
          <div className="ind-botoes ind-botoes-centro">
            <Link href="/minha-area#indique" className="ih-btn ih-btn-claro">
              Pegar meu link <ArrowRight size={18} />
            </Link>
            <Link href="/#planos" className="ind-btn-borda">
              Ver planos
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
