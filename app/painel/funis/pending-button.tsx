"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Botão que mostra "enviando..." enquanto o formulário trabalha. */
export function PendingButton({ children, pending, className, disabled }: { children: ReactNode; pending: string; className?: string; disabled?: boolean }) {
  const s = useFormStatus();
  return (
    <button className={className} disabled={disabled || s.pending}>
      {s.pending ? pending : children}
    </button>
  );
}
