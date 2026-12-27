import { describe, expect, it } from "vitest";
import { auditLines, type AuditCharge, type AuditInput, type AuditLine } from "@/lib/domain/auditoria";
import { parseDate } from "@/lib/domain/billing";

const today = parseDate("2026-12-27");
const line = (id: string, name: string | null, o: Partial<AuditLine> = {}): AuditLine => ({
  id, msisdn: `+55119${id.padStart(8, "0")}`, name, sheetRow: null, inUse: true, priceCents: 14999, activatedOn: "2026-06-01", customerId: null, red: false, ...o,
});
const charge = (customerId: string, state: AuditCharge["state"], due: string, cents = 14999): AuditCharge => ({ id: `${customerId}-${due}-${state}`, customerId, state, cents, due, paidOn: state === "paga" ? due : null, url: null });
const run = (o: Partial<AuditInput>) => auditLines({ lines: [], customers: [], charges: [], subscriptions: [], dismissed: {}, ...o }, today);

describe("auditoria planilha × Asaas (D87)", () => {
  it("quem pagou no mês está certo", () => {
    const r = run({ lines: [line("1", "Ana Souza")], customers: [{ id: "a", name: "ANA SOUZA" }], charges: [charge("a", "paga", "2026-12-10")], subscriptions: [{ customerId: "a", cents: 14999 }] });
    expect(r).toMatchObject({ inUse: 1, ok: 1, items: [] });
  });
  it("vencida e usando, mesmo tendo pago outra; soma as vencidas", () => {
    const r = run({ lines: [line("1", "Ana Souza")], customers: [{ id: "a", name: "Ana Souza" }], charges: [charge("a", "vencida", "2026-12-20"), charge("a", "vencida", "2026-11-20"), charge("a", "paga", "2026-12-10")] });
    expect(r.items[0]).toMatchObject({ kind: "em_atraso", overdueCents: 29998, daysLate: 37, check: null });
  });
  it("linha bloqueada não aparece", () => {
    const r = run({ lines: [line("1", "Ana Souza", { inUse: false })], customers: [{ id: "a", name: "Ana Souza" }], charges: [charge("a", "vencida", "2026-12-20")] });
    expect(r).toMatchObject({ inUse: 0, items: [] });
  });
  it("sem cadastro no Asaas", () => {
    expect(run({ lines: [line("1", "Ana Souza"), line("2", null)] }).items.map((i) => i.kind)).toEqual(["sem_cadastro", "sem_cadastro"]);
  });
  it("parou de ser cobrado, ou o último pagamento foi estornado", () => {
    const c = [{ id: "a", name: "Ana Souza" }];
    expect(run({ lines: [line("1", "Ana Souza")], customers: c, charges: [charge("a", "paga", "2026-10-10")] }).items[0].kind).toBe("sem_pagamento");
    expect(run({ lines: [line("1", "Ana Souza")], customers: c, charges: [charge("a", "paga", "2026-11-20"), charge("a", "estornada", "2026-12-20")] }).items[0].kind).toBe("sem_pagamento");
  });
  it("linha nova com a primeira cobrança ainda por vencer está certa; sem cobrança nenhuma, não", () => {
    const nova = { lines: [line("1", "Ana Souza", { activatedOn: "2026-12-20" })], customers: [{ id: "a", name: "Ana Souza" }] };
    expect(run({ ...nova, charges: [charge("a", "pendente", "2027-01-05")] }).items).toEqual([]);
    expect(run(nova).items[0].kind).toBe("sem_pagamento");
  });
  it("duas linhas e uma cobrança; com o valor somado está certo", () => {
    const two = { lines: [line("1", "Ana Souza"), line("2", "Ana Souza")], customers: [{ id: "a", name: "Ana Souza" }] };
    expect(run({ ...two, charges: [charge("a", "paga", "2026-12-10")] }).items.map((i) => i.kind)).toEqual(["cobra_a_menos", "cobra_a_menos"]);
    expect(run({ ...two, charges: [charge("a", "paga", "2026-12-10", 29998)] }).items).toEqual([]);
    expect(run({ ...two, charges: [charge("a", "paga", "2026-12-10"), charge("a", "paga", "2026-12-12")] }).items).toEqual([]);
  });
  it("nome parecido ou repetido no Asaas pede conferência; ligação já feita não", () => {
    const charges = [charge("a", "vencida", "2026-12-20")];
    expect(run({ lines: [line("1", "Ana Souza")], customers: [{ id: "a", name: "Ana Souza Lima" }], charges }).items[0].check).toBe("Ana Souza Lima");
    expect(run({ lines: [line("1", "Ana Souza")], customers: [{ id: "a", name: "Ana Souza" }, { id: "b", name: "Ana Souza" }], charges }).items[0].check).toBe("Ana Souza");
    expect(run({ lines: [line("1", "Aninha", { customerId: "a" })], customers: [{ id: "a", name: "Ana Souza" }], charges }).items[0].check).toBeNull();
  });
  it("pagou a última e sobrou uma antiga em aberto: separado do atraso", () => {
    const r = run({ lines: [line("1", "Ana Souza")], customers: [{ id: "a", name: "Ana Souza" }], charges: [charge("a", "vencida", "2026-09-10"), charge("a", "paga", "2026-12-10")] });
    expect(r.items.map((i) => i.kind)).toEqual(["cobranca_antiga"]);
  });
  it("quem só está no Asaas não aparece; baixa fica anotada na linha ativa", () => {
    const base = { customers: [{ id: "a", name: "Ana Souza" }], charges: [charge("a", "vencida", "2026-12-20")] };
    expect(run(base)).toEqual({ inUse: 0, ok: 0, items: [] });
    expect(run({ ...base, lines: [line("1", "Ana Souza")], dismissed: { a: "Cancelou" } }).items[0].dismissed).toBe("Cancelou");
  });
});
