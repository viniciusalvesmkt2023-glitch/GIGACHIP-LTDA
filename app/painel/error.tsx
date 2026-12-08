"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { buttonStyles } from "@/components/ui";

/**
 * Erro no painel (quase sempre o banco demorou a responder; as conexões já foram trocadas, então
 * tentar de novo costuma funcionar). Antes a tela de erro aparecia na hora; agora o painel tenta
 * de novo SOZINHO algumas vezes (mostrando só "Reconectando…") e só pede um clique se continuar
 * falhando. O rascunho da conversa fica guardado no navegador e volta quando a tela carrega.
 */
const ESPERAS_MS = [800, 2000, 4000, 8000];

type Estado = { n: number; at: number };
const memoria = globalThis as unknown as { __gcErroPainel?: Estado };

function proximaTentativa(): number | null {
  const agora = Date.now();
  const e = memoria.__gcErroPainel;
  // Passou 1 minuto sem erro: começa a contar de novo
  const n = e && agora - e.at < 60_000 ? e.n : 0;
  if (n >= ESPERAS_MS.length) return null;
  memoria.__gcErroPainel = { n: n + 1, at: agora };
  return ESPERAS_MS[n]!;
}

export default function PainelError({ error, retry }: { error: unknown; retry: () => void }) {
  const [desistiu, setDesistiu] = useState(false);

  // A cada erro novo (inclusive o de uma tentativa que falhou), agenda a próxima tentativa
  useEffect(() => {
    const espera = proximaTentativa();
    const t = setTimeout(() => {
      if (espera === null || navigator.onLine === false) setDesistiu(true);
      else retry();
    }, espera ?? 0);
    return () => clearTimeout(t);
  }, [error, retry]);

  if (!desistiu) {
    return (
      <div className="mx-auto flex max-w-md items-center justify-center gap-2 px-4 py-16 text-sm text-muted" role="status">
        <LoaderCircle size={18} className="animate-spin" /> Reconectando…
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="text-4xl" aria-hidden>⚠️</p>
      <h1 className="mt-3 text-xl font-bold">Não conseguimos carregar esta tela</h1>
      <p className="mt-2 text-sm text-muted">
        {typeof navigator !== "undefined" && navigator.onLine === false
          ? "Parece que a internet caiu. Quando voltar, toque em tentar de novo."
          : "Tentamos algumas vezes e o banco de dados não respondeu. Toque em tentar de novo."}{" "}
        O que você estava escrevendo na conversa fica guardado.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <button
          onClick={() => {
            memoria.__gcErroPainel = undefined;
            retry();
          }}
          className={`${buttonStyles.primary} py-2`}
        >
          Tentar de novo
        </button>
        <button onClick={() => window.location.reload()} className={`${buttonStyles.secondary} py-2`}>Recarregar a página</button>
      </div>
    </div>
  );
}
