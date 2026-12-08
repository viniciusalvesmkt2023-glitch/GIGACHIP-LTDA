"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Botão pequeno de copiar (e-mail, celular, número da linha). */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="od2-copy"
      aria-label={`Copiar ${label}`}
      title={`Copiar ${label}`}
      onClick={() =>
        navigator.clipboard?.writeText(value).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        })
      }
    >
      {ok ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
