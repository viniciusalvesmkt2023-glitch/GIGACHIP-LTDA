"use client";

import { useRef, useState } from "react";

/**
 * Gráfico de receita da Visão geral (D57): área com linha suave (azul da marca) e o período anterior
 * em cinza tracejado, para comparar. "Hoje" mostra a receita ACUMULADA hora a hora (vs ontem);
 * períodos maiores mostram a receita de cada dia. Uma escala só; detalhe ao passar o mouse/tocar.
 */
export type Ponto = { bucket: string; receitaCents: number; vendas: number; renovCents?: number; renovacoes?: number };

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const compacto = (c: number) => {
  const v = c / 100;
  if (v >= 1000) return `R$ ${(v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${Math.round(v).toLocaleString("pt-BR")}`;
};

/** Teto "redondo" para o eixo (ex.: 2.110 → 2.500). */
function tetoRedondo(maxCents: number) {
  if (maxCents <= 0) return 10_000;
  const v = maxCents / 100;
  const p = 10 ** Math.floor(Math.log10(v));
  const passo = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((x) => x >= v) ?? 10 * p;
  return passo * 100;
}

function rotulo(bucket: string, porHora: boolean, longo = false) {
  const [data, hora] = bucket.split("T");
  const [, m, d] = data!.split("-");
  if (porHora) return longo ? `${hora}h` : `${Number(hora)}h`;
  if (longo) {
    const dt = new Date(`${data}T12:00:00Z`);
    const sem = dt.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
    return `${sem}, ${d}/${m}`;
  }
  return `${d}/${m}`;
}

/** Caminho suave (curva monotônica simples) por uma lista de pontos. */
function suave(pts: [number, number][]) {
  if (pts.length === 0) return "";
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

const W = 1000;
const H = 260;

export function RevenueChart({
  atual, anterior, porHora, acumulado, ateIndice, rotuloAtual, rotuloAnterior,
}: {
  atual: Ponto[];
  anterior: Ponto[];
  porHora: boolean;
  acumulado: boolean;
  /** Último índice com dado (hoje: a hora atual; depois disso a linha não continua). */
  ateIndice: number;
  rotuloAtual: string;
  rotuloAnterior: string;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = atual.length;
  const soma = (pts: Ponto[]) => {
    let acc = 0;
    return pts.map((p) => (acumulado ? (acc += p.receitaCents) : p.receitaCents));
  };
  const va = soma(atual).slice(0, ateIndice + 1);
  const vp = soma(anterior);
  const teto = tetoRedondo(Math.max(0, ...va, ...vp));
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - (v / teto) * (H - 8) - 2;
  const ptsA = va.map((v, i) => [x(i), y(v)] as [number, number]);
  const ptsP = vp.map((v, i) => [x(i), y(v)] as [number, number]);
  const linhaA = suave(ptsA);
  const areaA = ptsA.length ? `${linhaA} L${ptsA[ptsA.length - 1]![0]},${H} L${ptsA[0]![0]},${H} Z` : "";
  const cadaQuantos = Math.max(1, Math.ceil(n / (porHora ? 8 : 7)));
  const i = ativo;
  const pctX = (k: number) => (n <= 1 ? 50 : (k / (n - 1)) * 100);

  const escolher = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || n === 0) return;
    const k = Math.round(((clientX - r.left) / r.width) * (n - 1));
    setAtivo(Math.max(0, Math.min(n - 1, k)));
  };

  const valorA = i !== null && i <= ateIndice ? va[i]! : null;
  const valorP = i !== null ? vp[i] ?? null : null;
  const vendasA = i !== null && i <= ateIndice ? (acumulado ? atual.slice(0, i + 1).reduce((s, p) => s + p.vendas, 0) : atual[i]!.vendas) : null;
  // renovações (mensalidades depois da 1ª) no ponto escolhido — D77
  const trecho = i !== null && i <= ateIndice ? (acumulado ? atual.slice(0, i + 1) : [atual[i]!]) : [];
  const renovA = trecho.reduce((s, p) => s + (p.renovacoes ?? 0), 0);
  const renovCentsA = trecho.reduce((s, p) => s + (p.renovCents ?? 0), 0);

  return (
    <div className="rc">
      <div className="rc-legend">
        <span><i className="is-a" /> {rotuloAtual}</span>
        <span><i className="is-p" /> {rotuloAnterior}</span>
        {acumulado && <span className="rc-hint">valores acumulados no dia</span>}
      </div>
      <div className="rc-plot">
        {[1, 0.5, 0].map((f) => (
          <div key={f} className="rc-grid" style={{ bottom: `${f * 100}%` }}>
            <span>{compacto(teto * f)}</span>
          </div>
        ))}
        <div
          ref={box}
          className="rc-area"
          onMouseMove={(e) => escolher(e.clientX)}
          onMouseLeave={() => setAtivo(null)}
          onTouchStart={(e) => escolher(e.touches[0]!.clientX)}
          onTouchMove={(e) => escolher(e.touches[0]!.clientX)}
          role="img"
          aria-label={`Receita: ${rotuloAtual} ${brl(va[va.length - 1] ?? 0)}${acumulado ? " acumulados" : ""}; ${rotuloAnterior} ${brl(acumulado ? vp[vp.length - 1] ?? 0 : vp.reduce((a, b) => a + b, 0))}`}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="rc-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0a82c7" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#0a82c7" stopOpacity="0" />
              </linearGradient>
            </defs>
            {ptsP.length > 1 && <path d={suave(ptsP)} className="rc-line-p" />}
            {ptsA.length > 1 && <path d={areaA} fill="url(#rc-fill)" />}
            {ptsA.length > 1 && <path d={linhaA} className="rc-line-a" />}
          </svg>
          {/* ponto de "agora" no fim da linha */}
          {ptsA.length > 0 && i === null && (
            <span className="rc-dot is-now" style={{ left: `${pctX(ateIndice)}%`, bottom: `${((va[ateIndice] ?? 0) / teto) * 100}%` }} />
          )}
          {i !== null && (
            <>
              <span className="rc-cross" style={{ left: `${pctX(i)}%` }} />
              {valorP !== null && <span className="rc-dot is-p" style={{ left: `${pctX(i)}%`, bottom: `${(valorP / teto) * 100}%` }} />}
              {valorA !== null && <span className="rc-dot" style={{ left: `${pctX(i)}%`, bottom: `${(valorA / teto) * 100}%` }} />}
              <div className={`rc-tip ${pctX(i) > 65 ? "is-left" : ""}`} style={{ left: `${pctX(i)}%` }} role="status">
                <strong>{rotulo(atual[i]!.bucket, porHora, true)}</strong>
                <span className="rc-tip-a">
                  <i className="is-a" /> {valorA !== null ? brl(valorA) : "—"}
                  {vendasA !== null && <small> · {vendasA} {vendasA === 1 ? "venda nova" : "vendas novas"}</small>}
                </span>
                {renovA > 0 && (
                  <span className="rc-tip-r">
                    <i className="is-r" /> {renovA} {renovA === 1 ? "renovação" : "renovações"}: {brl(renovCentsA)}
                  </span>
                )}
                <span className="rc-tip-p">
                  <i className="is-p" /> {rotuloAnterior}: {valorP !== null ? brl(valorP) : "—"}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="rc-axis">
        {atual.map((pt, k) =>
          (k % cadaQuantos === 0 && n - 1 - k >= cadaQuantos / 2) || k === n - 1 ? (
            <span key={pt.bucket} style={{ left: `${pctX(k)}%` }}>
              {rotulo(pt.bucket, porHora)}
            </span>
          ) : null,
        )}
      </div>
      {/* tabela para leitores de tela */}
      <div className="sr-only">
      <table>
        <caption>Receita por {porHora ? "hora" : "dia"}{acumulado ? " (acumulada)" : ""}</caption>
        <tbody>
          {atual.map((pt, k) => (
            <tr key={pt.bucket}>
              <th scope="row">{rotulo(pt.bucket, porHora, true)}</th>
              <td>{k <= ateIndice ? brl(va[k]!) : "—"}</td>
              <td>{rotuloAnterior}: {brl(vp[k] ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
