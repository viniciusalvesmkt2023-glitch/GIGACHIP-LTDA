import { Signal, Wifi } from "lucide-react";
import { TRIAL_HOURS } from "@/lib/domain/teste-gratis-prazo";

/** Relógio animado (só CSS) — visual do teste grátis (D78). */
export function TesteRelogio({ legenda }: { legenda: string }) {
  return (
    <div className="tr" aria-hidden="true">
      <div className="tr-anel">
        <svg viewBox="0 0 120 120">
          <circle cx="60" cy="60" r="52" className="tr-fundo" />
          <circle cx="60" cy="60" r="52" className="tr-progresso" />
        </svg>
        <div className="tr-centro">
          <span className="tr-gratis">{legenda}</span>
          <strong>{TRIAL_HOURS}h</strong>
          <small>de linha Vivo</small>
        </div>
      </div>
      <span className="tr-chip tr-chip-1">
        <Signal size={15} /> Rede Vivo
      </span>
      <span className="tr-chip tr-chip-2">
        <Wifi size={15} /> Internet de verdade
      </span>
    </div>
  );
}
