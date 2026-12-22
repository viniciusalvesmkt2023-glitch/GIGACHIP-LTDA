"use client";

import { useEffect, useState } from "react";
import { BatteryFull, Check, MapPin, MessageCircle, Music2, PlayCircle, Signal, Wifi } from "lucide-react";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis";
import "./teste-celular.css";

const dois = (n: number) => String(n).padStart(2, "0");

/** Contagem regressiva das 24 h (só enfeite: começa ao abrir a página). */
function Contagem() {
  const [s, setS] = useState(TRIAL_HOURS * 3600);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setS((v) => (v > 0 ? v - 1 : TRIAL_HOURS * 3600)), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <strong className="tc-tempo" suppressHydrationWarning>
      {dois(Math.floor(s / 3600))}:{dois(Math.floor((s % 3600) / 60))}:{dois(s % 60)}
    </strong>
  );
}

/**
 * Celular animado do teste grátis (D78): sinal da Vivo acendendo, contagem das 24 horas, apps
 * "em uso" acendendo um a um e o aviso "Linha de teste ativada" descendo de tempos em tempos.
 */
export function TesteCelular() {
  return (
    <div className="tc" aria-hidden="true">
      <span className="tc-selo tc-selo-1">GRÁTIS 24H</span>
      <span className="tc-selo tc-selo-2">
        <Signal size={14} /> Rede Vivo
      </span>
      <div className="tc-fone">
        <div className="tc-tela">
          <div className="tc-status">
            <span>
              Vivo <b>5G</b>
            </span>
            <span className="tc-barras">
              <i />
              <i />
              <i />
              <i />
            </span>
            <BatteryFull size={16} />
          </div>
          <div className="tc-aviso">
            <span className="tc-aviso-ic">
              <Check size={13} strokeWidth={3} />
            </span>
            <span>
              <b>Gigachip</b>
              <small>Linha de teste ativada!</small>
            </span>
          </div>
          <div className="tc-centro">
            <span className="tc-rotulo">
              <i /> Teste grátis ativo
            </span>
            <Contagem />
            <small className="tc-resta">restantes para testar</small>
            <div className="tc-ondas">
              <Wifi size={26} />
              <span />
              <span />
            </div>
            <p className="tc-net">Internet e ligações liberadas</p>
          </div>
          <div className="tc-apps">
            <span>
              <PlayCircle size={20} />
            </span>
            <span>
              <Music2 size={20} />
            </span>
            <span>
              <MapPin size={20} />
            </span>
            <span>
              <MessageCircle size={20} />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
