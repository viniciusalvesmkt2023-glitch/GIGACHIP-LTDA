/* Bolha de mensagem do WhatsApp — trazida do HoraBoa (mesmo dono), D49. */
export type BubbleMedia = { id: string; kind: string; status: string; mime: string | null; name: string | null; size: number | null; voice: boolean; caption: string | null };

const fileSize = (n: number | null) => (!n ? "" : n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Foto, figurinha, áudio, vídeo ou documento dentro da bolha. */
function Media({ m }: { m: BubbleMedia }) {
  const src = `/painel/conversas/midia/${m.id}`;
  if (m.status === "pendente") return <span className="wc-media-wait">Carregando arquivo…</span>;
  if (m.status === "grande") return <span className="wc-media-wait">Arquivo grande ({fileSize(m.size)}): abra no celular.</span>;
  if (m.status !== "ok") return <span className="wc-media-wait">Não foi possível baixar este arquivo da Meta.</span>;
  if (m.kind === "image" || m.kind === "sticker") {
    return (
      <a href={src} target="_blank" rel="noopener noreferrer" className={m.kind === "sticker" ? "wc-sticker" : "wc-photo"}>
        {/* eslint-disable-next-line @next/next/no-img-element -- arquivo protegido servido pelo painel */}
        <img src={src} alt={m.kind === "sticker" ? "Figurinha" : "Foto"} loading="lazy" />
      </a>
    );
  }
  if (m.kind === "audio") {
    return (
      <span className="wc-audio">
        {m.voice && <small>🎤 Mensagem de voz</small>}
        <audio src={src} controls preload="metadata" />
      </span>
    );
  }
  if (m.kind === "video") return <video src={src} controls preload="metadata" className="wc-video" />;
  return (
    <a href={`${src}?baixar=1`} className="wc-doc">
      <span>📄</span>
      <span>
        <b>{m.name ?? "Documento"}</b>
        <small>{[m.mime?.split("/")[1]?.toUpperCase(), fileSize(m.size)].filter(Boolean).join(" · ")} · baixar</small>
      </span>
    </a>
  );
}

/** Formatação do WhatsApp: *negrito*, _itálico_ e ~riscado~ (sem HTML: só texto). */
export function waFormat(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(re)) {
    const idx = m.index ?? 0;
    // só formata quando o marcador não está colado numa letra (como o WhatsApp)
    const before = text[idx - 1];
    if (before && /[\p{L}\p{N}]/u.test(before)) continue;
    if (idx > last) out.push(text.slice(last, idx));
    const inner = m[0].slice(1, -1);
    const k = `f${i++}`;
    out.push(m[0][0] === "*" ? <b key={k}>{inner}</b> : m[0][0] === "_" ? <i key={k}>{inner}</i> : <s key={k}>{inner}</s>);
    last = idx + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Bolha de mensagem do WhatsApp. */
export function WaBubble({
  body, out, time, tag, from, failed, error, media, read,
}: {
  body: string;
  out?: boolean;
  time?: string;
  tag?: string;
  from?: string;
  failed?: boolean;
  error?: string | null;
  media?: BubbleMedia | null;
  read?: boolean;
}) {
  // Com arquivo, o texto da bolha é só a legenda (o rótulo "📷 Foto" é para a lista)
  const text = media ? (media.caption ?? "") : body;
  return (
    <div className={`wc-bub ${out ? "out" : ""} ${failed ? "fail" : ""} ${media?.kind === "sticker" && media.status === "ok" ? "is-sticker" : ""}`}>
      {from && <span className="wc-from">{from}</span>}
      {tag && (
        <>
          <span className="wc-tag">{tag}</span>
          <br />
        </>
      )}
      {media && <Media m={media} />}
      {waFormat(text)}
      {time && <span className={`wc-tm ${read ? "read" : ""}`}>{time}</span>}
      {failed && <span className="wc-errtx">Não entregue{error ? `: ${error}` : ""}</span>}
    </div>
  );
}
