import type { Metadata } from "next";
import Link from "next/link";
import { BadgePercent, Gift, Link2, Send, Smartphone, Wallet } from "lucide-react";
import { buttonStyles, Container, SectionTitle } from "@/components/ui";

export const metadata: Metadata = {
  title: "Indique e ganhe R$ 50",
  description: "Cliente Gigachip ganha R$ 50 a cada amigo que ativar a linha pelo seu link — em desconto na mensalidade ou por Pix.",
};

const PASSOS = [
  { Icon: Link2, titulo: "Pegue seu link", texto: "Na Área do Cliente tem o seu link pessoal de indicação. Ele é só seu." },
  { Icon: Send, titulo: "Mande para quem você quiser", texto: "Amigos, família, grupo do trabalho… Um toque e o link vai pelo WhatsApp." },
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
  {
    q: "Meu amigo ganha desconto?",
    a: "Ele contrata pelo preço normal do plano, com o mesmo atendimento de todo cliente Gigachip.",
  },
  {
    q: "E se meu amigo comprar em outro celular?",
    a: "O link fica guardado por 30 dias no aparelho em que foi aberto. Se ele comprar em outro, fale com a gente no WhatsApp que vinculamos a indicação a você.",
  },
];

/** Página pública do programa de indicação (D72). */
export default function IndiquePage() {
  return (
    <>
      <section className="ind-hero">
        <Container className="py-14 text-center sm:py-20">
          <p className="eyebrow text-brand">Programa de indicação</p>
          <h1 className="font-heading mx-auto mt-3 max-w-3xl text-4xl font-extrabold text-ink sm:text-6xl">
            Indique um amigo e ganhe <span className="ind-valor">R$ 50</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted">
            A cada amigo que ativar a linha Gigachip pelo seu link, você ganha R$ 50. Use como desconto na mensalidade ou receba por
            Pix — você escolhe.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/minha-area#indique" className={buttonStyles.neon}>
              Pegar meu link na Área do Cliente
            </Link>
            <Link href="/planos" className={buttonStyles.outline}>
              Ainda não sou cliente
            </Link>
          </div>
          <div className="ind-formas">
            <span>
              <BadgePercent size={18} /> Desconto na mensalidade
            </span>
            <span>ou</span>
            <span>
              <Wallet size={18} /> Pix na sua conta
            </span>
          </div>
        </Container>
      </section>

      <Container className="py-14">
        <SectionTitle eyebrow="Como funciona" title="Simples assim" />
        <ol className="ind-passos">
          {PASSOS.map(({ Icon, titulo, texto }, i) => (
            <li key={titulo}>
              <span className="ind-num">{i + 1}</span>
              <Icon size={26} className="text-brand" />
              <strong>{titulo}</strong>
              <p>{texto}</p>
            </li>
          ))}
        </ol>
      </Container>

      <Container className="max-w-3xl pb-20">
        <SectionTitle eyebrow="Regras" title="Tudo o que você precisa saber" />
        <div className="mt-10 divide-y divide-border rounded-2xl border border-border bg-white">
          {REGRAS.map((item) => (
            <details key={item.q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {item.q}
                <span aria-hidden className="text-brand transition group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-muted">{item.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-8 text-center">
          <Link href="/minha-area#indique" className={buttonStyles.neon}>
            Quero meu link
          </Link>
        </p>
      </Container>
    </>
  );
}
