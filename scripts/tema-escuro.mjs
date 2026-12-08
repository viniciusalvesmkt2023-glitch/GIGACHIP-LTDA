// Gera o modo escuro do painel (D66) a partir dos estilos claros.
//
//   npm run tema:escuro          → reescreve app/painel/tema-escuro.css
//
// Para cada regra dos arquivos .css do painel, copia só as propriedades de cor, com o seletor
// precedido de html[data-tema="escuro"], e troca cada cor por uma equivalente para fundo escuro:
// fundos claros viram escuros, textos escuros viram claros, bordas claras viram cinza-azuladas e
// as cores fortes da marca (azul, verde, vermelho dos botões e etiquetas) continuam as mesmas.
// As cores são trocadas no espaço OKLCH (mantém o tom, só muda a claridade).
//
// Mexeu em algum .css do painel? Rode o comando acima. O teste tests/unit/tema-escuro.test.ts
// avisa se o arquivo gerado ficou desatualizado.

import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const PAINEL = join(RAIZ, "app/painel");
export const SAIDA = join(PAINEL, "tema-escuro.css");
const ESCURO = 'html[data-tema="escuro"]';

// Ordem igual à do painel (o menu primeiro, depois as telas)
const ORDEM = ["panel.css", "visao-geral.css", "pedidos/pedidos.css", "linhas/linhas.css", "inadimplencia/inadimplencia.css", "integracoes/integracoes.css", "conversas/conversas.css", "funis/funis.css"];
// A tela de entrar/2FA fica sempre clara
const FORA = new Set(["auth.css", "tema-escuro.css"]);

function arquivosCss() {
  const todos = [];
  const andar = (dir) => {
    for (const nome of readdirSync(dir).sort()) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) andar(p);
      else if (nome.endsWith(".css") && !FORA.has(nome)) todos.push(relative(PAINEL, p).split("\\").join("/"));
    }
  };
  andar(PAINEL);
  return [...ORDEM.filter((f) => todos.includes(f)), ...todos.filter((f) => !ORDEM.includes(f))];
}

// ------------------------------------------------------------------ paleta do escuro
// card = claridade dos cartões (o que era branco); pagina = fundo da página; c/h = quanto de cor
// (e qual tom) os cinzas levam; texto = claridade do texto principal (D67).
export const PALETAS = {
  suave: { card: 0.275, pagina: 0.235, c: 0.012, h: 255, texto: 0.88 },
  grafite: { card: 0.255, pagina: 0.205, c: 0.003, h: 255, texto: 0.88 },
  marinho: { card: 0.265, pagina: 0.215, c: 0.032, h: 258, texto: 0.9 },
};
const P = PALETAS[process.env.TEMA_PALETA ?? "marinho"] ?? PALETAS.marinho;

// ------------------------------------------------------------------ cores (sRGB ⇄ OKLCH)

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbParaOklch([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(a, bb), H: (Math.atan2(bb, a) * 180) / Math.PI };
}

function oklchParaRgb({ L, C, H }) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [R, G, B].map((v) => Math.round(Math.min(1, Math.max(0, gam(v))) * 255));
}

const hex2 = (n) => n.toString(16).padStart(2, "0");
function escrever([r, g, b], a) {
  if (a >= 1) return `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  return `rgb(${r} ${g} ${b} / ${Math.round(a * 1000) / 1000})`;
}

/** Troca uma cor conforme o papel dela: fundo, texto, borda, sombra ou automático. */
export function corEscura(rgb, alpha, papel) {
  const o = rgbParaOklch(rgb);
  const { L } = o;
  // Escuro "suave" (D67): cinza-azulado em vez de quase preto, texto sem branco puro e cores
  // menos saturadas — cansa menos a vista em horas de atendimento.
  const neutro = (x) => (x.C < 0.02 ? { ...x, C: P.c, H: P.h } : x);
  const texto = () => ({ ...o, L: P.texto + 0.02 - 0.42 * L, C: o.C * 0.85 });
  const fundo = () => neutro({ ...o, L: P.card + (1 - L) * 0.8, C: Math.min(o.C * 0.8, 0.035) });

  if (papel === "sombra") {
    // Só o "anel" branco em volta de marcas vira cor de fundo; sombras escuras ficam
    return L > 0.85 && alpha > 0.5 ? escrever(oklchParaRgb(fundo()), alpha) : null;
  }
  // Camadas escuras transparentes (hover, linhas finas, pontinhos) clareiam em vez de escurecer
  if (alpha < 0.6 && L < 0.45) return escrever(oklchParaRgb(texto()), alpha);

  let p = papel;
  if (p === "auto") p = L > 0.75 ? "fundo" : L < 0.45 ? "texto" : "manter";
  if (p === "fundo") {
    if (L > 0.75) return escrever(oklchParaRgb(fundo()), alpha);
    if (L < 0.45) return escrever(oklchParaRgb({ ...o, L: Math.max(L, 0.32) }), alpha);
    // Cores fortes (botões, cartões em degradê): um pouco mais calmas, texto branco continua legível
    if (o.C > 0.08) return escrever(oklchParaRgb({ ...o, L: L * 0.92, C: o.C * 0.85 }), alpha);
    return null;
  }
  if (p === "texto") return L < 0.75 ? escrever(oklchParaRgb(texto()), alpha) : null;
  if (p === "borda") {
    // Borda branca = "vão" entre marcas: some no fundo escuro
    if (L > 0.98 && alpha > 0.9) return escrever(oklchParaRgb(fundo()), alpha);
    if (L > 0.8) return escrever(oklchParaRgb(neutro({ ...o, L: P.card + 0.085 + (1 - L) * 0.5, C: Math.min(o.C * 0.8, 0.04) })), alpha);
    if (L < 0.45) return escrever(oklchParaRgb(texto()), alpha);
    return null;
  }
  return null;
}

// ------------------------------------------------------------------ leitura das cores no CSS

const NOMES = { white: [255, 255, 255], black: [0, 0, 0] };
const COR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;

function lerCor(t) {
  if (t[0] === "#") {
    let h = t.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    if (h.length !== 6 && h.length !== 8) return null;
    const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return { rgb: n, a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1 };
  }
  if (NOMES[t]) return { rgb: NOMES[t], a: 1 };
  const nums = t.replace(/^rgba?\(|\)$/g, "").split(/[\s,/]+/).filter(Boolean);
  if (nums.length < 3) return null;
  const v = nums.map((x) => (x.endsWith("%") ? (parseFloat(x) / 100) * (x === nums[3] ? 1 : 255) : parseFloat(x)));
  if (v.some((x) => Number.isNaN(x))) return null;
  return { rgb: v.slice(0, 3).map(Math.round), a: v[3] ?? 1 };
}

function trocarCores(valor, papel) {
  return valor.replace(COR, (t) => {
    const c = lerCor(t);
    if (!c) return t;
    return corEscura(c.rgb, c.a, papel) ?? t;
  });
}

function papelDa(prop) {
  const p = prop.toLowerCase();
  if (p.startsWith("--")) {
    if (/shadow/.test(p)) return "sombra";
    if (/line|border/.test(p)) return "borda";
    if (/gradient|navy|neon|blue|^--b$|^--bl$|^--bd$|^--wa$|good/.test(p)) return null;
    return "auto";
  }
  if (p === "color" || p === "caret-color" || p === "text-decoration-color" || p === "-webkit-text-fill-color" || p === "column-rule-color") return "texto";
  if (p === "background" || p === "background-color" || p === "background-image") return "fundo";
  if (p.startsWith("border") && !/radius|width|style|spacing|collapse|image/.test(p)) return "borda";
  if (p === "outline" || p === "outline-color") return "borda";
  if (p === "box-shadow" || p === "text-shadow" || p === "filter") return "sombra";
  if (p === "fill" || p === "stroke" || p === "accent-color" || p === "scrollbar-color") return "auto";
  return null;
}

const prefixar = (sel) =>
  sel
    .split(/,(?![^(]*\))/)
    .map((s) => s.trim())
    .map((s) => (s.startsWith(":root") ? s.replace(":root", ESCURO) : s.startsWith("html") ? s.replace(/^html/, ESCURO) : `${ESCURO} ${s}`))
    .join(",\n");

/** Gera o CSS escuro a partir de um CSS claro. */
export function gerarDe(css, origem = "") {
  const raiz = postcss.parse(css, { from: origem || undefined });
  const saida = postcss.root();
  const copiar = (no, destino) => {
    no.each((filho) => {
      if (filho.type === "rule") {
        if (filho.parent?.type === "atrule" && /keyframes/i.test(filho.parent.name)) return;
        const decls = [];
        filho.each((d) => {
          if (d.type !== "decl") return;
          const papel = papelDa(d.prop);
          if (!papel) return;
          // Copia mesmo sem cor (inherit, var(...)): mantém a ordem de quem vence quem
          const novo = trocarCores(d.value, papel);
          if (papel === "sombra" && novo === d.value) return;
          if (d.prop.startsWith("--") && novo === d.value) return;
          decls.push(postcss.decl({ prop: d.prop, value: novo, important: d.important }));
        });
        if (decls.length) destino.append(postcss.rule({ selector: prefixar(filho.selector), nodes: decls }));
      } else if (filho.type === "atrule" && /^(media|supports|container|layer)$/i.test(filho.name)) {
        const at = postcss.atRule({ name: filho.name, params: filho.params });
        copiar(filho, at);
        if (at.nodes?.length) destino.append(at);
      }
    });
  };
  copiar(raiz, saida);
  return saida.toString();
}

const cor = (L, c = P.c, h = P.h) => escrever(oklchParaRgb({ L, C: c, H: h }), 1);
const K = {
  card: cor(P.card),
  pagina: cor(P.pagina),
  hover: cor(P.card + 0.035),
  borda: cor(P.card + 0.095),
  texto: cor(P.texto, Math.min(P.c, 0.012)),
  muted: cor(0.68, Math.min(P.c * 1.6, 0.03)),
  brandSoft: cor(P.card + 0.03, 0.035, 240),
  wa: cor(P.pagina + 0.01, 0.012, 220),
  balaoIn: cor(P.card + 0.05, 0.012, 220),
};
const MANUAL = `/* ---- ajustes feitos à mão (fundo da página, Tailwind e campos) ---- */
${ESCURO} {
  color-scheme: dark;
  --background: ${K.card};
  --foreground: ${K.texto};
  --muted: ${K.muted};
  --surface: ${K.pagina};
  --border: ${K.borda};
  --brand-soft: ${K.brandSoft};
}
${ESCURO} body {
  background: ${K.pagina};
}
${ESCURO} .pn-root {
  background:
    radial-gradient(60% 40% at 70% 0%, rgb(1 186 254 / 0.04), transparent 70%),
    ${K.pagina};
}
${ESCURO} .pn-main .bg-white,
${ESCURO} .bg-white {
  background-color: ${K.card};
}
${ESCURO} .text-foreground,
${ESCURO} .text-ink {
  color: ${K.texto};
}
${ESCURO} .border-border {
  border-color: ${K.borda};
}
${ESCURO} .bg-surface {
  background-color: ${K.pagina};
}
${ESCURO} .hover\\:bg-surface:hover {
  background-color: ${K.hover};
}
${ESCURO} input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
${ESCURO} select,
${ESCURO} textarea {
  color: ${K.texto};
}
${ESCURO} input::placeholder,
${ESCURO} textarea::placeholder {
  color: #64748b;
}
/* Conversas e funis: "navy" é texto forte e também fundo do botão marcado; WhatsApp escuro */
${ESCURO} .gc-wc {
  --navy: ${K.texto};
  --on-navy: #0f172a;
  --wa-bg: ${K.wa};
  --wall-dot: rgb(255 255 255 / 0.035);
  --bubble-in: ${K.balaoIn};
  --bubble-out: #1f4a3b;
}
${ESCURO} img[src$="logo-gigachip.png"] {
  filter: brightness(1.05);
}
`;

export function gerarTudo() {
  const partes = arquivosCss().map((f) => `/* ---- ${f} ---- */\n${gerarDe(readFileSync(join(PAINEL, f), "utf8"), f)}`);
  return `/* GERADO por scripts/tema-escuro.mjs a partir dos .css do painel — não edite à mão.
   Para mudar o modo escuro, mude a regra de cores no script ou os ajustes MANUAL no fim dele
   e rode: npm run tema:escuro  (D66) */

${partes.join("\n\n")}

${MANUAL}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(SAIDA, gerarTudo());
  console.log(`modo escuro gerado: ${relative(RAIZ, SAIDA)}`);
}
