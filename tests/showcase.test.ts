import { beforeAll, describe, expect, it, vi } from "vitest";

let cookie = "";
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (cookie ? { value: cookie } : undefined), set: (_: string, v: string) => void (cookie = v) }),
  headers: async () => new Headers(),
}));

/** Витрина держит данные в памяти, поэтому с настоящим Postgres её не бывает. */
describe.skipIf(!!process.env.TEST_DATABASE_URL)("витрина без базы", () => {
  beforeAll(() => {
    vi.stubEnv("SHOWCASE", "true");
    vi.stubEnv("NODE_ENV", "production");
  });
  /** Другая машина: та же cookie, чистая память. */
  const elsewhere = async () => {
    vi.resetModules();
    const g = globalThis as Record<string, unknown>;
    delete g.__db;
    const [{ currentAuth }, { startDemo, register }, { systemDb, tenant, schema }, { expiryOf }] = await Promise.all([import("@/server/security/session"), import("@/server/modules/accounts"), import("@/server/db/client"), import("@/server/modules/showcase")]);
    return { currentAuth, startDemo, register, systemDb, tenant, schema, expiryOf };
  };

  it("гость попадает в ту же компанию на другой машине", async () => {
    const a = await elsewhere();
    await a.startDemo();
    const me = (await a.currentAuth())!;
    const ids = async (x: typeof a) => (await x.tenant(me.orgId, (tx) => tx.select({ id: x.schema.staff.id }).from(x.schema.staff))).map((r) => r.id).sort();
    const here = await ids(a);
    expect(me.demo && here.length > 5).toBe(true);

    const b = await elsewhere();
    // страница открывает сразу много запросов: компания должна собраться один раз
    const many = await Promise.all(Array.from({ length: 6 }, () => b.currentAuth()));
    expect(many.map((x) => x?.orgId)).toEqual(Array(6).fill(me.orgId));
    expect(await ids(b)).toEqual(here);
    expect(await (await b.systemDb()).select().from(b.schema.organizations)).toHaveLength(1);
  });

  it("гости не видят друг друга, а чужие и старые токены не подходят", async () => {
    const a = await elsewhere();
    cookie = "";
    await a.startDemo();
    const one = (await a.currentAuth())!.orgId;
    cookie = "";
    await a.startDemo();
    expect((await a.currentAuth())!.orgId).not.toBe(one);
    const tail = "a".repeat(43);
    for (const t of ["", "x", tail, `${(Date.now() - 7 * 3600_000).toString(36)}.${tail}`, `${(Date.now() + 3600_000).toString(36)}.${tail}`]) expect(a.expiryOf(t)).toBeNull();
    cookie = tail;
    expect(await a.currentAuth()).toBeNull();
  });

  it("регистрация закрыта", async () => {
    const a = await elsewhere();
    await expect(a.register({ company: "A", name: "B", email: "c@example.com", password: "long-password-1" })).rejects.toMatchObject({ status: 403 });
  });
});
