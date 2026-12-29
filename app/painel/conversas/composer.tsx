"use client";

import Link from "@/app/painel/link";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, LoaderCircle, Mic, Paperclip, SendHorizontal, Square, Trash2, X } from "lucide-react";
import { relogio, useRecorder } from "./use-recorder";
import type { InboxTemplate } from "@/lib/domain/whatsapp-templates";
import { renderPreview } from "@/lib/domain/whatsapp-templates";
import { sendMediaAction, sendQuickReplyFileAction, sendReplyAction, sendTemplateAction, type SendState } from "./actions";

const novoNonce = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/** Caixa de resposta: texto, arquivo, áudio e respostas rápidas (24 h abertas); modelo aprovado (fechadas). */
export function Composer({
  conversationId, windowOpen, templates, templatesError, optedOut, quickReplies, firstName,
}: {
  conversationId: string; windowOpen: boolean; templates: InboxTemplate[]; templatesError: string | null; optedOut: boolean;
  quickReplies: QuickReplyChip[]; firstName: string;
}) {
  const [modelo, setModelo] = useState(false);
  return (
    <>
      {optedOut && <div className="wc-window closed">Este contato pediu para não receber mensagens (SAIR). Só responda se ele escrever de novo.</div>}
      {windowOpen && !modelo ? (
        <TextForm key={conversationId} conversationId={conversationId} quickReplies={quickReplies} firstName={firstName} onModelo={templates.length ? () => setModelo(true) : undefined} />
      ) : (
        <TemplateForm key={conversationId} conversationId={conversationId} templates={templates} templatesError={templatesError} windowOpen={windowOpen} onVoltar={windowOpen ? () => setModelo(false) : undefined} />
      )}
    </>
  );
}

type QuickReplyChip = { id: string; title: string; body: string | null; fileName: string | null; fileMime: string | null };

const tamanho = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const MAX_ENVIO = Math.floor(3.5 * 1024 * 1024);

/**
 * Mensagem livre (janela de 24 h aberta): texto, respostas rápidas (acima), anexo (clipe) e áudio
 * gravado (microfone). Cada envio leva um "nonce" para não sair 2 vezes num clique duplo.
 */
function TextForm({ conversationId, quickReplies, firstName, onModelo }: { conversationId: string; quickReplies: QuickReplyChip[]; firstName: string; onModelo?: () => void }) {
  const router = useRouter();
  const phone = usePhone();
  const [text, setText] = useRascunho(conversationId);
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
      if (r.ok) {
        limpar();
        router.refresh();
      }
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
    <div className="wc-composer">
      <div className="wc-quick" data-testid="quick-replies">
        {quickReplies.map((q) => (
          <button key={q.id} type="button" onClick={() => usarRapida(q)} title={q.body ?? q.fileName ?? ""}>
            {q.fileName && <Paperclip />}
            {q.title}
          </button>
        ))}
        <Link href="/painel/conversas/respostas" className="wc-quick-edit">
          {quickReplies.length ? "Editar respostas" : "+ Criar respostas rápidas"}
        </Link>
        {onModelo && (
          <button type="button" className="wc-quick-edit" onClick={onModelo}>
            <FileText /> Modelo aprovado
          </button>
        )}
      </div>

      {(arquivo || rapida?.fileName) && (
        <div className="wc-attach">
          <Paperclip />
          <span>
            {arquivo ? arquivo.name : rapida!.fileName}
            {arquivo && <small> · {tamanho(arquivo.size)}</small>}
          </span>
          <button type="button" onClick={() => (setArquivo(null), setRapida(null), inputFile.current && (inputFile.current.value = ""))} aria-label="Tirar anexo">
            <X />
          </button>
        </div>
      )}

      {rec.state === "pronto" && rec.url && (
        <div className="wc-attach is-audio">
          <Mic />
          <audio src={rec.url} controls preload="metadata" />
          <button type="button" onClick={rec.discard} aria-label="Descartar áudio">
            <Trash2 />
          </button>
        </div>
      )}

      <div className="wc-compose">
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
        <div className="wc-tools">
          <button type="button" className="wc-tool" onClick={() => inputFile.current?.click()} disabled={gravando || pending} aria-label="Anexar foto, PDF ou arquivo" title="Anexar foto, PDF ou arquivo">
            <Paperclip />
          </button>
          {gravando ? (
            <button type="button" className="wc-tool is-rec" onClick={rec.stop} aria-label="Parar gravação" title="Parar gravação">
              <Square />
            </button>
          ) : (
            <button type="button" className="wc-tool" onClick={rec.start} disabled={pending || Boolean(arquivo || rapida?.fileName)} aria-label="Gravar áudio" title="Gravar áudio">
              <Mic />
            </button>
          )}
        </div>
        {gravando ? (
          <div className="wc-recording">
            <span className="wc-dot" /> Gravando… {relogio(rec.seconds)}
            <button type="button" onClick={rec.discard}>Cancelar</button>
          </div>
        ) : (
          <textarea
            ref={caixa}
            name="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Resposta"
            placeholder={temAnexo ? (rec.state === "pronto" ? "Áudio pronto para enviar" : "Legenda (opcional)") : phone ? "Mensagem" : "Mensagem (Enter envia · Shift+Enter pula linha)"}
            disabled={rec.state === "pronto"}
            onKeyDown={(e) => {
              // No celular o Enter pula linha (como no WhatsApp); envia pelo botão
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !phone) {
                e.preventDefault();
                if (podeEnviar) enviar();
              }
            }}
          />
        )}
        <button type="button" className="wc-send ad-g-wa" disabled={!podeEnviar} onClick={enviar} aria-label="Enviar">
          {pending ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
        </button>
      </div>
      {(msg || rec.error) && <p className="wc-cerr">{msg ?? rec.error}</p>}
    </div>
  );
}

function TemplateForm({
  conversationId, templates, templatesError, windowOpen, onVoltar,
}: { conversationId: string; templates: InboxTemplate[]; templatesError: string | null; windowOpen: boolean; onVoltar?: () => void }) {
  const router = useRouter();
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
  useEffect(() => {
    if (s.ok) router.refresh();
  }, [s, router]);

  const aviso = windowOpen
    ? "Mensagem pronta aprovada pela Meta."
    : "Passaram 24h desde a última mensagem do cliente: pela regra da Meta, só dá para mandar um modelo aprovado. Quando ele responder, a conversa reabre.";
  return (
    <div className="wc-composer">
      <div className={`wc-window ${windowOpen ? "" : "closed"}`}>
        {aviso}
        {onVoltar && (
          <>
            {" "}
            <button type="button" className="wc-link" onClick={onVoltar}>Voltar para mensagem livre</button>
          </>
        )}
      </div>
      {templatesError ? (
        <p className="wc-cerr">{templatesError}</p>
      ) : !templates.length ? (
        <p className="wc-tpl-hint">Nenhum modelo aprovado ainda. Crie os modelos no WhatsApp Manager da Meta; depois de aprovados eles aparecem aqui.</p>
      ) : (
        <form action={action} className="wc-tpl">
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
            <div className="wc-tpl-vars">
              {t.variables.map((v) => (
                <label key={v}>
                  {`{{${v}}}`}
                  <input value={values[v] ?? ""} onChange={(e) => setValues((o) => ({ ...o, [v]: e.target.value }))} required />
                </label>
              ))}
            </div>
          )}
          <div className="wc-tpl-row">
            {t && <div className="wc-bub out">{renderPreview(t, values)}</div>}
            <button className="wc-send ad-g-wa" disabled={pending || !t} aria-label="Enviar modelo" title="Enviar modelo">
              {pending ? <LoaderCircle className="animate-spin" /> : <SendHorizontal />}
            </button>
          </div>
          {s.message && !s.ok && <p className="wc-cerr">{s.message}</p>}
        </form>
      )}
    </div>
  );
}

/**
 * Texto da resposta guardado no navegador (por conversa) enquanto você escreve: se a tela recarregar
 * ou der erro, o rascunho volta. Some quando a mensagem é enviada.
 */
function useRascunho(conversationId: string) {
  const chave = `gc-rascunho:${conversationId}`;
  const [text, setTextState] = useState("");
  // Depois de abrir a tela (no servidor não existe o rascunho), traz o que estava escrito
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        const salvo = window.sessionStorage.getItem(chave);
        if (salvo) setTextState((atual) => atual || salvo);
      } catch {
        // navegador sem armazenamento
      }
    });
    return () => cancelAnimationFrame(id);
  }, [chave]);
  const setText = (v: string | ((t: string) => string)) => {
    setTextState((atual) => {
      const novo = typeof v === "function" ? v(atual) : v;
      try {
        if (novo) window.sessionStorage.setItem(chave, novo);
        else window.sessionStorage.removeItem(chave);
      } catch {
        // navegador sem armazenamento: segue sem guardar
      }
      return novo;
    });
  };
  return [text, setText] as const;
}

/** Tela de celular (chat em tela cheia). */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 999px)");
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return phone;
}

/**
 * Mostra mensagens novas sem recarregar à toa: a cada poucos segundos pergunta ao servidor se algo
 * mudou (consulta pequena) e só então atualiza a tela. Se o banco demorar, ignora e tenta na próxima
 * (antes, uma falha aqui trocava a tela inteira pela de erro). Não atualiza enquanto você escreve ou grava.
 */
export function AutoRefresh({ ms = 5000, conversationId = null }: { ms?: number; conversationId?: string | null }) {
  const router = useRouter();
  const ultima = useRef<string | null>(null);
  useEffect(() => {
    let parado = false;
    let ocupado = false;
    const t = setInterval(async () => {
      if (parado || ocupado || document.visibilityState !== "visible") return;
      const el = document.activeElement as HTMLTextAreaElement | HTMLInputElement | null;
      const typing = (el?.tagName === "TEXTAREA" || el?.tagName === "INPUT") && Boolean(el.value);
      if (typing || document.querySelector(".wc-recording")) return;
      ocupado = true;
      try {
        // Pedido comum (não "ação" do Next): não entra na fila dos cliques e envios (D93)
        const r = await fetch(`/painel/conversas/novidade${conversationId ? `?c=${conversationId}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
        if (parado || !r.ok || r.redirected) return;
        const v = await r.text();
        if (ultima.current !== null && v !== ultima.current) router.refresh();
        ultima.current = v;
      } catch {
        // banco lento ou sem internet: tenta de novo na próxima volta, sem mexer na tela
      } finally {
        ocupado = false;
      }
    }, ms);
    return () => {
      parado = true;
      clearInterval(t);
    };
  }, [router, ms, conversationId]);
  return null;
}

/** Leva a conversa para a última mensagem. */
export function ScrollBottom({ dep }: { dep: string }) {
  useEffect(() => {
    const el = document.getElementById("wc-msgs");
    if (el) el.scrollTop = el.scrollHeight;
  }, [dep]);
  return null;
}
