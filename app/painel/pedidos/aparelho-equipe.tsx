"use client";

import { useActionState, useRef, useState } from "react";
import { ImageUp, LoaderCircle, Send } from "lucide-react";
import { readNumbers, shrink } from "@/app/(fluxo)/ativacao/registro";
import { deviceByStaffAction, type DeviceStaffState } from "./actions";

/**
 * "Cliente mandou pelo WhatsApp" (D68): a equipe anexa o print do *#06# (eSIM) ou a foto do chip e
 * confere os números. Os números são lidos da imagem aqui no navegador.
 */
export function AparelhoPelaEquipe({ orderId, esim }: { orderId: string; esim: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [s, a, pending] = useActionState<DeviceStaffState, FormData>(deviceByStaffAction, {});
  const [nums, setNums] = useState({ imei: "", eid: "", iccid: "" });
  const [lendo, setLendo] = useState<"" | "lendo" | "ok" | "nada">("");
  const [previa, setPrevia] = useState<string | null>(null);
  const arquivo = useRef<Blob | null>(null);

  if (s.ok) return <p className="tn-box tn-msg is-ok">✓ {s.message}</p>;
  if (!aberto) {
    return (
      <div className="tn-box">
        <button type="button" className="tn-open" onClick={() => setAberto(true)}>
          <ImageUp size={15} /> Cliente mandou pelo WhatsApp? Enviar por ele
        </button>
      </div>
    );
  }

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setPrevia(URL.createObjectURL(f));
    arquivo.current = await shrink(f).catch(() => f);
    setLendo("lendo");
    try {
      const found = await readNumbers(f);
      const achou = Boolean(found.imeis[0] || found.eid || found.iccid);
      setNums((n) => ({ imei: found.imeis[0] ?? n.imei, eid: found.eid ?? n.eid, iccid: found.iccid ?? n.iccid }));
      setLendo(achou ? "ok" : "nada");
    } catch {
      setLendo("nada");
    }
  };

  const enviar = (fd: FormData) => {
    if (arquivo.current) fd.set("print", new File([arquivo.current], "print.jpg", { type: "image/jpeg" }));
    a(fd);
  };

  const campo = (nome: "imei" | "eid" | "iccid", rotulo: string, max: number) => (
    <label>
      {rotulo}
      <input
        name={nome}
        inputMode="numeric"
        autoComplete="off"
        maxLength={max + 8}
        value={nums[nome]}
        onChange={(e) => setNums((n) => ({ ...n, [nome]: e.target.value }))}
        className="ae-num"
      />
      {s.errors?.[nome] && <small className="tn-msg is-err">{s.errors[nome]}</small>}
    </label>
  );

  return (
    <form action={enviar} className="tn-box tn-form ae-form">
      <input type="hidden" name="orderId" value={orderId} />
      <p>
        {esim ? "Anexe o print do *#06# que o cliente mandou" : "Anexe a foto do verso da embalagem do chip"} — os números são lidos da imagem.
        Confira antes de enviar. Depois, o contrato vai para o e-mail do cliente, como se ele tivesse enviado.
      </p>
      <label className="ae-file">
        <ImageUp size={16} /> {previa ? "Trocar imagem" : "Escolher imagem"}
        <input type="file" accept="image/*" onChange={(e) => escolher(e.target.files?.[0])} />
      </label>
      {previa && (
        // eslint-disable-next-line @next/next/no-img-element -- prévia local da imagem escolhida
        <img src={previa} alt="Prévia da imagem" className="ae-previa" />
      )}
      {lendo === "lendo" && (
        <p className="ae-lendo">
          <LoaderCircle size={14} className="animate-spin" /> Lendo os números da imagem…
        </p>
      )}
      {lendo === "ok" && <p className="ae-lendo">Números lidos da imagem. Confira com o print.</p>}
      {lendo === "nada" && <p className="ae-lendo">Não consegui ler os números. Digite olhando a imagem.</p>}
      {s.errors?.print && <small className="tn-msg is-err">{s.errors.print}</small>}
      {esim ? (
        <>
          {campo("eid", "EID (32 números)", 32)}
          {campo("imei", "IMEI (15 números — o primeiro)", 15)}
        </>
      ) : (
        <>
          {campo("iccid", "ICCID do chip (19 ou 20 números)", 20)}
          {campo("imei", "IMEI (opcional)", 15)}
        </>
      )}
      {s.needsConfirmation && (
        <label className="lm-check">
          <input type="checkbox" name="confirmWarnings" />
          <span>{s.errors?.confirmWarnings ?? "Conferi e está correto."}</span>
        </label>
      )}
      {s.message && <p className="tn-msg is-err">{s.message}</p>}
      <div className="tn-acts">
        <button type="submit" className="tn-ok" disabled={pending || lendo === "lendo"}>
          {pending ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />} Enviar dados do aparelho
        </button>
        <button type="button" className="tn-no" onClick={() => setAberto(false)} disabled={pending}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
