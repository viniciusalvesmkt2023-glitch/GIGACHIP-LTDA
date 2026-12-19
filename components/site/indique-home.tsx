import Link from "next/link";
import { ArrowRight, BadgePercent, CheckCircle2, Gift, Infinity as Sem, Wallet } from "lucide-react";
import "./indique-home.css";

/**
 * "Indique e ganhe R$ 50" na página inicial (D72): mostra para quem ainda não é cliente que,
 * depois de contratar, cada amigo que ativar a linha pelo link dele vale R$ 50.
 * O cartão da direita é só um EXEMPLO (está escrito), não dado de cliente.
 */
const EXEMPLO = ["Amigo 1", "Amigo 2", "Amigo 3"];

export function IndiqueHome() {
  return (
    <section id="indique-e-ganhe" className="ih-section scroll-mt-24" aria-labelledby="ih-titulo">
      <div className="container-site">
        <div className="ih-card">
          <div className="ih-texto">
            <span className="ih-pill">
              <Gift size={14} /> Indique e ganhe
            </span>
            <h2 id="ih-titulo" className="ih-title">
              Cliente Gigachip ganha <span className="ih-valor">R$ 50</span> por amigo indicado.
            </h2>
            <p className="ih-sub">
              Contratou? Você recebe um link só seu. Cada amigo que ativar a linha por ele vale R$ 50 para você.
            </p>
            <ul className="ih-lista">
              <li>
                <Sem size={18} /> Sem limite de indicações
              </li>
              <li>
                <BadgePercent size={18} /> Use como desconto na mensalidade
              </li>
              <li>
                <Wallet size={18} /> Ou receba por Pix na sua conta
              </li>
            </ul>
            <div className="ih-botoes">
              <Link href="/#planos" className="ih-btn">
                Quero ser cliente <ArrowRight size={18} />
              </Link>
              <Link href="/indique" className="ih-link">
                Como funciona
              </Link>
            </div>
          </div>

          <div className="ih-visual" aria-hidden="true">
            <div className="ih-saldo">
              <p className="ih-saldo-rot">
                <Wallet size={16} /> Seu saldo de indicações
              </p>
              <p className="ih-saldo-val">R$ 150,00</p>
              <ul>
                {EXEMPLO.map((a, i) => (
                  <li key={a} style={{ animationDelay: `${0.15 + i * 0.15}s` }}>
                    <span className="ih-av">{a.slice(-1)}</span>
                    <span className="ih-nome">{a} ativou a linha</span>
                    <b>+ R$ 50</b>
                  </li>
                ))}
              </ul>
              <p className="ih-ok">
                <CheckCircle2 size={14} /> Desconto na mensalidade ou Pix
              </p>
            </div>
            <span className="ih-exemplo">Exemplo com 3 amigos</span>
          </div>
        </div>
      </div>
    </section>
  );
}
