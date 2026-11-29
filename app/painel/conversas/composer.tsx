"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { SendHorizontal, FileText } from "lucide-react";
import type { InboxTemplate } from "@/lib/domain/whatsapp-templates";
import { renderPreview } from "@/lib/domain/whatsapp-templates";
import { sendReplyAction, sendTemplateAction, type SendState } from "./actions";

const novoNonce = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/** Caixa de resposta: texto livre (janela aberta) ou modelo aprovado (janela fechada). */
export function Composer({
  conversationId, windowOpen, templates, templatesError, optedOut,
}: { conversationId: string; windowOpen: boolean; templates: InboxTemplate[]; templatesError: string | null; optedOut: boolean }) {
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
        <TextForm conversationId={conversationId} />
      ) : (
        <TemplateForm conversationId={conversationId} templates={templates} templatesError={templatesError} windowOpen={windowOpen} />
      )}
    </div>
  );
}

function TextForm({ conversationId }: { conversationId: string }) {
  const [s, action, pending] = useActionState<SendState, FormData>(sendReplyAction, {});
  const [text, setText] = useState("");
  const [nonce, setNonce] = useState(novoNonce);
  const formRef = useRef<HTMLFormElement>(null);
  const [visto, setVisto] = useState<number | undefined>(undefined);
  if (s.sentAt && s.sentAt !== visto) {
    setVisto(s.sentAt);
    setText("");
    setNonce(novoNonce());
  }
  return (
    <form ref={formRef} action={action} className="cv-form">
      <input type="hidden" name="conversationId" value={conversationId} />
      <input type="hidden" name="nonce" value={nonce} />
      <textarea
        name="text"
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Escreva a resposta... (Enter envia, Shift+Enter pula linha)"
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (text.trim() && !pending) formRef.current?.requestSubmit();
          }
        }}
      />
      <button className="cv-send" disabled={pending || !text.trim()} aria-label="Enviar">
        <SendHorizontal size={18} />
      </button>
      {s.message && !s.ok && <p className="cv-err">{s.message}</p>}
    </form>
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
