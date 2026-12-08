"use client";

import { useActionState, useRef, useState } from "react";
import { FileText, LoaderCircle, RefreshCw, Send, UploadCloud, X } from "lucide-react";
import type { FormState } from "../actions";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

const tamanho = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const ACEITOS = ["application/pdf", "image/png", "image/jpeg"];

/**
 * Envio do QR code do eSIM (D52/D60): arrastar ou escolher o PDF da Vivo (ou imagem), ver o arquivo
 * escolhido e mandar pelo WhatsApp. Depois de enviado, fica recolhido em "Trocar e reenviar".
 */
export function QrUpload({ action, orderId, resend }: { action: Action; orderId: string; resend: boolean }) {
  const [s, a, pending] = useActionState<FormState, FormData>(action, {});
  const [aberto, setAberto] = useState(!resend);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Enviou certo: fecha a área de envio e limpa o arquivo (a confirmação aparece no botão recolhido)
  const [visto, setVisto] = useState<FormState>(s);
  if (s !== visto) {
    setVisto(s);
    if (s.ok) {
      setAberto(false);
      setArquivo(null);
    }
  }

  const escolher = (f: File | null) => {
    setErro(null);
    if (!f) return setArquivo(null);
    if (!ACEITOS.includes(f.type)) return setErro("Envie o PDF da Vivo (ou uma imagem PNG/JPG).");
    if (f.size > 3.5 * 1024 * 1024) return setErro(`Arquivo muito grande (${tamanho(f.size)}). O máximo é 3,5 MB.`);
    setArquivo(f);
    // Coloca o arquivo arrastado no campo do formulário
    if (input.current) {
      const dt = new DataTransfer();
      dt.items.add(f);
      input.current.files = dt.files;
    }
  };

  if (!aberto) {
    return (
      <div className="qu-row">
        <button type="button" className="od2-btn" onClick={() => setAberto(true)}>
          <RefreshCw size={15} /> Trocar e reenviar o QR code
        </button>
        {s.ok && s.message && <p className="qu-ok">✓ {s.message}</p>}
      </div>
    );
  }

  return (
    <form action={a} className="qu">
      <input type="hidden" name="orderId" value={orderId} />
      <label
        className={`qu-drop ${arrastando ? "is-over" : ""} ${arquivo ? "has-file" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={(e) => {
          e.preventDefault();
          setArrastando(false);
          escolher(e.dataTransfer.files?.[0] ?? null);
        }}
      >
        <input ref={input} name="qr" type="file" required accept="application/pdf,image/png,image/jpeg" className="qu-input" onChange={(e) => escolher(e.target.files?.[0] ?? null)} />
        {arquivo ? (
          <span className="qu-file">
            <span className="qu-file-ic">
              <FileText size={22} />
            </span>
            <span className="qu-file-t">
              <b>{arquivo.name}</b>
              <small>{tamanho(arquivo.size)} · pronto para enviar</small>
            </span>
            <button
              type="button"
              className="qu-x"
              aria-label="Tirar arquivo"
              onClick={(e) => {
                e.preventDefault();
                setArquivo(null);
                if (input.current) input.current.value = "";
              }}
            >
              <X size={15} />
            </button>
          </span>
        ) : (
          <span className="qu-empty">
            <span className="qu-cloud">
              <UploadCloud size={26} />
            </span>
            <b>Arraste aqui o PDF da Vivo com o QR code</b>
            <small>ou clique para escolher · PDF, PNG ou JPG até 3,5 MB</small>
          </span>
        )}
      </label>
      {(erro || (s.message && !s.ok)) && <p className="qu-err">{erro ?? s.message}</p>}
      {s.ok && s.message && <p className="qu-ok">✓ {s.message}</p>}
      <div className="qu-row">
        <button className="qu-send" disabled={pending || !arquivo}>
          {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={16} />}
          {pending ? "Enviando..." : resend ? "Reenviar QR code no WhatsApp" : "Enviar QR code no WhatsApp"}
        </button>
        {resend && (
          <button type="button" className="qu-cancel" onClick={() => setAberto(false)} disabled={pending}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
