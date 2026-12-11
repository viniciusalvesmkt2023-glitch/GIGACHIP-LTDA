/**
 * Depoimentos em vídeo na página de vendas (D74). O dono sobe o vídeo no YouTube (não listado ou
 * Shorts) e cola o link no painel; o site mostra a capa e só carrega o YouTube quando o visitante
 * toca para assistir (a página continua leve).
 */

export type Depoimento = {
  /** ID do vídeo no YouTube (11 caracteres). */
  video: string;
  /** Nome do cliente como vai aparecer (ex.: "Maria, Juazeiro do Norte"). */
  nome: string;
  /** Frase curta opcional embaixo do nome. */
  frase: string | null;
};

export const DEPOIMENTOS_KEY = "depoimentos_video";
export const DEPOIMENTOS_MAX = 30;
const ID = /^[A-Za-z0-9_-]{11}$/;

/** Tira o ID de qualquer link comum do YouTube (watch, youtu.be, shorts, embed, live) ou do próprio ID. */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (ID.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "").toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else {
      const m = u.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
      id = m?.[2] ?? null;
    }
  }
  return id && ID.test(id) ? id : null;
}

export const youtubeThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const youtubeEmbed = (id: string) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1`;

const limpa = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Valida o que veio do painel. Devolve a lista pronta ou os erros (em português, por linha). */
export function parseDepoimentos(raw: unknown): { lista: Depoimento[]; erros: string[] } {
  const erros: string[] = [];
  const lista: Depoimento[] = [];
  if (!Array.isArray(raw)) return { lista, erros: ["Lista inválida."] };
  if (raw.length > DEPOIMENTOS_MAX) erros.push(`No máximo ${DEPOIMENTOS_MAX} vídeos.`);
  const vistos = new Set<string>();
  raw.slice(0, DEPOIMENTOS_MAX).forEach((item, i) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const n = i + 1;
    const link = limpa(o.link ?? o.video, 300);
    const video = youtubeId(link);
    const nome = limpa(o.nome, 60);
    const frase = limpa(o.frase, 140) || null;
    if (!video) return erros.push(`Vídeo ${n}: link do YouTube inválido.`);
    if (vistos.has(video)) return erros.push(`Vídeo ${n}: esse vídeo já está na lista.`);
    if (!nome) return erros.push(`Vídeo ${n}: escreva o nome do cliente.`);
    vistos.add(video);
    lista.push({ video, nome, frase });
  });
  return { lista, erros };
}

/** Lê o que está salvo no banco sem quebrar a página se algo estiver estranho. */
export function depoimentosSalvos(value: unknown): Depoimento[] {
  return parseDepoimentos(value).lista;
}
