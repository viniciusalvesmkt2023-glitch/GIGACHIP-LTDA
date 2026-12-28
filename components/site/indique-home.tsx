import Link from "next/link";
import { Send, UserCheck, Wallet } from "lucide-react";
import { Botao } from "./botao";
import { Carteira } from "./carteira";
import { AoEntrar } from "./efeitos-home";
import "./indique-home.css";
import "./carteira.css";

/**
 * "Indique e ganhe R$ 50" na página inicial (D72, visual da D88): depois de contratar, cada amigo que
 * ativar a linha pelo link do cliente vale R$ 50. Ao lado, a carteira que se enche (simulação).
 */
const PASSOS = [
  { Icone: Send, titulo: "Mande seu link", texto: "No WhatsApp, no grupo, onde quiser." },
  { Icone: UserCheck, titulo: "Seu amigo ativa", texto: "A linha dele entra no ar." },
  { Icone: Wallet, titulo: "R$ 50 para você", texto: "Desconto na mensalidade ou Pix." },
];

export function IndiqueHome() {
  return (
    <section className="ig scroll-mt-24" aria-labelledby="ih-titulo">
      <div className="container-site">
        <div className="ig-grade">
          <div>
            <h2 id="ih-titulo" className="ig-titulo">
              Indicou, ativou, <span>ganhou R$ 50.</span>
            </h2>
            <p className="ig-sub">Vire cliente Gigachip, chame os amigos e receba por cada um que ativar a linha. Sem limite.</p>
            <div className="ig-botoes">
              <Botao href="/#planos" tom="limao">
                Quero ser cliente e indicar
              </Botao>
              <Link href="/indique">Como funciona</Link>
            </div>
          </div>
          <Carteira />
        </div>
        <AoEntrar limite={0.3}>
          <ol className="ig-passos">
            {PASSOS.map(({ Icone, titulo, texto }, i) => (
              <li key={titulo} style={{ ["--i" as string]: i }}>
                <span>
                  <Icone size={24} strokeWidth={2} />
                </span>
                <p>
                  <strong>{titulo}</strong>
                  {texto}
                </p>
              </li>
            ))}
          </ol>
        </AoEntrar>
      </div>
    </section>
  );
}
