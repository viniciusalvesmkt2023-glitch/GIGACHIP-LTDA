import type { ReactNode } from "react";

/**
 * Parte da página inicial (D88): a borda de cima traz o divisor dos Códigos Úteis (um
 * degrau chanfrado no centro, com linha fina). Sem efeito de rolagem.
 */
export function Pilha({ children, id, primeira = false }: { children: ReactNode; id?: string; primeira?: boolean }) {
  return (
    <div id={id} className={`cx-folha ${primeira ? "is-primeira" : ""}`}>
      {children}
    </div>
  );
}
