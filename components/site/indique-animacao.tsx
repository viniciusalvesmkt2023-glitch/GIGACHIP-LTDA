import { Check, CheckCheck, Gift, Smartphone } from "lucide-react";
import "./indique-animacao.css";

/**
 * Animação do topo da página /indique (D72): um celular mostra a cena da indicação em loop —
 * você manda o link, o amigo responde, ativa a linha e chega o aviso "+ R$ 50 no seu saldo".
 * Só CSS (sem JavaScript). Quem pede menos movimento vê a cena completa, parada.
 */
export function IndiqueAnimacao() {
  return (
    <div className="ia" aria-hidden="true">
      <div className="ia-fone">
        <div className="ia-toast">
          <span className="ia-toast-ic">
            <Gift size={16} />
          </span>
          <span>
            <b>Gigachip</b>
            <small>+ R$ 50 no seu saldo</small>
          </span>
        </div>
        <div className="ia-topo">
          <span className="ia-av">A</span>
          <span>
            <b>Amigo</b>
            <small>online</small>
          </span>
        </div>
        <div className="ia-chat">
          <p className="ia-msg ia-eu ia-m1">
            Peguei linha Vivo sem fidelidade na Gigachip, muito boa! Contrata pelo meu link 👇
            <span className="ia-linkzinho">gigachip.com.br/i/seulink</span>
            <span className="ia-hora">
              10:42 <CheckCheck size={14} />
            </span>
          </p>
          <p className="ia-msg ia-ele ia-m2">
            Opa, vou contratar agora! 🙌
            <span className="ia-hora">10:44</span>
          </p>
          <p className="ia-evento ia-m3">
            <Smartphone size={15} /> Seu amigo ativou a linha <Check size={15} strokeWidth={3} />
          </p>
        </div>
      </div>
      <span className="ia-mais ia-m4">+ R$ 50</span>
    </div>
  );
}
