import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import "./botao.css";

/**
 * Botão principal do site (D88): junta "BG animado + borda arredondada e animada" (uma luz corre pela
 * borda) com "seta preenchendo" (o círculo da seta toma o botão no hover), dos Códigos Úteis.
 */
export function Botao({ href, children, tom = "azul", className = "" }: { href: string; children: ReactNode; tom?: "azul" | "limao" | "branco"; className?: string }) {
  return (
    <Link href={href} className={`bt is-${tom} ${className}`}>
      <span className="bt-seta" aria-hidden="true">
        <ArrowRight size={21} strokeWidth={2.6} />
      </span>
      <span className="bt-txt">{children}</span>
    </Link>
  );
}
