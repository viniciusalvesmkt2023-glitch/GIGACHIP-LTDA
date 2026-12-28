import { Botao } from "./botao";
import { AoEntrar } from "./efeitos-home";
import { MesInteiro } from "./mes-inteiro";

/** Chamada final azul: os 30 dias do mês se acendem, até o último (D88). */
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
        <MesInteiro />
      </AoEntrar>
    </section>
  );
}
