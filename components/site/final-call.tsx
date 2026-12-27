import Link from "next/link";
import { ArrowRight } from "lucide-react";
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
          <Link
            href="/#planos"
            className="btn-white mt-8 inline-flex h-15 items-center justify-center gap-2 rounded-full px-8 text-base font-bold"
          >
            Quero minha linha agora <ArrowRight size={18} />
          </Link>
        </div>
        <div className="px-final-fone">
          <CelularApp tela={4} />
        </div>
      </AoEntrar>
    </section>
  );
}
