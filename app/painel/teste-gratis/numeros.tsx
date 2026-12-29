"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, LoaderCircle } from "lucide-react";
import { TRIAL_EXAMPLE_IMAGE, trialNumbersText, type TrialDeviceIds } from "@/lib/domain/teste-gratis";
import { numerosTesteAction } from "./actions";

function Copiar({ valor, rotulo, texto }: { valor: string; rotulo: string; texto?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="tg2-btn"
      aria-label={`Copiar ${rotulo}`}
      onClick={() =>
        navigator.clipboard?.writeText(valor).then(() => {
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        })
      }
    >
      {ok ? <Check size={15} /> : <Copy size={15} />} {ok ? "Copiado" : (texto ?? "Copiar")}
    </button>
  );
}

/**
 * EID, IMEI e ICCID do pedido, prontos para copiar (D92). Pedido antigo não tem os números
 * guardados: aí eles são lidos da imagem ali na hora, no navegador da equipe.
 */
export function NumerosTeste({ id }: { id: string }) {
  const [n, setN] = useState<(TrialDeviceIds & { daFoto: boolean }) | null>(null);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mostrar = async () => {
    setLendo(true);
    setErro(null);
    try {
      const guardados = await numerosTesteAction(id);
      if (guardados) return setN({ ...guardados, daFoto: false });
      const r = await fetch(`/painel/teste-gratis/${id}/imagem`);
      if (!r.ok) throw new Error("sem imagem");
      const b = await r.blob();
      const { readNumbers } = await import("@/app/(fluxo)/ativacao/registro");
      const lido = await readNumbers(new File([b], "imagem", { type: b.type }));
      if (lido.exemplo) setErro(`${TRIAL_EXAMPLE_IMAGE.split(".")[0]}, e não do celular do cliente. Use “Foto errada” para pedir outra.`);
      else if (!lido.eid && !lido.iccid && !lido.imeis.length) setErro("Não consegui ler os números desta imagem. Abra a foto para conferir.");
      else setN({ eid: lido.eid, imeis: lido.imeis, iccid: lido.iccid, daFoto: true });
    } catch {
      setErro("Não consegui ler os números desta imagem. Abra a foto para conferir.");
    } finally {
      setLendo(false);
    }
  };

  if (!n) {
    return (
      <div className="tg2-linha">
        <button type="button" className="tg2-btn" onClick={mostrar} disabled={lendo}>
          {lendo ? <LoaderCircle size={15} className="animate-spin" /> : <Copy size={15} />} {lendo ? "Lendo os números…" : "Ver números para copiar"}
        </button>
        {erro && (
          <p className="tg2-aviso">
            <AlertTriangle size={14} /> {erro}
          </p>
        )}
      </div>
    );
  }
  const linhas: [string, string][] = [
    ...(n.eid ? [["EID", n.eid] as [string, string]] : []),
    ...n.imeis.map((i, k) => [k ? `IMEI ${k + 1}` : "IMEI", i] as [string, string]),
    ...(n.iccid ? [["ICCID (chip)", n.iccid] as [string, string]] : []),
  ];
  return (
    <div className="tg2-numeros">
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo}>
          <small>{rotulo}</small>
          <code>{valor}</code>
          <Copiar valor={valor} rotulo={rotulo} />
        </div>
      ))}
      <div className="tg2-linha">
        {linhas.length > 1 && <Copiar valor={trialNumbersText(n)} rotulo="todos os números" texto="Copiar tudo" />}
        <span className="tg2-dica">{n.daFoto ? "Lidos da foto agora: confira com a imagem antes de usar." : "Lidos do print e conferidos pelo cliente."}</span>
      </div>
    </div>
  );
}
