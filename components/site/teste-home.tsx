import Link from "next/link";
import { ArrowRight, BadgeCheck, Clock, QrCode } from "lucide-react";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import { AoEntrar } from "./efeitos-home";
import { TesteCartoes } from "./teste-visuais";
import "./teste-home.css";

/** Faixa "Ainda em dúvida? Teste grátis por 24 horas" na página inicial (D78). */
export function TesteGratisHome() {
  return (
    <section id="teste" className="scroll-mt-24 th-section t-dark gc-onda" aria-labelledby="th-titulo">
      <div className="container-site">
        <div className="th-card">
          <div className="th-texto">
            <span className="th-pill">
              <Clock size={14} /> Ainda em dúvida?
            </span>
            <h2 id="th-titulo" className="th-title">
              Teste grátis por <span>{TRIAL_HOURS} horas</span> antes de contratar.
            </h2>
            <p className="th-sub">Use a linha na rede Vivo de verdade. Sem pagar nada e sem cartão. Liberamos em até {TRIAL_ACTIVATION_HOURS} horas.</p>
            <ul className="th-lista">
              <li>
                <QrCode size={17} /> eSIM ou chip físico
              </li>
              <li>
                <BadgeCheck size={17} /> Sem compromisso
              </li>
            </ul>
            <div className="th-botoes">
              <Link href="/teste-gratis/pedir" className="ih-btn">
                Quero testar grátis <ArrowRight size={18} />
              </Link>
              <Link href="/teste-gratis" className="th-link">
                Como funciona
              </Link>
            </div>
          </div>
          <AoEntrar className="px-teste">
            <TesteCartoes />
          </AoEntrar>
        </div>
      </div>
    </section>
  );
}
