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
  if (s.sentAt && s.sentAt !== visto) {
    setVisto(s.sentAt);
    if (!reply) setChave((k) => k + 1); // limpa o formulário de "nova resposta"
  }
  return (
    <form key={chave} action={action} className="rr-form">
      {reply && <input type="hidden" name="id" value={reply.id} />}
      <label>
        Nome do botão
        <input name="title" required maxLength={40} defaultValue={reply?.title} placeholder="Ex.: Planos, Chave PIX, Boas-vindas" />
      </label>
      <label>
        Texto <small>(use {"{nome}"} para o primeiro nome do cliente)</small>
        <textarea name="body" rows={3} maxLength={4096} defaultValue={reply?.body ?? ""} placeholder="Olá {nome}! ..." />
      </label>
      <div className="rr-file">
        {reply?.fileName ? (
          <span>
            <Paperclip size={14} /> {reply.fileName}
            <label className="rr-remove">
              <input type="checkbox" name="removeFile" value="1" /> tirar arquivo
            </label>
          </span>
        ) : null}
        <label>
          {reply?.fileName ? "Trocar arquivo" : "Arquivo (opcional)"} <small>foto JPG/PNG, PDF, áudio ou vídeo MP4 · até 3,5 MB</small>
          <input type="file" name="file" accept="image/jpeg,image/png,application/pdf,video/mp4,audio/*,.doc,.docx,.xls,.xlsx" />
        </label>
      </div>
      <button disabled={pending}>{pending ? "Salvando..." : reply ? "Salvar" : "Criar resposta"}</button>
      {s.message && <p className={s.ok ? "rr-ok" : "rr-err"}>{s.message}</p>}
    </form>
  );
}
