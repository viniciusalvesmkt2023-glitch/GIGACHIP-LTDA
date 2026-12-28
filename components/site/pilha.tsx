import type { ReactNode } from "react";

/**
 * Parte da página inicial (D88): cada uma encosta na anterior com as pontas arredondadas, parada,
 * sem efeito de rolagem.
 */
export function Pilha({ children, id, primeira = false }: { children: ReactNode; id?: string; primeira?: boolean }) {
  return (
    <div id={id} className={`cx-folha ${primeira ? "is-primeira" : ""}`}>
      {children}
    </div>
  );
}
