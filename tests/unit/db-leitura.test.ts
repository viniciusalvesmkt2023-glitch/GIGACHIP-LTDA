import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("consulta só de leitura (pode ser repetida numa conexão nova)", async () => {
  const { isReadOnlyQuery } = await import("@/lib/server/db");
  it("select e with simples são leitura", () => {
    expect(isReadOnlyQuery("select status::text, count(*) from public.orders group by status")).toBe(true);
    expect(isReadOnlyQuery("\n    with janela as (select 1) select * from janela")).toBe(true);
  });
  it("qualquer escrita, trava de linha ou sequência não é repetida", () => {
    expect(isReadOnlyQuery("update public.lines set sheet_pending = true")).toBe(false);
    expect(isReadOnlyQuery("insert into public.audit_log values (?)")).toBe(false);
    expect(isReadOnlyQuery("with x as (update public.orders set a = 1 returning *) select * from x")).toBe(false);
    expect(isReadOnlyQuery("select * from public.orders where id = ? for update")).toBe(false);
    expect(isReadOnlyQuery("select set_config('gc.actor_type', ?, true)")).toBe(false);
  });
});

describe("falha passageira de conexão", async () => {
  const { isTransientDbError } = await import("@/lib/server/db");
  it("tenta de novo quando a conexão cai ou o pooler recusa", () => {
    expect(isTransientDbError(Object.assign(new Error("write CONNECTION_CLOSED"), { code: "CONNECTION_CLOSED" }))).toBe(true);
    expect(isTransientDbError(Object.assign(new Error("x"), { code: "ECONNRESET" }))).toBe(true);
    expect(isTransientDbError(Object.assign(new Error("terminating connection"), { code: "57P01" }))).toBe(true);
    expect(isTransientDbError(new Error("Max client connections reached"))).toBe(true);
  });
  it("não repete erro de verdade (SQL errado, regra do banco)", () => {
    expect(isTransientDbError(Object.assign(new Error("syntax error"), { code: "42601" }))).toBe(false);
    expect(isTransientDbError(Object.assign(new Error("violates check constraint"), { code: "23514" }))).toBe(false);
  });
});

describe("gravação que pode repetir (D91)", async () => {
  const { retryIdempotentWrite } = await import("@/lib/server/db");
  const caiu = () => Object.assign(new Error("write CONNECTION_DESTROYED"), { code: "CONNECTION_DESTROYED" });
  it("repete quando a conexão cai", async () => {
    let n = 0;
    const r = await retryIdempotentWrite(async () => { if (++n < 3) throw caiu(); return "ok"; }, 1);
    expect([r, n]).toEqual(["ok", 3]);
  });
  it("desiste depois de 3 vezes", async () => {
    let n = 0;
    await expect(retryIdempotentWrite(async () => { n++; throw caiu(); }, 1)).rejects.toThrow("CONNECTION_DESTROYED");
    expect(n).toBe(3);
  });
  it("não repete erro nos dados", async () => {
    let n = 0;
    await expect(retryIdempotentWrite(async () => { n++; throw Object.assign(new Error("x"), { code: "23505" }); }, 1)).rejects.toThrow("x");
    expect(n).toBe(1);
  });
});

describe("conexão parada (D93)", async () => {
  const { isStale } = await import("@/lib/server/db");
  it("só troca se passou do tempo e não há nada em andamento", () => {
    expect(isStale(20_000, 0, 0)).toBe(true);
    expect(isStale(5_000, 0, 0)).toBe(false);
    expect(isStale(60_000, 0, 1)).toBe(false);
  });
});
