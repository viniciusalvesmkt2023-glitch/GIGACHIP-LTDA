"use client";

import { useActionState, useState } from "react";
import { Paperclip } from "lucide-react";
import { saveQuickReplyAction, type SendState } from "../actions";

/** Criar / editar uma resposta rápida: nome do botão, texto ({nome} = primeiro nome) e arquivo opcional. */
export function QuickReplyForm({
  reply,
}: { reply?: { id: string; title: string; body: string | null; fileName: string | null } }) {
  const [s, action, pending] = useActionState<SendState, FormData>(saveQuickReplyAction, {});
  const [visto, setVisto] = useState<number | undefined>(undefined);
  const [chave, setChave] = useState(0);
  const [removeFile, setRemoveFile] = useState(false);
  if (s.sentAt && s.sentAt !== visto) {
    setVisto(s.sentAt);
    if (!reply) setChave((k) => k + 1); // limpa o formulário de "nova resposta"
  }
  return (
    <form key={chave} action={action} className="wc-edit wc-qr-form">
      {reply && <input type="hidden" name="id" value={reply.id} />}
      <label className="wc-qr-field">
        <span>Nome do botão</span>
        <input name="title" required maxLength={40} defaultValue={reply?.title} placeholder="Ex.: Planos, Chave PIX, Boas-vindas" />
      </label>
      <label className="wc-qr-field">
        <span>Texto</span>
        <textarea name="body" maxLength={4096} defaultValue={reply?.body ?? ""} placeholder="Ex.: Oi, {nome}! Segue o link dos planos: https://www.gigachip.com.br" />
      </label>
      <small>
        Use <code>{"{nome}"}</code> para colocar o primeiro nome do cliente. Com arquivo, o texto vai como legenda.
      </small>
      <label className="wc-qr-field">
        <span>{reply?.fileName ? "Trocar arquivo" : "Arquivo (opcional, até 3,5 MB)"}</span>
        <input type="file" name="file" accept="image/jpeg,image/png,application/pdf,video/mp4,audio/*,.doc,.docx,.xls,.xlsx,.txt,.csv" />
      </label>
      {reply?.fileName && (
        <label className="wc-qr-check">
          <input type="checkbox" checked={removeFile} onChange={(e) => setRemoveFile(e.target.checked)} />
          <Paperclip /> Tirar o arquivo atual ({reply.fileName})
          {removeFile && <input type="hidden" name="removeFile" value="1" />}
        </label>
      )}
      {s.message && !s.ok && <p className="wc-err" style={{ margin: 0 }}>{s.message}</p>}
      {s.ok && <p className="wc-ok" style={{ margin: 0 }}>✓ Salvo. Já aparece no chat.</p>}
      <button className="wc-btn ad-g-brand" disabled={pending} style={{ justifySelf: "start" }}>
        {pending ? "Salvando..." : reply ? "Salvar alterações" : "Criar resposta"}
      </button>
    </form>
  );
}
