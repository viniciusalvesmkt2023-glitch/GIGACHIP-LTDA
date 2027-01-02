import Link from "next/link";
import { TRIAL_ACTIVATION_HOURS, TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import type { textosTeste } from "@/lib/domain/teste-oferta";
import { Botao } from "./botao";
import { AoEntrar } from "./efeitos-home";
import { RelogioTeste } from "./teste-visuais";
import "./teste-home.css";

/** Teste na página inicial (D78, visual da D88, preço da D96). */
export function TesteGratisHome({ t }: { t: ReturnType<typeof textosTeste> }) {
  const etapas = [
    ["Peça agora", t.gratis ? "Sem pagar nada e sem cartão" : `${t.preco} no Pix, que viram desconto se você contratar`],
    [`Até ${TRIAL_ACTIVATION_HOURS} horas`, "Liberamos no eSIM ou no chip físico"],
    [`${TRIAL_HOURS} horas de uso`, "Na rede Vivo. Depois você decide"],
  ];
  return (
    <section className="th-section t-dark gc-onda" aria-labelledby="th-titulo">
      <AoEntrar className="container-site th-card" limite={0.25}>
        <div>
          <h2 id="th-titulo" className="th-title">
            Na dúvida? <span>{t.gratis ? "Teste grátis" : "Teste antes"}</span> por {TRIAL_HOURS}&nbsp;horas.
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
            <Botao href="/teste/pedir" tom="limao">
              {t.botao}
            </Botao>
            <Link href="/teste" className="th-link">
              Como funciona
            </Link>
          </div>
        </div>
        <RelogioTeste horas={TRIAL_HOURS} legenda={t.gratis ? "grátis" : "de teste"} />
      </AoEntrar>
    </section>
  );
}
