import { Wifi } from "lucide-react";
import "./mes-inteiro.css";

/**
 * O mês inteiro com internet (D88): 30 dias em blocos 3D que sobem e se acendem um a um, até o dia 30.
 * Desenho da chamada final.
 */
export function MesInteiro() {
  return (
    <div className="mi" aria-hidden="true">
      <div className="mi-mesa">
        {Array.from({ length: 30 }, (_, i) => (
          <span key={i} style={{ ["--i" as string]: i }} className={i === 29 ? "is-ultimo" : ""}>
            <b>{i + 1}</b>
            {i === 29 && <Wifi strokeWidth={3} />}
          </span>
        ))}
      </div>
    </div>
  );
}
