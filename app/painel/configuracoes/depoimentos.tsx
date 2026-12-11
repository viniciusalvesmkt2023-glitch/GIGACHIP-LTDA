"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp, ExternalLink, Plus, Trash2 } from "lucide-react";
import { DEPOIMENTOS_MAX, youtubeId, youtubeThumb, type Depoimento } from "@/lib/domain/depoimentos";
import type { FormState } from "../actions";

type Action = (p: FormState, fd: FormData) => Promise<FormState>;
type Linha = { key: number; link: string; nome: string; frase: string };

let seq = 0;
const linha = (d?: Depoimento): Linha => ({
  key: ++seq,
  link: d ? `https://youtube.com/shorts/${d.video}` : "",
  nome: d?.nome ?? "",
  frase: d?.frase ?? "",
});

/** Editor dos depoimentos em vídeo (D74): link do YouTube + nome + frase, com ordem. */
export function DepoimentosEditor({ action, initial }: { action: Action; initial: Depoimento[] }) {
  const [s, a, pending] = useActionState(action, {});
  const [linhas, setLinhas] = useState<Linha[]>(() => initial.map(linha));
  const set = (key: number, patch: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const mover = (i: number, d: -1 | 1) =>
    setLinhas((ls) => {
      const j = i + d;
      if (j < 0 || j >= ls.length) return ls;
      const c = [...ls];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
  const payload = JSON.stringify(linhas.map((l) => ({ link: l.link, nome: l.nome, frase: l.frase })));

  return (
    <form action={a} className="dp">
      <input type="hidden" name="lista" value={payload} />
      {linhas.length === 0 && <p className="rp-empty">Nenhum vídeo ainda — a seção não aparece no site.</p>}
      {linhas.map((l, i) => {
        const id = youtubeId(l.link);
        return (
          <div key={l.key} className="dp-item">
            <div className="dp-thumb">
              {id ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={youtubeThumb(id)} alt="" loading="lazy" />
              ) : (
                <span>{l.link.trim() ? "Link inválido" : "Cole o link"}</span>
              )}
            </div>
            <div className="dp-fields">
              <label className="rp-field">
                <span>Link do YouTube</span>
                <input
                  value={l.link}
                  onChange={(e) => set(l.key, { link: e.target.value })}
                  placeholder="https://youtube.com/shorts/..."
                  inputMode="url"
                  maxLength={300}
                  aria-invalid={!!l.link.trim() && !id}
                />
              </label>
              <label className="rp-field">
                <span>Identificação <em>(só no painel)</em></span>
                <input value={l.nome} onChange={(e) => set(l.key, { nome: e.target.value })} placeholder="Ex.: Pedido #27 — não aparece no site" maxLength={60} />
              </label>
              <label className="rp-field">
                <span>Frase sobre o vídeo <em>(opcional)</em></span>
                <input value={l.frase} onChange={(e) => set(l.key, { frase: e.target.value })} placeholder="Ex.: Internet rápida e sem fidelidade" maxLength={140} />
              </label>
            </div>
            <div className="dp-tools">
              <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir" title="Subir"><ArrowUp size={16} /></button>
              <button type="button" onClick={() => mover(i, 1)} disabled={i === linhas.length - 1} aria-label="Descer" title="Descer"><ArrowDown size={16} /></button>
              {id && (
                <a href={`https://youtube.com/shorts/${id}`} target="_blank" rel="noreferrer" aria-label="Abrir no YouTube" title="Abrir no YouTube"><ExternalLink size={16} /></a>
              )}
              <button
                type="button"
                className="dp-del"
                onClick={() => setLinhas((ls) => ls.filter((x) => x.key !== l.key))}
                aria-label="Tirar este vídeo"
                title="Tirar este vídeo"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        );
      })}
      {linhas.length < DEPOIMENTOS_MAX && (
        <button type="button" className="rp-add" onClick={() => setLinhas((ls) => [...ls, linha()])}>
          <Plus size={16} /> Adicionar vídeo
        </button>
      )}

      {s.message && (
        <p role="alert" className={`rounded-xl p-3 text-sm ${s.ok ? "bg-green-50 text-success" : "bg-red-50 text-danger"}`}>{s.message}</p>
      )}
      <div className="rp-actions">
        <button disabled={pending} className="rp-save">{pending ? "Salvando..." : "Salvar depoimentos"}</button>
      </div>
    </form>
  );
}
