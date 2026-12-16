import { describe, expect, it } from "vitest";
import {
  avisoDeVenda,
  comparaOntem,
  corpoNtfy,
  decideAvisos,
  filaDeEnvio,
  formataEspera,
  horaSp,
  lerConfigAvisos,
  lerEstado,
  lerMetricas,
  LIMITES_PADRAO,
  PENDENTES_MAX,
  type Aviso,
  type EntradaAvisos,
  type EstadoAvisos,
  type MetricasFonte,
} from "@/lib/domain/avisos";

// 16/12/2026 às 15:00 em São Paulo (UTC-3)
const T = (hhmm: string, dia = "2026-12-16") => new Date(`${dia}T${hhmm}:00-03:00`);
const HOJE = "2026-12-16";

function fonte(p: Partial<MetricasFonte> & { metricas?: Record<string, number | null> } = {}): MetricasFonte {
  return { dia: HOJE, quantidade: 0, receita_cents: 0, ontem_ate_agora_cents: 0, metricas: {}, ...p };
}

type Leituras = EntradaAvisos["leituras"];

function roda(anterior: EstadoAvisos | null, leituras: Leituras, agora = T("15:00"), extra: Partial<EntradaAvisos> = {}) {
  return decideAvisos({ agora, anterior, leituras, limites: LIMITES_PADRAO, metaDiariaCents: null, ...extra });
}

/** Roda uma sequência de verificações, levando o estado de uma para a outra. */
function sequencia(passos: { leituras: Leituras; agora?: Date; extra?: Partial<EntradaAvisos> }[]) {
  let estado: EstadoAvisos | null = null;
  const saidas: Aviso[][] = [];
  for (const p of passos) {
    const r = roda(estado, p.leituras, p.agora, p.extra);
    estado = r.estado;
    saidas.push(r.avisos);
  }
  return { saidas, estado: estado! };
}

const titulos = (a: Aviso[]) => a.map((x) => x.titulo);

describe("lerMetricas", () => {
  it("aceita o contrato v1 e guarda só os números de metricas", () => {
    const r = lerMetricas({
      versao: 1,
      dia: HOJE,
      vendas: { quantidade: 3, receita_cents: 15000, ontem_ate_agora_cents: 9000, por_hora_cents: [] },
      metricas: { para_ativar: 2, para_ativar_espera_max_min: null, fila: [{ espera_min: 3 }], nome: "x" },
    });
    expect(r).toEqual({
      dia: HOJE,
      quantidade: 3,
      receita_cents: 15000,
      ontem_ate_agora_cents: 9000,
      metricas: { para_ativar: 2, para_ativar_espera_max_min: null },
    });
  });
  it("formato inesperado = null", () => {
    expect(lerMetricas(null)).toBeNull();
    expect(lerMetricas({ erro: "nao_autorizado" })).toBeNull();
    expect(lerMetricas({ dia: "16/12/2026", vendas: { quantidade: 1, receita_cents: 1 } })).toBeNull();
    expect(lerMetricas({ dia: HOJE, vendas: { quantidade: "1", receita_cents: 1 } })).toBeNull();
  });
});

describe("lerConfigAvisos", () => {
  it("sem NTFY_TOPIC fica desligado; padrões dos limites", () => {
    const c = lerConfigAvisos({});
    expect(c.ntfy).toBeNull();
    expect(c.limites).toEqual(LIMITES_PADRAO);
    expect(c.fontes).toEqual({});
    expect(c.metaDiariaCents).toBeNull();
  });
  it("lê ntfy, fontes completas, meta e limites; ignora valores ruins", () => {
    const c = lerConfigAvisos({
      NTFY_TOPIC: " gc-avisos-abc123 ",
      NTFY_TOKEN: "tk_x",
      HORABOA_METRICS_URL: "https://www.horaboa.com/",
      HORABOA_METRICS_TOKEN: "h".repeat(30),
      PUBLIZO_METRICS_URL: "https://publizo.com.br", // sem token: fica de fora
      AVISOS_META_DIARIA_CENTS: "100000",
      AVISOS_ATIVACAO_MIN: "90",
      AVISOS_CONVERSA_MIN: "abc",
      AVISOS_POSTAGENS_FALHAS: "0",
      AVISOS_LINK: "javascript:alert(1)",
    });
    expect(c.ntfy).toEqual({ servidor: "https://ntfy.sh", topico: "gc-avisos-abc123", token: "tk_x" });
    expect(c.fontes).toEqual({ horaboa: { url: "https://www.horaboa.com", token: "h".repeat(30) } });
    expect(c.metaDiariaCents).toBe(100000);
    expect(c.limites).toEqual({ ...LIMITES_PADRAO, ativacaoMin: 90 });
    expect(c.link).toBeNull();
  });
  it("tópico inválido ou servidor inválido desligam", () => {
    expect(lerConfigAvisos({ NTFY_TOPIC: "com espaço" }).ntfy).toBeNull();
    expect(lerConfigAvisos({ NTFY_TOPIC: "ok", NTFY_SERVER: "ftp://x" }).ntfy).toBeNull();
    expect(lerConfigAvisos({ NTFY_TOPIC: "ok", NTFY_SERVER: "http://127.0.0.1:4040/" }).ntfy?.servidor).toBe("http://127.0.0.1:4040");
  });
});

describe("textos", () => {
  it("formataEspera", () => {
    expect(formataEspera(0)).toBe("0 min");
    expect(formataEspera(45)).toBe("45 min");
    expect(formataEspera(60)).toBe("1h");
    expect(formataEspera(130)).toBe("2h10");
    expect(formataEspera(185)).toBe("3h05");
  });
  it("comparaOntem", () => {
    expect(comparaOntem(12000, 10000)).toBe("+20% vs ontem");
    expect(comparaOntem(9500, 10000)).toBe("-5% vs ontem");
    expect(comparaOntem(10000, 10000)).toBe("igual a ontem");
    expect(comparaOntem(0, 0)).toBe("igual a ontem");
    expect(comparaOntem(5000, 0)).toMatch(/^ontem R\$/);
  });
  it("horaSp no fuso de São Paulo", () => {
    expect(horaSp(new Date("2026-12-17T02:30:00Z"))).toBe(23);
    expect(horaSp(new Date("2026-12-17T03:00:00Z"))).toBe(0);
  });
});

describe("avisoDeVenda", () => {
  const antes = { dia: HOJE, quantidade: 2, receita_cents: 10000 };
  it("1 venda nova no mesmo dia", () => {
    const a = avisoDeVenda("gigachip", antes, fonte({ quantidade: 3, receita_cents: 14990 }));
    expect(a?.titulo).toBe("GigaChip: nova venda");
    expect(a?.mensagem).toMatch(/^R\$\s49,90 · hoje R\$\s149,90 em 3 vendas$/);
    expect(a?.tags).toEqual(["moneybag"]);
    expect(a?.prioridade).toBe(3);
  });
  it("várias vendas de uma vez", () => {
    expect(avisoDeVenda("horaboa", antes, fonte({ quantidade: 5, receita_cents: 30000 }))?.titulo).toBe("HoraBoa: 3 novas vendas");
  });
  it("sem mudança, queda (estorno) ou sem leitura anterior = nada", () => {
    expect(avisoDeVenda("gigachip", antes, fonte({ quantidade: 2, receita_cents: 20000 }))).toBeNull();
    expect(avisoDeVenda("gigachip", antes, fonte({ quantidade: 1, receita_cents: 5000 }))).toBeNull();
    expect(avisoDeVenda("gigachip", null, fonte({ quantidade: 9, receita_cents: 5000 }))).toBeNull();
  });
  it("virada do dia: a base volta a zero", () => {
    const a = avisoDeVenda("publizo", { dia: "2026-12-15", quantidade: 7, receita_cents: 70000 }, fonte({ quantidade: 1, receita_cents: 9700 }));
    expect(a?.titulo).toBe("Publizo: nova venda");
    expect(a?.mensagem).toMatch(/^R\$\s97,00 · hoje R\$\s97,00 em 1 venda$/);
    // Virou o dia e ainda não vendeu: nada
    expect(avisoDeVenda("publizo", { dia: "2026-12-15", quantidade: 7, receita_cents: 1 }, fonte())).toBeNull();
    // Leitura de um dia anterior ao guardado: ignora
    expect(avisoDeVenda("publizo", { dia: "2026-12-17", quantidade: 0, receita_cents: 0 }, fonte({ quantidade: 3 }))).toBeNull();
  });
  it("receita sem aumento: mostra só o total", () => {
    const a = avisoDeVenda("gigachip", antes, fonte({ quantidade: 3, receita_cents: 10000 }));
    expect(a?.mensagem).toMatch(/^hoje R\$\s100,00 em 3 vendas$/);
  });
});

describe("decideAvisos", () => {
  it("primeira vez: guarda tudo e não manda nada", () => {
    const r = roda(
      null,
      {
        gigachip: fonte({ quantidade: 5, receita_cents: 50000, metricas: { para_ativar: 3, para_ativar_espera_max_min: 300 } }),
        publizo: fonte({ metricas: { postagens_falhas_hoje: 50 } }),
      },
      T("23:30"),
      { metaDiariaCents: 100 },
    );
    expect(r.avisos).toEqual([]);
    expect(r.estado.fontes.gigachip?.vendas).toEqual({ dia: HOJE, quantidade: 5, receita_cents: 50000 });
    // Já marcados como avisados: não disparam na verificação seguinte
    expect(r.estado.alertas).toEqual(["gigachip:ativacao", "publizo:postagens"]);
    expect(r.estado.meta_dia).toBe(HOJE);
    expect(r.estado.resumo_dia).toBe(HOJE);
    const r2 = roda(r.estado, {
      gigachip: fonte({ quantidade: 5, receita_cents: 50000, metricas: { para_ativar: 3, para_ativar_espera_max_min: 302 } }),
      publizo: fonte({ metricas: { postagens_falhas_hoje: 51 } }),
    }, T("23:32"), { metaDiariaCents: 100 });
    expect(r2.avisos).toEqual([]);
  });

  it("venda nova em cada negócio e nada quando não muda", () => {
    const { saidas } = sequencia([
      { leituras: { gigachip: fonte({ quantidade: 1, receita_cents: 5000 }), horaboa: fonte(), publizo: fonte() } },
      { leituras: { gigachip: fonte({ quantidade: 2, receita_cents: 10000 }), horaboa: fonte({ quantidade: 2, receita_cents: 19800 }), publizo: fonte() } },
      { leituras: { gigachip: fonte({ quantidade: 2, receita_cents: 10000 }), horaboa: fonte({ quantidade: 2, receita_cents: 19800 }), publizo: fonte() } },
    ]);
    expect(saidas[0]).toEqual([]);
    expect(titulos(saidas[1])).toEqual(["GigaChip: nova venda", "HoraBoa: 2 novas vendas"]);
    expect(saidas[2]).toEqual([]);
  });

  it("venda logo depois da meia-noite (virada do dia)", () => {
    const { saidas, estado } = sequencia([
      { leituras: { gigachip: fonte({ dia: "2026-12-15", quantidade: 9, receita_cents: 90000 }) }, agora: T("23:58", "2026-12-15") },
      { leituras: { gigachip: fonte({ quantidade: 1, receita_cents: 4990 }) }, agora: T("00:02") },
    ]);
    expect(titulos(saidas[1])).toEqual(["GigaChip: nova venda"]);
    expect(estado.fontes.gigachip?.vendas).toEqual({ dia: HOJE, quantidade: 1, receita_cents: 4990 });
  });

  it("alerta avisa uma vez, some quando normaliza e avisa de novo quando volta", () => {
    const g = (espera: number | null, fila = 2) => ({ gigachip: fonte({ metricas: { para_ativar: fila, para_ativar_espera_max_min: espera } }) });
    const { saidas } = sequencia([
      { leituras: g(10) },
      { leituras: g(130, 4) },
      { leituras: g(140, 4) },
      { leituras: g(null, 0) },
      { leituras: g(125) },
    ]);
    expect(saidas[0]).toEqual([]);
    expect(saidas[1]).toEqual([
      { titulo: "GigaChip: linha esperando ativação", mensagem: "Linha esperando ativação há 2h10 · 4 na fila", prioridade: 4, tags: ["warning"] },
    ]);
    expect(saidas[2]).toEqual([]);
    expect(saidas[3]).toEqual([]);
    expect(titulos(saidas[4])).toEqual(["GigaChip: linha esperando ativação"]);
  });

  it("conversa sem resposta (GigaChip e HoraBoa) e postagens falhando (Publizo)", () => {
    const { saidas } = sequencia([
      { leituras: { gigachip: fonte(), horaboa: fonte(), publizo: fonte() } },
      {
        leituras: {
          gigachip: fonte({ metricas: { conversas_sem_resposta: 3, conversas_espera_max_min: 29 } }),
          horaboa: fonte({ metricas: { conversas_sem_resposta: 2, conversas_espera_max_min: 45 } }),
          publizo: fonte({ metricas: { postagens_falhas_hoje: 12 } }),
        },
      },
    ]);
    expect(saidas[1].map((a) => [a.titulo, a.mensagem])).toEqual([
      ["HoraBoa: conversa sem resposta", "Conversa sem resposta há 45 min · 2 sem resposta"],
      ["Publizo: postagens falhando", "12 postagens falharam hoje"],
    ]);
  });

  it("limites configuráveis", () => {
    const leituras = { gigachip: fonte({ metricas: { conversas_espera_max_min: 15, conversas_sem_resposta: 1 } }) };
    const limites = { ...LIMITES_PADRAO, conversaMin: 10 };
    const r1 = roda(null, { gigachip: fonte() }, T("15:00"), { limites });
    const r2 = roda(r1.estado, leituras, T("15:02"), { limites });
    expect(titulos(r2.avisos)).toEqual(["GigaChip: conversa sem resposta"]);
  });

  it("fora do ar depois de 3 falhas seguidas, uma vez só, e aviso quando volta", () => {
    const ok = { horaboa: fonte({ quantidade: 1, receita_cents: 9900 }) };
    const falha = { horaboa: null };
    const { saidas, estado } = sequencia([
      { leituras: ok },
      { leituras: falha },
      { leituras: falha },
      { leituras: falha },
      { leituras: falha },
      { leituras: { horaboa: fonte({ quantidade: 3, receita_cents: 29700 }) } },
      { leituras: falha },
    ]);
    expect(saidas[1]).toEqual([]);
    expect(saidas[2]).toEqual([]);
    expect(saidas[3]).toEqual([
      { titulo: "HoraBoa não está respondendo", mensagem: "Sem resposta nas últimas 3 verificações", prioridade: 4, tags: ["warning"] },
    ]);
    expect(saidas[4]).toEqual([]);
    // Voltou: avisa, e as vendas feitas enquanto estava fora saem juntas
    expect(titulos(saidas[5])).toEqual(["HoraBoa voltou a responder", "HoraBoa: 2 novas vendas"]);
    expect(saidas[6]).toEqual([]);
    expect(estado.fontes.horaboa).toEqual({ vendas: { dia: HOJE, quantidade: 3, receita_cents: 29700 }, falhas: 1, fora_do_ar: false });
  });

  it("falha intercalada zera a contagem", () => {
    const { saidas } = sequencia([
      { leituras: { publizo: fonte() } },
      { leituras: { publizo: null } },
      { leituras: { publizo: null } },
      { leituras: { publizo: fonte() } },
      { leituras: { publizo: null } },
      { leituras: { publizo: null } },
    ]);
    expect(saidas.flat()).toEqual([]);
  });

  it("negócio que não respondeu mantém o alerta (não repete ao voltar)", () => {
    const alto = { horaboa: fonte({ metricas: { conversas_espera_max_min: 60, conversas_sem_resposta: 1 } }) };
    const { saidas } = sequencia([{ leituras: { horaboa: fonte() } }, { leituras: alto }, { leituras: { horaboa: null } }, { leituras: alto }]);
    expect(titulos(saidas[1])).toEqual(["HoraBoa: conversa sem resposta"]);
    expect(saidas[3]).toEqual([]);
  });

  it("negócio que deixou de ser configurado sai do estado", () => {
    const r1 = roda(null, { gigachip: fonte(), publizo: fonte({ metricas: { postagens_falhas_hoje: 20 } }) });
    expect(r1.estado.alertas).toEqual(["publizo:postagens"]);
    const r2 = roda(r1.estado, { gigachip: fonte() });
    expect(r2.estado.alertas).toEqual([]);
    expect(r2.estado.fontes.publizo).toBeUndefined();
  });

  it("meta do dia: uma vez por dia, somando os negócios", () => {
    const extra = { metaDiariaCents: 100000 };
    const l = (g: number, h: number, dia = HOJE) => ({ gigachip: fonte({ dia, receita_cents: g }), horaboa: fonte({ dia, receita_cents: h }) });
    const { saidas, estado } = sequencia([
      { leituras: l(10000, 10000), extra },
      { leituras: l(60000, 30000), extra },
      { leituras: l(60000, 45000), extra },
      { leituras: l(70000, 50000), extra },
      { leituras: l(0, 0, "2026-12-17"), agora: T("00:01", "2026-12-17"), extra },
      { leituras: l(100000, 0, "2026-12-17"), agora: T("09:00", "2026-12-17"), extra },
    ]);
    expect(saidas[1]).toEqual([]);
    expect(saidas[2].filter((a) => a.tags.includes("dart"))).toEqual([
      { titulo: "Meta do dia batida!", mensagem: expect.stringMatching(/^Hoje R\$\s1\.050,00 somando os negócios \(meta R\$\s1\.000,00\)$/), prioridade: 3, tags: ["dart"] },
    ]);
    expect(saidas[3].filter((a) => a.tags.includes("dart"))).toEqual([]);
    expect(saidas[4].filter((a) => a.tags.includes("dart"))).toEqual([]);
    expect(saidas[5].filter((a) => a.tags.includes("dart")).length).toBe(1);
    expect(estado.meta_dia).toBe("2026-12-17");
  });

  it("sem meta configurada, nunca avisa meta", () => {
    const { saidas } = sequencia([{ leituras: { gigachip: fonte() } }, { leituras: { gigachip: fonte({ receita_cents: 10 ** 9 }) } }]);
    expect(saidas[1].some((a) => a.tags.includes("dart"))).toBe(false);
  });

  it("resumo do dia: a partir das 23h, uma vez por dia, com comparação com ontem", () => {
    const leituras = {
      gigachip: fonte({ quantidade: 5, receita_cents: 60000, ontem_ate_agora_cents: 50000 }),
      horaboa: fonte({ quantidade: 1, receita_cents: 9900, ontem_ate_agora_cents: 9900 }),
      publizo: fonte({ quantidade: 0, receita_cents: 0, ontem_ate_agora_cents: 10000 }),
    };
    const { saidas } = sequencia([
      { leituras, agora: T("22:50") },
      { leituras, agora: T("22:58") },
      { leituras, agora: T("23:00") },
      { leituras, agora: T("23:30") },
      { leituras, agora: T("23:02", "2026-12-17") },
    ]);
    expect(saidas[1]).toEqual([]);
    expect(saidas[2]).toHaveLength(1);
    const resumo = saidas[2][0];
    expect(resumo.titulo).toBe("Resumo do dia 16/12");
    expect(resumo.prioridade).toBe(2);
    expect(resumo.tags).toEqual(["bar_chart"]);
    expect(resumo.mensagem.split("\n")).toEqual([
      expect.stringMatching(/^GigaChip: R\$\s600,00 · 5 vendas \(\+20% vs ontem\)$/),
      expect.stringMatching(/^HoraBoa: R\$\s99,00 · 1 venda \(igual a ontem\)$/),
      expect.stringMatching(/^Publizo: R\$\s0,00 · 0 vendas \(-100% vs ontem\)$/),
      expect.stringMatching(/^Total: R\$\s699,00 · 6 vendas \(igual a ontem\)$/),
    ]);
    expect(saidas[3]).toEqual([]);
    // Dia seguinte: novo resumo (as leituras de "hoje" são do dia anterior, então "sem resposta")
    expect(titulos(saidas[4])).toContain("Resumo do dia 17/12");
  });

  it("resumo com negócio fora: usa a última leitura de hoje, sem comparar o total", () => {
    const { saidas } = sequencia([
      { leituras: { gigachip: fonte({ quantidade: 2, receita_cents: 20000 }), publizo: fonte({ quantidade: 1, receita_cents: 9700 }) }, agora: T("22:00") },
      { leituras: { gigachip: fonte({ quantidade: 2, receita_cents: 20000, ontem_ate_agora_cents: 10000 }), publizo: null }, agora: T("23:01") },
    ]);
    const linhas = saidas[1][0].mensagem.split("\n");
    expect(linhas[1]).toMatch(/^Publizo: R\$\s97,00 · 1 venda \(última leitura\)$/);
    expect(linhas[2]).toMatch(/^Total: R\$\s297,00 · 3 vendas$/);
  });

  it("nenhum aviso leva dado de cliente (só os textos fixos e números)", () => {
    const { saidas } = sequencia([
      { leituras: { gigachip: fonte(), horaboa: fonte(), publizo: fonte() } },
      {
        leituras: {
          gigachip: fonte({ quantidade: 1, receita_cents: 1, metricas: { para_ativar_espera_max_min: 999, conversas_espera_max_min: 999 } }),
          horaboa: null,
          publizo: fonte({ metricas: { postagens_falhas_hoje: 99 } }),
        },
        agora: T("23:10"),
      },
    ]);
    for (const a of saidas[1]) expect(`${a.titulo} ${a.mensagem}`).not.toMatch(/@|\d{3}\.\d{3}\.\d{3}|\(\d{2}\)/);
  });
});

describe("lerEstado", () => {
  it("ida e volta pelo JSON", () => {
    const { estado } = sequencia([{ leituras: { gigachip: fonte({ quantidade: 1 }), horaboa: null } }]);
    expect(lerEstado(JSON.parse(JSON.stringify(estado)))).toEqual(estado);
  });
  it("formato desconhecido = primeira vez", () => {
    expect(lerEstado(null)).toBeNull();
    expect(lerEstado({ versao: 2 })).toBeNull();
    expect(lerEstado("x")).toBeNull();
  });
});

describe("filaDeEnvio e corpoNtfy", () => {
  const aviso: Aviso = { titulo: "GigaChip: nova venda", mensagem: "R$ 1,00", prioridade: 3, tags: ["moneybag"] };
  it("descarta pendentes com mais de 30 min e limita o tamanho", () => {
    const agora = T("15:00");
    const velho = { ...aviso, criado_em: T("14:20").toISOString() };
    const recente = { ...aviso, titulo: "recente", criado_em: T("14:45").toISOString() };
    const fila = filaDeEnvio([velho, recente], [aviso], agora);
    expect(fila.map((f) => f.titulo)).toEqual(["recente", "GigaChip: nova venda"]);
    expect(fila[1].criado_em).toBe(agora.toISOString());
    const muitos = Array.from({ length: 50 }, (_, i) => ({ ...aviso, titulo: String(i) }));
    expect(filaDeEnvio([], muitos, agora)).toHaveLength(PENDENTES_MAX);
    expect(filaDeEnvio([], muitos, agora).at(-1)?.titulo).toBe("49");
  });
  it("corpo JSON do ntfy (click só com link)", () => {
    expect(corpoNtfy("t1", aviso, null)).toEqual({ topic: "t1", title: aviso.titulo, message: aviso.mensagem, priority: 3, tags: ["moneybag"] });
    expect(corpoNtfy("t1", { ...aviso, criado_em: "x" } as Aviso, "https://gigachip.com.br/painel")).toEqual({
      topic: "t1",
      title: aviso.titulo,
      message: aviso.mensagem,
      priority: 3,
      tags: ["moneybag"],
      click: "https://gigachip.com.br/painel",
    });
  });
});
