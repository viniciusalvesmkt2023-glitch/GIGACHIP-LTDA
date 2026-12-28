import { BadgeCheck } from "lucide-react";
import { CelularApp } from "./celular-app";
import { AoEntrar } from "./efeitos-home";
import "./passos.css";

/** Passos do fluxo oficial (D28). */
const passos = [
  { titulo: "Escolha seu plano", texto: "200GB, 300GB ou 400GB. Escolha o que combina com você." },
  { titulo: "Cadastre-se e pague", texto: "Preencha seus dados e pague com PIX." },
  { titulo: "Envie os dados do chip", texto: "eSIM: o print do *#06#. Chip físico: a foto do verso da embalagem." },
  { titulo: "Assine o contrato", texto: "Tudo pelo e-mail, com seu documento e uma selfie." },
];

/** "Poucos passos. Muitos gigas." (D88): um cartão por passo, com a tela que a pessoa vai ver. */
export function SecaoPassos() {
  return (
    <section className="tr" aria-labelledby="px-passos-t">
      <div className="container-site">
        <h2 id="px-passos-t" className="section-title">
          Poucos passos. <span className="gc-text-gradient">Muitos gigas.</span>
        </h2>
        <AoEntrar limite={0.2}>
        <ol className="tr-cartoes">
          {passos.map((p, i) => (
            <li key={p.titulo} style={{ ["--i" as string]: i }}>
              <b aria-hidden="true">{i + 1}</b>
              <h3>{p.titulo}</h3>
              <p>{p.texto}</p>
              <div className="tr-fone" aria-hidden="true">
                <CelularApp tela={i} />
              </div>
            </li>
          ))}
        </ol>
        <p className="tr-pronto">
          <BadgeCheck size={34} aria-hidden="true" />
          <strong>Pronto. Linha ativada!</strong>
          <span>Você recebe seu número por e-mail. É só aproveitar.</span>
        </p>
        </AoEntrar>
      </div>
    </section>
  );
}
