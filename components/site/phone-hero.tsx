"use client";

/* eslint-disable @next/next/no-img-element -- ícone pequeno e estático */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BarChart3, CircleHelp, House, RefreshCw, Wifi } from "lucide-react";
import { IconeApp, type NomeIcone } from "./icones-apps";
import "./notificacoes.css";

/**
 * Celular do topo desenhado em código, com o app da Gigachip aberto e "vivo":
 * a cada poucos segundos passa um dia do mês, chega uma notificação de uso
 * ("Instagram · usando há 30 min", depois 1h, 1h 30min...) e o consumo, o gráfico e os apps
 * sobem juntos. No fim do mês o plano renova com internet sobrando — nunca chega aos 200GB.
 * Os números são só ilustrativos.
 */

const PLANO_GB = 200; // plano mostrado quando ninguém escolheu outro
const DIAS = 30;
const DIA_INICIAL = 12;
const INTERVALO_MS = 2600;

type App = {
  nome: string;
  icone: NomeIcone;
  cor: string; // fundo do ícone
  fazendo: string; // o que a notificação conta
  gbHora: number; // só ilustrativo
  maxMin?: number;
};

// os quatro primeiros também aparecem em "Mais usados"; os outros, só nas notificações
const APPS: App[] = [
  { nome: "TikTok", icone: "tiktok", cor: "#0b0f17", fazendo: "Vídeos curtos", gbHora: 0.8 },
  {
    nome: "Instagram",
    icone: "instagram",
    cor: "radial-gradient(circle at 25% 105%, #ffd35c 8%, #f7702f 32%, #d6257d 58%, #7b3fe4 95%)",
    fazendo: "Reels e stories",
    gbHora: 0.6,
  },
  { nome: "YouTube", icone: "youtube", cor: "#ff0033", fazendo: "Vídeo em HD", gbHora: 1 },
  { nome: "WhatsApp", icone: "whatsapp", cor: "linear-gradient(#5ff27a, #1fbf57)", fazendo: "Chamada de vídeo", gbHora: 0.3 },
  { nome: "Netflix", icone: "netflix", cor: "#e50914", fazendo: "Série em HD", gbHora: 2, maxMin: 90 },
  { nome: "Spotify", icone: "spotify", cor: "#1db954", fazendo: "Tocando playlist", gbHora: 0.1 },
  { nome: "Waze", icone: "waze", cor: "linear-gradient(#5cd9ff, #14b5ea)", fazendo: "Rota no mapa", gbHora: 0.04 },
  { nome: "Twitch", icone: "twitch", cor: "#9146ff", fazendo: "Assistindo live", gbHora: 1.4, maxMin: 90 },
];
const NA_LISTA = APPS.slice(0, 4);

// quanto cada app da lista costuma pesar no dia (TikTok, Instagram, YouTube, WhatsApp)
const PESO = [0.32, 0.25, 0.22, 0.09];
const PESO_OUTROS = 0.12;
// ordem das notificações
const ROTACAO = [4, 5, 0, 6, 2, 3, 7, 1];

type Notificacao =
  | { id: number; tipo: "uso"; app: number; minutos: number }
  | { id: number; tipo: "renovou"; sobra: number };

type Estado = {
  dia: number;
  historico: number[]; // consumo acumulado no fim de cada dia (índice 0 = dia 1)
  apps: number[];
  outros: number;
  minutos: number[]; // há quanto tempo cada app está "em uso"
  passo: number;
  notas: { esquerda: Notificacao; direita: Notificacao };
};

function inicial(): Estado {
  // dias 1..12 com uso variado, terminando em 68 GB
  const diario = [5.1, 6.3, 4.4, 7.2, 5.8, 4.9, 6.6, 5.4, 4.8, 6.9, 5.3, 5.3];
  const historico: number[] = [];
  let total = 0;
  for (const d of diario) {
    total += d;
    historico.push(Math.round(total * 10) / 10);
  }
  return {
    dia: DIA_INICIAL,
    historico,
    apps: [22, 17, 14, 6.6],
    outros: total - 59.6,
    minutos: [60, 30, 60, 30, 30, 60, 0, 30],
    passo: 0,
    notas: {
      esquerda: { id: -2, tipo: "uso", app: 1, minutos: 30 },
      direita: { id: -1, tipo: "uso", app: 2, minutos: 60 },
    },
  };
}

function avancar(e: Estado): Estado {
  const lado = e.passo % 2 === 0 ? "esquerda" : "direita";
  const passo = e.passo + 1;

  // fim do mês: renova com internet sobrando e começa de novo
  if (e.dia >= DIAS) {
    const usado = e.historico[e.historico.length - 1] ?? 0;
    const sobra = Math.round(PLANO_GB - usado);
    const primeiroDia = 4.6;
    return {
      dia: 1,
      historico: [primeiroDia],
      apps: PESO.map((p) => Math.round(primeiroDia * p * 10) / 10),
      outros: primeiroDia * PESO_OUTROS,
      minutos: APPS.map(() => 0),
      passo,
      notas: { ...e.notas, [lado]: { id: passo, tipo: "renovou", sobra } },
    };
  }

  const app = ROTACAO[e.passo % ROTACAO.length]!;
  // cada sessão vai de 30 min até 3h; depois começa uma nova
  const minutos = e.minutos.map((m, i) => (i === app ? (m >= (APPS[i]!.maxMin ?? 180) ? 30 : m + 30) : m));
  // uso do dia entre 4 e 6,5 GB: no fim do mês fica perto de 170 GB, longe dos 200
  const doDia = 4 + Math.random() * 2.5;
  // o app da vez pesa mais: um da lista leva 40% do dia; os outros aplicativos somam em "outros"
  const parteApps = 1 - PESO_OUTROS;
  const daLista = app < PESO.length;
  const apps = e.apps.map((v, i) => {
    const parte = !daLista
      ? (PESO[i]! / parteApps) * 0.6
      : i === app
        ? 0.4
        : (PESO[i]! / (1 - PESO[app]!)) * (0.6 - PESO_OUTROS);
    return v + doDia * parte;
  });
  const outros = e.outros + doDia * (daLista ? PESO_OUTROS : 0.4);
  const anterior = e.historico[e.historico.length - 1] ?? 0;
  return {
    dia: e.dia + 1,
    historico: [...e.historico, Math.min(PLANO_GB - 15, anterior + doDia)],
    apps,
    outros,
    minutos,
    passo,
    notas: { ...e.notas, [lado]: { id: passo, tipo: "uso", app, minutos: minutos[app]! } },
  };
}

// no servidor não existe layout: evita o aviso e mostra o número final
const useIsoLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

const semMovimento = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Número que desliza até o valor novo (na primeira vez, sai do zero). */
function useNumero(alvo: number, ms = 900, atrasoInicial = 300) {
  const [valor, setValor] = useState(alvo);
  const atual = useRef(alvo);
  const primeira = useRef(true);
  useIsoLayoutEffect(() => {
    if (semMovimento()) {
      atual.current = alvo;
      setValor(alvo);
      return;
    }
    const de = primeira.current ? 0 : atual.current;
    const atraso = primeira.current ? atrasoInicial : 0;
    primeira.current = false;
    let raf = 0;
    const inicio = performance.now() + atraso;
    const quadro = (agora: number) => {
      const t = Math.min(1, Math.max(0, (agora - inicio) / ms));
      const v = de + (alvo - de) * (1 - Math.pow(1 - t, 3));
      atual.current = v;
      setValor(v);
      if (t < 1) raf = requestAnimationFrame(quadro);
    };
    raf = requestAnimationFrame(quadro);
    return () => cancelAnimationFrame(raf);
  }, [alvo]);
  return valor;
}

const gb = (v: number) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function renova(faltam: number) {
  if (faltam <= 0) return "Renova amanhã";
  return faltam === 1 ? "Renova em 1 dia" : `Renova em ${faltam} dias`;
}

function tempo(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

/** Curva suave passando pelos pontos (Catmull-Rom convertido em Bézier). */
function curva(pontos: [number, number][]) {
  const ponto = (i: number) => pontos[Math.min(pontos.length - 1, Math.max(0, i))]!;
  let d = `M${ponto(0)[0].toFixed(1)},${ponto(0)[1].toFixed(1)}`;
  for (let i = 0; i < pontos.length - 1; i++) {
    const [x0, y0] = ponto(i - 1);
    const [x1, y1] = ponto(i);
    const [x2, y2] = ponto(i + 1);
    const [x3, y3] = ponto(i + 2);
    const c1 = `${(x1 + (x2 - x0) / 6).toFixed(1)},${(y1 + (y2 - y0) / 6).toFixed(1)}`;
    const c2 = `${(x2 - (x3 - x1) / 6).toFixed(1)},${(y2 - (y3 - y1) / 6).toFixed(1)}`;
    d += ` C${c1} ${c2} ${x2.toFixed(1)},${y2.toFixed(1)}`;
  }
  return d;
}

function GraficoConsumo({ historico, limite }: { historico: number[]; limite: number }) {
  const W = 240;
  const H = 80;
  const topo = 8; // linha do limite do plano
  const x = (i: number) => (i / (DIAS - 1)) * W;
  const y = (v: number) => H - (v / limite) * (H - topo);
  const pontos = historico.map((v, i) => [x(i), y(v)] as [number, number]);
  const linha = curva(pontos);
  const [ux, uy] = pontos[pontos.length - 1]!;
  const area = `${linha} L${ux.toFixed(1)},${H} L0,${H} Z`;
  return (
    <div className="app-chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="gc-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#01bafe" stopOpacity="0.35" />
            <stop offset="1" stopColor="#01bafe" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="gc-line" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#7fdcff" />
            <stop offset="1" stopColor="#0a82c7" />
          </linearGradient>
        </defs>
        <line x1="0" x2={W} y1={topo} y2={topo} className="app-chart-limit" />
        {[0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} className="app-chart-grid" />
        ))}
        <path d={area} fill="url(#gc-area)" className="app-chart-path" />
        <path
          d={linha}
          fill="none"
          stroke="url(#gc-line)"
          strokeWidth="2.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="app-chart-path"
        />
      </svg>
      <span className="app-chart-limit-label">limite {limite} GB</span>
      <span
        className="app-chart-dot"
        style={{ left: `${(ux / W) * 100}%`, top: `${(uy / H) * 100}%` }}
      />
      <div className="app-chart-axis">
        <span>dia 1</span>
        <span>dia 15</span>
        <span>dia 30</span>
      </div>
    </div>
  );
}

function AppLinha({ app, valor, maior, i }: { app: App; valor: number; maior: number; i: number }) {
  const v = useNumero(valor, 900, 700 + i * 150);
  return (
    <li className="app-row">
      <span className="app-icon text-white" style={{ background: app.cor }}>
        <IconeApp nome={app.icone} size={15} />
      </span>
      <span className="app-row-main">
        <span className="app-row-top">
          <span>{app.nome}</span>
          <strong>{gb(v)} GB</strong>
        </span>
        <span className="app-bar">
          <span
            style={{ width: `${(valor / maior) * 100}%`, animationDelay: `${0.7 + i * 0.15}s` }}
          />
        </span>
      </span>
    </li>
  );
}

/** Consumo em GB; o que é pouquinho aparece em MB. */
const dados = (v: number) => (v < 0.1 ? [String(Math.round(v * 1000)), "MB"] : [gb(v), "GB"]);

function CartaoNotificacao({ nota, lado }: { nota: Notificacao; lado: "esquerda" | "direita" }) {
  const app = nota.tipo === "uso" ? APPS[nota.app]! : null;
  const [valor, unidade] =
    nota.tipo === "uso" ? dados((nota.minutos / 60) * app!.gbHora) : [String(nota.sobra), "GB"];
  return (
    <div className={`notif notif-${lado}`}>
      <span className="notif-icon" style={{ background: app?.cor ?? "linear-gradient(135deg, #33c8ff, #0a6fc2)" }}>
        {app ? <IconeApp nome={app.icone} size={25} /> : <RefreshCw size={24} />}
      </span>
      <span className="notif-body">
        <strong>{app?.nome ?? "Plano renovado"}</strong>
        <span>{app?.fazendo ?? "Sobrou internet no mês"}</span>
        <small>{nota.tipo === "uso" ? `há ${tempo(nota.minutos)}` : "agora"}</small>
      </span>
      <span className="notif-gb">
        <b>{valor}</b>
        {unidade}
      </span>
    </div>
  );
}

export function PhoneHero({ planoGb = PLANO_GB, notificacoes = true }: { planoGb?: number; notificacoes?: boolean }) {
  const [estado, setEstado] = useState(inicial);

  useEffect(() => {
    if (semMovimento()) return;
    const id = window.setInterval(() => {
      if (document.hidden) return; // aba escondida: espera
      setEstado(avancar);
    }, INTERVALO_MS);
    return () => window.clearInterval(id);
  }, []);

  const usadoReal = estado.historico[estado.historico.length - 1] ?? 0;
  const usado = useNumero(usadoReal, 900, 300);
  const restante = Math.max(0, planoGb - usado);
  const maior = Math.max(...estado.apps);

  return (
    <div
      className="phone-wrap"
      role="img"
      aria-label="App da Gigachip no celular: o consumo sobe ao longo do mês conforme os aplicativos são usados e sempre sobra internet"
    >
      {/* notificações de uso chegando ao lado do celular */}
      {notificacoes && (
        <>
          <CartaoNotificacao key={`e${estado.notas.esquerda.id}`} nota={estado.notas.esquerda} lado="esquerda" />
          <CartaoNotificacao key={`d${estado.notas.direita.id}`} nota={estado.notas.direita} lado="direita" />
        </>
      )}

      <div className="phone">
        <div className="phone-screen">
          <div className="phone-status">
            <span>9:41</span>
            <span className="phone-cam" aria-hidden="true" />
            <span className="phone-signal">
              <i />
              <i />
              <i />
              <i />
            </span>
          </div>

          <div className="app-head">
            <span className="app-logo">
              <img src="/logo-g.png" alt="" width={22} height={17} />
            </span>
            <span>
              <small>Olá, Ana</small>
              <strong>Minha Gigachip</strong>
            </span>
            <span className="app-live">
              <i /> Linha ativa
            </span>
          </div>

          <div className="app-plan">
            <div className="app-plan-top">
              <span>Seu plano</span>
              <span className="app-plan-tag">{planoGb}GB · Rede Vivo</span>
            </div>
            <div className="app-plan-gb">
              {Math.floor(restante)}
              <small> GB restantes</small>
            </div>
            <div className="app-plan-bar">
              <span style={{ width: `${(restante / planoGb) * 100}%` }} />
            </div>
            <div className="app-plan-foot">
              <span>
                Dia {estado.dia} de {DIAS}
              </span>
              <span>{renova(DIAS - estado.dia)}</span>
            </div>
          </div>

          <div className="app-card">
            <div className="app-card-head">
              <span>Consumo do mês</span>
              <strong>{gb(usado)} GB</strong>
            </div>
            <GraficoConsumo historico={estado.historico} limite={planoGb} />
          </div>

          <div className="app-card">
            <div className="app-card-head">
              <span>Mais usados</span>
            </div>
            <ul className="app-list">
              {NA_LISTA.map((app, i) => (
                <AppLinha key={app.nome} app={app} valor={estado.apps[i]!} maior={maior} i={i} />
              ))}
            </ul>
          </div>

          <nav className="app-tabs" aria-hidden="true">
            <span className="active">
              <House />
              Início
            </span>
            <span>
              <BarChart3 />
              Consumo
            </span>
            <span>
              <Wifi />
              Plano
            </span>
            <span>
              <CircleHelp />
              Ajuda
            </span>
          </nav>
        </div>
      </div>
    </div>
  );
}
