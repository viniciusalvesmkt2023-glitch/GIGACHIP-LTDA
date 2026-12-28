import { Botao } from "./botao";
import { AoEntrar } from "./efeitos-home";
import { CelularApp } from "./celular-app";

/** Chamada final azul: o celular da página sobe com a linha já ativada (D88). */
export function FinalCall() {
  return (
    <section className="final-section gc-dotted-block gc-onda px-final">
      <div className="gc-block-texture" aria-hidden="true">
        <span className="gc-block-grid" />
        <span className="gc-block-light" />
      </div>
      <AoEntrar className="container-site px-final-grade" limite={0.3}>
        <div className="px-final-texto">
          <h2 className="section-title">Chega de ficar sem internet no fim do mês.</h2>
          <p className="final-sub">Escolha seu plano agora: sem fidelidade, sem consulta e sem sair de casa.</p>
          <Botao href="/#planos" tom="branco" className="mt-8">
            Quero minha linha agora
          </Botao>
        </div>
        <div className="px-final-fone">
          <CelularApp tela={4} />
        </div>
      </AoEntrar>
    </section>
  );
}
