"use client";

import Link from "next/link";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";
import { FileText, LoaderCircle, Mic, Paperclip, SendHorizontal, Square, Trash2, X } from "lucide-react";
import { relogio, useRecorder } from "./use-recorder";
import type { InboxTemplate } from "@/lib/domain/whatsapp-templates";
import { renderPreview } from "@/lib/domain/whatsapp-templates";
import { sendMediaAction, sendQuickReplyFileAction, sendReplyAction, sendTemplateAction, type SendState } from "./actions";

const novoNonce = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/** Caixa de resposta: texto livre (janela aberta) ou modelo aprovado (janela fechada). */
export function Composer({
  conversationId, windowOpen, templates, templatesError, optedOut, quickReplies, firstName,
}: {
  conversationId: string; windowOpen: boolean; templates: InboxTemplate[]; templatesError: string | null; optedOut: boolean;
  quickReplies: QuickReplyChip[]; firstName: string;
}) {
  const [modo, setModo] = useState<"texto" | "modelo">(windowOpen ? "texto" : "modelo");
  return (
    <div className="cv-composer">
      {optedOut && <p className="cv-warn">Este contato pediu para não receber mensagens (SAIR). Só responda se ele escrever de novo.</p>}
      <div className="cv-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={modo === "texto"} className={modo === "texto" ? "is-on" : ""} onClick={() => setModo("texto")} disabled={!windowOpen}>
          Mensagem
        </button>
        <button type="button" role="tab" aria-selected={modo === "modelo"} className={modo === "modelo" ? "is-on" : ""} onClick={() => setModo("modelo")}>
          <FileText size={14} /> Modelo aprovado
        </button>
      </div>
      {modo === "texto" && windowOpen ? (
        <TextForm key={conversationId} conversationId={conversationId} quickReplies={quickReplies} firstName={firstName} />
      ) : (
        <TemplateForm conversationId={conversationId} templates={templates} templatesError={templatesError} windowOpen={windowOpen} />
      )}
    </div>
  );
}

type QuickReplyChip = { id: string; title: string; body: string | null; fileName: string | null; fileMime: string | null };

const tamanho = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const MAX_ENVIO = Math.floor(3.5 * 1024 * 1024);

/**
 * Mensagem livre (janela de 24 h aberta): texto, respostas rápidas (acima), anexo (clipe) e áudio
 * gravado (microfone). Cada envio leva um "nonce" para não sair 2 vezes num clique duplo.
 */
function TextForm({ conversationId, quickReplies, firstName }: { conversationId: string; quickReplies: QuickReplyChip[]; firstName: string }) {
  const [text, setText] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [rapida, setRapida] = useState<QuickReplyChip | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nonce = useRef(novoNonce());
  const inputFile = useRef<HTMLInputElement>(null);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const rec = useRecorder();

  const limpar = () => {
    setText("");
    setArquivo(null);
    setRapida(null);
    rec.discard();
    nonce.current = novoNonce();
    if (inputFile.current) inputFile.current.value = "";
  };

  const enviar = () => {
    if (pending) return;
    setMsg(null);
    const fd = new FormData();
    fd.set("conversationId", conversationId);
    fd.set("nonce", nonce.current);
    let acao: (p: SendState, fd: FormData) => Promise<SendState>;
    if (rec.state === "pronto" && rec.file) {
      fd.set("file", rec.file);
      fd.set("recording", "1");
      acao = sendMediaAction;
    } else if (arquivo) {
      fd.set("file", arquivo);
      fd.set("caption", text);
      acao = sendMediaAction;
    } else if (rapida?.fileName) {
      fd.set("quickReplyId", rapida.id);
      fd.set("caption", text);
      acao = sendQuickReplyFileAction;
    } else {
      if (!text.trim()) return;
      fd.set("text", text);
      acao = sendReplyAction;
    }
    start(async () => {
      const r = await acao({}, fd);
      if (r.ok) limpar();
      else setMsg(r.message ?? "Não foi possível enviar.");
    });
  };

  const usarRapida = (q: QuickReplyChip) => {
    setMsg(null);
    const corpo = (q.body ?? "").replaceAll("{nome}", firstName || "");
    if (q.fileName) {
      setArquivo(null);
      setRapida(q);
      setText(corpo);
    } else {
      setText((t) => (t.trim() ? `${t.trimEnd()}\n${corpo}` : corpo));
    }
    // Volta o cursor para a caixa: Enter envia (e não repete a resposta rápida)
    requestAnimationFrame(() => caixa.current?.focus());
  };

  const gravando = rec.state === "gravando";
  const temAnexo = Boolean(arquivo || rapida?.fileName || rec.state === "pronto");
  const podeEnviar = !pending && !gravando && (temAnexo || Boolean(text.trim()));

  return (
    <div className="cv-form-wrap">
      <div className="cv-quick">
        {quickReplies.map((q) => (
          <button key={q.id} type="button" onClick={() => usarRapida(q)} title={q.body ?? q.fileName ?? ""}>
            {q.fileName ? <Paperclip size={12} /> : null}
            {q.title}
          </button>
        ))}
        <Link href="/painel/conversas/respostas" className="cv-quick-edit">
          {quickReplies.length ? "Editar respostas" : "+ Criar respostas rápidas"}
        </Link>
      </div>

      {(arquivo || rapida?.fileName) && (
        <div className="cv-anexo">
          <Paperclip size={14} />
          <span>
            {arquivo ? arquivo.name : rapida!.fileName}
            {arquivo && <small> · {tamanho(arquivo.size)}</small>}
          </span>
          <button type="button" onClick={() => (setArquivo(null), setRapida(null), inputFile.current && (inputFile.current.value = ""))} aria-label="Tirar anexo">
            <X size={14} />
          </button>
        </div>
      )}

      {rec.state === "pronto" && rec.url && (
        <div className="cv-anexo is-audio">
          <Mic size={14} />
          <audio src={rec.url} controls preload="metadata" />
          <button type="button" onClick={rec.discard} aria-label="Descartar áudio">
            <Trash2 size={14} />
          </button>
        </div>
      )}

      <div className="cv-form">
        <input
          ref={inputFile}
          type="file"
          hidden
          accept="image/jpeg,image/png,application/pdf,video/mp4,audio/*,.doc,.docx,.xls,.xlsx,.txt,.csv"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setMsg(null);
            if (f && f.size > MAX_ENVIO) {
              setMsg(`Arquivo muito grande (${tamanho(f.size)}). O máximo pelo painel é 3,5 MB.`);
              e.target.value = "";
              return;
            }
            setRapida(null);
            setArquivo(f);
          }}
        />
        <div className="cv-tools">
          <button type="button" className="cv-tool" onClick={() => inputFile.current?.click()} disabled={gravando || pending} aria-label="Anexar foto, PDF ou arquivo" title="Anexar foto, PDF ou arquivo">
            <Paperclip size={18} />
          </button>
          {gravando ? (
            <button type="button" className="cv-tool is-rec" onClick={rec.stop} aria-label="Parar gravação" title="Parar gravação">
              <Square size={16} />
            </button>
          ) : (
            <button type="button" className="cv-tool" onClick={rec.start} disabled={pending || Boolean(arquivo || rapida?.fileName)} aria-label="Gravar áudio" title="Gravar áudio">
              <Mic size={18} />
            </button>
          )}
        </div>
        {gravando ? (
          <div className="cv-gravando">
            <span className="cv-dot" /> Gravando… {relogio(rec.seconds)}
            <button type="button" onClick={rec.discard}>Cancelar</button>
          </div>
        ) : (
          <textarea
            ref={caixa}
            name="text"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={temAnexo ? (rec.state === "pronto" ? "Áudio pronto para enviar" : "Legenda (opcional)") : "Escreva a resposta... (Enter envia, Shift+Enter pula linha)"}
            disabled={rec.state === "pronto"}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (podeEnviar) enviar();
              }
            }}
          />
        )}
        <button type="button" className="cv-send" disabled={!podeEnviar} onClick={enviar} aria-label="Enviar">
          {pending ? <LoaderCircle size={18} className="animate-spin" /> : <SendHorizontal size={18} />}
        </button>
        {(msg || rec.error) && <p className="cv-err">{msg ?? rec.error}</p>}
      </div>
    </div>
  );
}

function TemplateForm({ conversationId, templates, templatesError, windowOpen }: { conversationId: string; templates: InboxTemplate[]; templatesError: string | null; windowOpen: boolean }) {
  const [s, action, pending] = useActionState<SendState, FormData>(sendTemplateAction, {});
  const [key, setKey] = useState(templates[0] ? `${templates[0].name}|${templates[0].language}` : "");
  const [values, setValues] = useState<Record<string, string>>({});
  const [nonce, setNonce] = useState(novoNonce);
  const t = useMemo(() => templates.find((x) => `${x.name}|${x.language}` === key) ?? null, [templates, key]);
  const [visto, setVisto] = useState<number | undefined>(undefined);
  if (s.sentAt && s.sentAt !== visto) {
    setVisto(s.sentAt);
    setValues({});
    setNonce(novoNonce());
  }

  if (templatesError) return <p className="cv-err">{templatesError}</p>;
  if (!templates.length) {
    return <p className="cv-hint">Nenhum modelo aprovado ainda. Crie os modelos no WhatsApp Manager da Meta; depois de aprovados eles aparecem aqui.</p>;
  }
  return (
    <form action={action} className="cv-tpl">
      {!windowOpen && <p className="cv-hint">Passaram 24 h desde a última mensagem do cliente: a Meta só deixa mandar modelo aprovado. Quando ele responder, a conversa reabre.</p>}
      <input type="hidden" name="conversationId" value={conversationId} />
      <input type="hidden" name="nonce" value={nonce} />
      <input type="hidden" name="name" value={t?.name ?? ""} />
      <input type="hidden" name="language" value={t?.language ?? ""} />
      <input type="hidden" name="values" value={JSON.stringify(values)} />
      <select
        value={key}
        onChange={(e) => {
          setKey(e.target.value);
          setValues({});
        }}
        aria-label="Modelo"
      >
        {templates.map((x) => (
          <option key={`${x.name}|${x.language}`} value={`${x.name}|${x.language}`}>
            {x.name} ({x.language}){x.category ? ` · ${x.category.toLowerCase()}` : ""}
          </option>
        ))}
      </select>
      {t && t.variables.length > 0 && (
        <div className="cv-vars">
          {t.variables.map((v) => (
            <label key={v}>
              {`{{${v}}}`}
              <input value={values[v] ?? ""} onChange={(e) => setValues((o) => ({ ...o, [v]: e.target.value }))} required />
            </label>
          ))}
        </div>
      )}
      {t && <pre className="cv-preview">{renderPreview(t, values)}</pre>}
      <button className="cv-send-tpl" disabled={pending || !t}>
        {pending ? "Enviando..." : "Enviar modelo"}
      </button>
      {s.message && <p className={s.ok ? "cv-ok" : "cv-err"}>{s.message}</p>}
    </form>
  );
}
