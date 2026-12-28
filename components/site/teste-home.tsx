import Link from "next/link";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import { Botao } from "./botao";
import { AoEntrar } from "./efeitos-home";
import { RelogioTeste } from "./teste-visuais";
import "./teste-home.css";

/** "Teste grátis por 24 horas" na página inicial (D78, visual da D88). */
export function TesteGratisHome() {
  const etapas = [
    ["Peça agora", "Sem pagar nada e sem cartão"],
    [`Até ${TRIAL_ACTIVATION_HOURS} horas`, "Liberamos no eSIM ou no chip físico"],
    [`${TRIAL_HOURS} horas de uso`, "Na rede Vivo. Depois você decide"],
  ];
  return (
    <section className="th-section t-dark gc-onda" aria-labelledby="th-titulo">
      <AoEntrar className="container-site th-card" limite={0.25}>
        <div>
          <h2 id="th-titulo" className="th-title">
            Na dúvida? <span>Teste grátis</span> por {TRIAL_HOURS}&nbsp;horas.
          </h2>
          <ol className="th-linha">
            {etapas.map(([titulo, texto], i) => (
              <li key={titulo} style={{ ["--i" as string]: i }}>
                <strong>{titulo}</strong>
                {texto}
              </li>
            ))}
          </ol>
          <div className="th-botoes">
            <Botao href="/teste-gratis/pedir" tom="limao">
              Quero testar grátis
            </Botao>
            <Link href="/teste-gratis" className="th-link">
              Como funciona
            </Link>
          </div>
        </div>
        <RelogioTeste horas={TRIAL_HOURS} />
      </AoEntrar>
    </section>
  );
}
