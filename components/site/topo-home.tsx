import Link from "next/link";
import { Gift, Radio, Smartphone } from "lucide-react";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import { Botao } from "./botao";
import { Chip3D } from "./chip-3d";
import { TextoTroca } from "./efeitos-codigos";
import { Inclina } from "./efeitos-home";
import "./topo-home.css";

/**
 * Topo da página inicial (D88): título de ponta a ponta, chip 3D no centro e as vantagens à direita.
 * Sem preço e sem planos aqui, de propósito: primeiro o valor, depois a seção de planos.
 */
const FINAIS = ["do mês.", "do filme.", "da live.", "do jogo.", "da aula."];

const VANTAGENS = [
  { Icone: Gift, titulo: `Teste ${TRIAL_HOURS}h de graça`, texto: "Sem pagar nada e sem cartão" },
  { Icone: Smartphone, titulo: "Sem sair de casa", texto: "Você pede tudo pelo celular" },
  { Icone: Radio, titulo: "Sinal da rede Vivo", texto: "No eSIM ou no chip físico" },
];

export function TopoHome() {
  return (
    <section className="tp">
      <span className="tp-fundo" aria-hidden="true" />
      <Inclina className="tp-grade" forca={8}>
        <h1 className="tp-titulo">
          {["Use", "sem", "medo."].map((p) => (
            <span key={p}>
              <span>{p}</span>{" "}
            </span>
          ))}
        </h1>
        <div className="tp-esq">
          <div className="hero-eyebrow">
            <span className="status-dot" aria-hidden="true" />
            <strong>+800 linhas vendidas</strong> na rede Vivo
          </div>
          <p className="tp-sub">
            <span>Sua internet não</span> <span>acaba no meio</span> <TextoTroca opcoes={FINAIS} />
          </p>
          <p className="tp-texto">
            Internet de sobra na rede Vivo, com ligações ilimitadas. Sem fidelidade e sem consulta ao SPC/Serasa.
          </p>
        </div>
        <div className="tp-palco">
          <Chip3D />
        </div>
        <div className="tp-dir">
          <ul className="tp-valor">
            {VANTAGENS.map(({ Icone, titulo, texto }) => (
              <li key={titulo}>
                <Icone size={22} aria-hidden="true" />
                <span>
                  <b>{titulo}</b>
                  {texto}
                </span>
              </li>
            ))}
          </ul>
          <div className="tp-acoes">
            <Botao href="/#teste">Testar grátis por {TRIAL_HOURS}h</Botao>
            <Link href="/#planos" className="px-cta-2">
              Conhecer os planos
            </Link>
          </div>
        </div>
      </Inclina>
    </section>
  );
}
