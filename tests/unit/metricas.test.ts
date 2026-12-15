import { describe, expect, it } from "vitest";
import {
  confereToken,
  diaAnterior,
  diasAte,
  diaSp,
  HISTORICO_DIAS,
  LINKS_PAINEL,
  minutosDesde,
  montaMetricas,
  receitaPorHora,
  serieDiaria,
  type EntradaMetricas,
} from "@/lib/domain/metricas";

const TOKEN = "a".repeat(64);

describe("confereToken", () => {
  it("sem token ou token curto = não configurado", () => {
    expect(confereToken(`Bearer ${TOKEN}`, undefined)).toBe("nao_configurado");
    expect(confereToken(`Bearer ${TOKEN}`, "")).toBe("nao_configurado");
    expect(confereToken("Bearer curto", "curto")).toBe("nao_configurado");
    expect(confereToken(`Bearer ${"x".repeat(23)}`, "x".repeat(23))).toBe("nao_configurado");
  });
  it("aceita o Bearer certo (24+ caracteres)", () => {
    expect(confereToken(`Bearer ${TOKEN}`, TOKEN)).toBe("ok");
    expect(confereToken(`Bearer ${"x".repeat(24)}`, "x".repeat(24))).toBe("ok");
    expect(confereToken(`  Bearer ${TOKEN}  `, ` ${TOKEN}\n`)).toBe("ok");
  });
  it("recusa cabeçalho ausente, errado ou sem 'Bearer'", () => {
    expect(confereToken(null, TOKEN)).toBe("nao_autorizado");
    expect(confereToken("", TOKEN)).toBe("nao_autorizado");
    expect(confereToken(TOKEN, TOKEN)).toBe("nao_autorizado");
    expect(confereToken(`Bearer ${TOKEN}b`, TOKEN)).toBe("nao_autorizado");
    expect(confereToken(`Bearer ${"b".repeat(64)}`, TOKEN)).toBe("nao_autorizado");
  });
});

describe("dias no horário de São Paulo", () => {
  it("00:30 UTC ainda é o dia anterior em São Paulo", () => {
    expect(diaSp(new Date("2026-12-15T00:30:00Z"))).toBe("2026-12-14");
    expect(diaSp(new Date("2026-12-15T03:00:00Z"))).toBe("2026-12-15");
  });
  it("dia anterior atravessa mês e ano", () => {
    expect(diaAnterior("2026-12-15")).toBe("2026-12-14");
    expect(diaAnterior("2027-01-01")).toBe("2026-12-31");
    expect(diaAnterior("2028-03-01")).toBe("2028-02-29");
  });
});

describe("receitaPorHora", () => {
  const serie = [
    { bucket: "2026-12-14T09", receitaCents: 12499 },
    { bucket: "2026-12-14T23", receitaCents: 100 },
    { bucket: "2026-12-15T00", receitaCents: 5 },
    { bucket: "2026-12-15T10", receitaCents: 14999 },
    { bucket: "2026-12-15T10", receitaCents: 1 },
  ];
  it("24 posições por dia, somando por hora e ignorando outros dias", () => {
    const hoje = receitaPorHora(serie, "2026-12-15");
    expect(hoje).toHaveLength(24);
    expect(hoje[0]).toBe(5);
    expect(hoje[10]).toBe(15000);
    expect(hoje.reduce((a, b) => a + b, 0)).toBe(15005);
    const ontem = receitaPorHora(serie, "2026-12-14");
    expect(ontem[9]).toBe(12499);
    expect(ontem[23]).toBe(100);
  });
  it("sem vendas = 24 zeros", () => {
    expect(receitaPorHora([], "2026-12-15")).toEqual(Array(24).fill(0));
  });
});

describe("minutosDesde", () => {
  it("arredonda para baixo e nunca fica negativo", () => {
    const agora = new Date("2026-12-15T12:00:00Z");
    expect(minutosDesde(new Date("2026-12-15T11:00:30Z"), agora)).toBe(59);
    expect(minutosDesde(new Date("2026-12-15T12:01:00Z"), agora)).toBe(0);
  });
});

describe("montaMetricas", () => {
  const agora = new Date("2026-12-15T15:00:00Z"); // 12:00 em São Paulo
  const entrada: EntradaMetricas = {
    agora,
    numeros: { vendas: 3, receita: 40000, receita_ant: 25000, ativadas: 2, inadimplentes: 4, em_aberto_cents: 50000, nao_lidas: 7 },
    serie: [
      { bucket: "2026-12-14T08", receitaCents: 25000 },
      { bucket: "2026-12-15T11", receitaCents: 40000 },
    ],
    fila: {
      total: 7,
      maisAntigo: new Date("2026-12-10T15:00:00Z"),
      primeiros: [
        { desde: new Date("2026-12-15T14:00:00Z"), status: "em_ativacao" },
        { desde: new Date("2026-12-10T15:00:00Z"), status: "pronto_para_ativacao" },
        { desde: new Date("2026-12-15T13:00:00Z"), status: "pronto_para_ativacao" },
        { desde: new Date("2026-12-15T14:30:00Z"), status: "pronto_para_ativacao" },
        { desde: new Date("2026-12-15T14:50:00Z"), status: "pronto_para_ativacao" },
        { desde: new Date("2026-12-15T14:59:00Z"), status: "pronto_para_ativacao" },
      ],
    },
  };

  it("segue o contrato v1", () => {
    const r = montaMetricas(entrada);
    expect(r).toMatchObject({ versao: 1, produto: "gigachip", gerado_em: "2026-12-15T15:00:00.000Z", dia: "2026-12-15" });
    expect(r.vendas).toMatchObject({ quantidade: 3, receita_cents: 40000, ontem_ate_agora_cents: 25000 });
    expect(r.vendas.por_hora_cents[11]).toBe(40000);
    expect(r.vendas.ontem_por_hora_cents[8]).toBe(25000);
    expect(r.metricas).toMatchObject({
      para_ativar: 7,
      para_ativar_espera_max_min: 5 * 24 * 60,
      ativadas_hoje: 2,
      inadimplentes: 4,
      inadimplentes_em_aberto_cents: 50000,
      conversas_sem_resposta: 7,
    });
  });

  it("fila: no máximo 5, mais antigos primeiro, só espera e situação", () => {
    const { fila } = montaMetricas(entrada).metricas;
    expect(fila).toHaveLength(5);
    expect(fila[0]).toEqual({ espera_min: 5 * 24 * 60, situacao: "pronto_para_ativacao" });
    expect(fila.map((f) => f.espera_min)).toEqual([7200, 120, 60, 30, 10]);
    for (const f of fila) expect(Object.keys(f).sort()).toEqual(["espera_min", "situacao"]);
  });

  it("não deixa passar campos extras da consulta (nada de dado pessoal)", () => {
    const comExtra = { ...entrada, numeros: { ...entrada.numeros, ultimas: [{ nome: "Fulano", cpf: "123" }] } } as EntradaMetricas;
    const json = JSON.stringify(montaMetricas(comExtra));
    expect(json).not.toContain("Fulano");
    expect(json).not.toContain("ultimas");
  });

  it("fila vazia: espera máxima null", () => {
    const r = montaMetricas({ ...entrada, fila: { total: 0, maisAntigo: null, primeiros: [] } });
    expect(r.metricas.para_ativar).toBe(0);
    expect(r.metricas.para_ativar_espera_max_min).toBeNull();
    expect(r.metricas.fila).toEqual([]);
  });
});

describe("conversas_espera_max_min", () => {
  const base: EntradaMetricas = {
    agora: new Date("2026-12-15T15:00:00Z"),
    numeros: { vendas: 0, receita: 0, receita_ant: 0, ativadas: 0, inadimplentes: 0, em_aberto_cents: 0, nao_lidas: 2 },
    serie: [],
    fila: { total: 0, maisAntigo: null, primeiros: [] },
  };
  it("minutos desde a conversa sem resposta mais antiga", () => {
    const r = montaMetricas({ ...base, conversaMaisAntiga: new Date("2026-12-15T14:17:40Z") });
    expect(r.metricas.conversas_espera_max_min).toBe(42);
  });
  it("sem conversa esperando = null", () => {
    expect(montaMetricas(base).metricas.conversas_espera_max_min).toBeNull();
    expect(montaMetricas({ ...base, conversaMaisAntiga: null }).metricas.conversas_espera_max_min).toBeNull();
  });
});

describe("links do painel", () => {
  const r = montaMetricas({
    agora: new Date("2026-12-15T15:00:00Z"),
    numeros: { vendas: 0, receita: 0, receita_ant: 0, ativadas: 0, inadimplentes: 0, em_aberto_cents: 0, nao_lidas: 0 },
    serie: [],
    fila: { total: 0, maisAntigo: null, primeiros: [] },
  });
  it("tem as 4 telas, todas caminhos relativos do painel", () => {
    expect(Object.keys(r.links).sort()).toEqual(["ativar", "conversas", "inadimplentes", "vendas"]);
    for (const href of Object.values(r.links)) {
      expect(href).toMatch(/^\/painel(\/[a-z]+)*(\?[a-z_]+=[a-z_]+(&[a-z_]+=[a-z_]+)*)?$/);
      expect(href).not.toContain("//");
    }
    expect(r.links).toEqual(LINKS_PAINEL);
  });
  it("sem histórico, não manda serie_diaria", () => {
    expect(r).not.toHaveProperty("serie_diaria");
  });
});

describe("série diária (?historico=1)", () => {
  it("diasAte: n dias terminando no dia pedido, do mais antigo ao mais novo", () => {
    expect(diasAte("2027-01-02", 4)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    const d = diasAte("2026-12-15", HISTORICO_DIAS);
    expect(d).toHaveLength(62);
    expect(d[0]).toBe("2026-10-15");
    expect(d[61]).toBe("2026-12-15");
  });
  it("todos os dias presentes, dia sem movimento = 0", () => {
    const s = serieDiaria("2026-12-15", { vendas: [], receita: [], ativadas: [] });
    expect(s).toHaveLength(62);
    expect(new Set(s.map((x) => x.dia)).size).toBe(62);
    for (const x of s) expect(x).toEqual({ dia: x.dia, vendas: 0, receita_cents: 0, ativadas: 0 });
  });
  it("junta as três consultas pelo dia, soma repetidos e ignora fora da janela", () => {
    const s = serieDiaria(
      "2026-12-15",
      {
        vendas: [{ dia: "2026-12-15", n: 2 }, { dia: "2026-10-15", n: 1 }, { dia: "2026-10-14", n: 9 }],
        receita: [{ dia: "2026-12-15", n: 29998 }, { dia: "2026-12-14", n: 4999 }, { dia: "2026-12-14", n: 1 }],
        ativadas: [{ dia: "2026-12-13", n: 3 }, { dia: "2026-12-16", n: 5 }],
      },
      HISTORICO_DIAS,
    );
    const por = Object.fromEntries(s.map((x) => [x.dia, x]));
    expect(por["2026-12-15"]).toEqual({ dia: "2026-12-15", vendas: 2, receita_cents: 29998, ativadas: 0 });
    expect(por["2026-12-14"]).toEqual({ dia: "2026-12-14", vendas: 0, receita_cents: 5000, ativadas: 0 });
    expect(por["2026-12-13"].ativadas).toBe(3);
    expect(por["2026-10-15"].vendas).toBe(1);
    expect(por["2026-10-14"]).toBeUndefined();
    expect(por["2026-12-16"]).toBeUndefined();
    expect(s.reduce((a, x) => a + x.vendas, 0)).toBe(3);
  });
  it("vai para a resposta só quando pedida, campo por campo", () => {
    const serie = serieDiaria("2026-12-15", { vendas: [{ dia: "2026-12-15", n: 1 }], receita: [], ativadas: [] });
    const r = montaMetricas({
      agora: new Date("2026-12-15T15:00:00Z"),
      numeros: { vendas: 1, receita: 0, receita_ant: 0, ativadas: 0, inadimplentes: 0, em_aberto_cents: 0, nao_lidas: 0 },
      serie: [],
      fila: { total: 0, maisAntigo: null, primeiros: [] },
      serieDiaria: serie,
    });
    expect(r.serie_diaria).toHaveLength(62);
    expect(r.serie_diaria?.at(-1)).toEqual({ dia: "2026-12-15", vendas: 1, receita_cents: 0, ativadas: 0 });
    expect(r.versao).toBe(1);
  });
});
