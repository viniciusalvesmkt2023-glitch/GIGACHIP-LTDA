"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, LoaderCircle } from "lucide-react";
import { TRIAL_EXAMPLE_IMAGE, trialTeamText, type TrialDeviceIds } from "@/lib/domain/teste-gratis";
import { numerosTesteAction } from "./actions";

function Copiar({ valor, rotulo, texto, principal }: { valor: string; rotulo: string; texto?: string; principal?: boolean }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`tg2-btn ${principal ? "is-main" : ""}`}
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
export function NumerosTeste({ id, nome, sim }: { id: string; nome: string; sim: "esim" | "physical" }) {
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
      else if (sim === "esim" ? !lido.eid && !lido.imeis.length : !lido.iccid) setErro("Não consegui ler os números desta imagem. Abra a foto para conferir.");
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
  const completo = sim === "esim" ? n.eid && n.imeis.length > 0 : n.iccid;
  const linhas: [string, string][] = [
    ["Nome", nome],
    ...(sim === "esim" && n.eid ? [["EID", n.eid] as [string, string]] : []),
    ...(sim === "esim" ? n.imeis : []).map((i, k) => [k ? `IMEI ${k + 1}` : "IMEI", i] as [string, string]),
    ...(sim === "physical" && n.iccid ? [["Nº do chip", n.iccid] as [string, string]] : []),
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
        {completo && <Copiar valor={trialTeamText(nome, sim, n)} rotulo="os dados para a equipe" texto="Copiar para a equipe" principal />}
        {!completo && <span className="tg2-dica">{sim === "esim" ? (n.eid ? "Falta o IMEI." : "Falta o EID: este celular pode não aceitar eSIM.") : "Falta o número do chip."}</span>}
        <span className="tg2-dica">{n.daFoto ? "Lidos da foto agora: confira com a imagem antes de usar." : "Lidos do print e conferidos pelo cliente."}</span>
      </div>
    </div>
  );
}
