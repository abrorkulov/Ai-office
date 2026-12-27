import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, call, company, PASSWORD } from "./helpers";

const SECRET = `whsec_${Buffer.from("tests-only-secret-of-the-webhook").toString("base64")}`;
const MONTH = "11111111-1111-4111-8111-111111111111", YEAR = "22222222-2222-4222-8222-222222222222";
type Sub = { id: string; status: string; units: number; amount: number; recurring_interval: string; started_at: string; created_at: string; current_period_end: string; cancel_at_period_end: boolean; customer_id: string; metadata: Record<string, string>; pending_update: { units: number } | null };

/** Polar понарошку: помнит подписки и отвечает теми же полями, что настоящий. */
const polar = { subs: new Map<string, Sub>(), checkouts: new Map<string, { status: string; metadata: Record<string, string>; subscription_id: string | null }>(), log: [] as string[], declined: false, down: false, n: 0 };
function buy(orgId: string, userId: string, units = 1, o: Partial<Sub> = {}) {
  const id = `sub_${++polar.n}`, at = new Date(Date.now() + polar.n * 1000).toISOString();
  polar.subs.set(id, { id, status: "active", units, amount: 4900 + 2900 * (units - 1), recurring_interval: "month", started_at: at, created_at: at, current_period_end: new Date(Date.now() + 20 * 864e5).toISOString(), cancel_at_period_end: false, customer_id: `cus_${userId}`, metadata: { org_id: orgId, user_id: userId }, pending_update: null, ...o });
  return id;
}
const real = globalThis.fetch;
async function fake(url: string | URL | Request, init?: RequestInit): Promise<Response> {
  const u = new URL(String(url));
  if (u.host !== "sandbox-api.polar.sh") throw new Error(`лишний запрос: ${u.host}`);
  const method = init?.method ?? "GET", body = init?.body ? JSON.parse(String(init.body)) : undefined, [, , kind, id] = u.pathname.split("/");
  polar.log.push(`${method} ${kind}${id ? "/*" : ""}${body ? ` ${Object.keys(body)[0]}` : ""}`);
  expect((init?.headers as Record<string, string>)["polar-version"]).toBe("2027-01");
  if (polar.down) return new Response("oops", { status: 503 });
  if (kind === "checkouts") return method === "POST" ? Response.json({ url: `https://sandbox.polar.sh/checkout/${body.units}` }, { status: 201 }) : Response.json(polar.checkouts.get(id));
  if (kind === "customer-sessions") return Response.json({ customer_portal_url: `https://sandbox.polar.sh/portal/${body.customer_id}` }, { status: 201 });
  const s = polar.subs.get(id);
  if (!s) return new Response("{}", { status: 404 });
  if (method === "DELETE") { if (s.status === "canceled") return new Response("{}", { status: 403 }); s.status = "canceled"; }
  if (method === "PATCH") {
    if (body.units && body.proration_behavior === "invoice") { if (polar.declined) return new Response("{}", { status: 402 }); s.units = body.units; s.pending_update = null; }
    else if (body.units) s.pending_update = { units: body.units };
    if ("pending_update" in body) s.pending_update = null;
    if ("cancel_at_period_end" in body) s.cancel_at_period_end = body.cancel_at_period_end;
  }
  return Response.json(s);
}

let q = 0;
async function hook(id: string, type = "subscription.updated", o: { secret?: Buffer | string; at?: number } = {}) {
  const { POST } = await import("@/app/api/hooks/polar/route");
  const raw = JSON.stringify({ type, data: { id } }), at = String(Math.floor((o.at ?? Date.now()) / 1000)), mid = `evt_${++q}`;
  const sign = createHmac("sha256", o.secret ?? Buffer.from(SECRET.slice(6), "base64")).update(`${mid}.${at}.${raw}`).digest("base64");
  return (await POST(new NextRequest("http://localhost:4321/api/hooks/polar", { method: "POST", body: raw, headers: { "webhook-id": mid, "webhook-timestamp": at, "webhook-signature": `v1,AAAA v1,${sign}` } }))).status;
}
const plan = async () => (await call((await import("@/app/api/billing/route")).GET)).data;
const docs = async () => (await call((await import("@/app/api/docs/route")).GET)).status;
const floors = async (n: number) => call((await import("@/app/api/billing/floors/route")).PUT, { method: "PUT", body: { floors: n } });

beforeAll(() => {
  Object.assign(process.env, { POLAR_ACCESS_TOKEN: "polar_tests_only", POLAR_WEBHOOK_SECRET: SECRET, POLAR_PRODUCT_MONTH: MONTH, POLAR_PRODUCT_YEAR: YEAR, POLAR_SERVER: "sandbox", APP_URL: "http://localhost:4321" });
  vi.resetModules();
  globalThis.fetch = fake as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = real;
  for (const k of ["POLAR_ACCESS_TOKEN", "POLAR_WEBHOOK_SECRET", "POLAR_PRODUCT_MONTH", "POLAR_PRODUCT_YEAR", "POLAR_SERVER", "APP_URL"]) delete process.env[k];
});
beforeEach(() => { polar.log.length = 0; polar.declined = polar.down = false; });

describe("тариф", () => {
  it("без оплаты офис закрыт, но данные можно забрать, а компанию удалить", async () => {
    const c = await company("Закрытая");
    as(c);
    expect(await docs()).toBe(402);
    expect(await plan()).toMatchObject({ enabled: true, open: false, owner: true, plan: null });
    expect((await call((await import("@/app/api/me/route")).GET)).data.open).toBe(false);
    const all = await (await import("@/app/api/export/all/route")).GET(new NextRequest("http://localhost:4321/api/export/all", { headers: { host: "localhost:4321" } }), { params: Promise.resolve({}) });
    expect(all.status).toBe(200);
    expect((await call((await import("@/app/api/org/route")).DELETE, { method: "DELETE", body: { password: PASSWORD, account: true } })).status).toBe(200);
  });

  it("оплата открывает офис: сразу по возвращении и по вебхуку", async () => {
    const c = await company("Оплата"), { POST } = await import("@/app/api/billing/checkout/route"), { POST: sync } = await import("@/app/api/billing/sync/route");
    as(c);
    const r = await call(POST, { body: { floors: 3, every: "month" } });
    expect(r.data.url).toBe("https://sandbox.polar.sh/checkout/3");
    polar.checkouts.set("checkout_1", { status: "confirmed", metadata: { org_id: c.auth.orgId }, subscription_id: null });
    expect((await call(sync, { body: { checkout: "checkout_1" } })).data.state).toBe("wait");
    expect(await docs()).toBe(402);
    polar.checkouts.set("checkout_1", { status: "succeeded", metadata: { org_id: c.auth.orgId }, subscription_id: buy(c.auth.orgId, c.auth.userId, 3) });
    expect((await call(sync, { body: { checkout: "checkout_1" } })).data.state).toBe("done");
    expect(await docs()).toBe(200);
    expect(await plan()).toMatchObject({ open: true, floors: 3, plan: { amount: 10700, every: "month", mine: true, ending: false } });
    expect((await call(POST, { body: { floors: 1, every: "month" } })).status).toBe(409);
  });

  it("чужой платёж свою компанию не открывает", async () => {
    const a = await company("Своя"), b = await company("Чужая"), { POST: sync } = await import("@/app/api/billing/sync/route");
    polar.checkouts.set("checkout_2", { status: "succeeded", metadata: { org_id: b.auth.orgId }, subscription_id: buy(b.auth.orgId, b.auth.userId) });
    as(a);
    expect((await call(sync, { body: { checkout: "checkout_2" } })).status).toBe(404);
    expect(await docs()).toBe(402);
  });

  it("вебхук верит только своей свежей подписи", async () => {
    const c = await company("Подпись"), id = buy(c.auth.orgId, c.auth.userId);
    expect(await hook(id, "subscription.active", { secret: "not-the-secret" })).toBe(403);
    expect(await hook(id, "subscription.active", { at: Date.now() - 10 * 60_000 })).toBe(403);
    as(c);
    expect(await docs()).toBe(402);
    expect(await hook(id, "subscription.active", { secret: Buffer.from(SECRET, "utf8") })).toBe(202); // прежняя схема подписи
    expect(await docs()).toBe(200);
  });

  it("устаревшее событие ничего не портит: состояние берётся у Polar", async () => {
    const c = await company("Порядок"), old = buy(c.auth.orgId, c.auth.userId, 1, { status: "canceled" }), id = buy(c.auth.orgId, c.auth.userId, 2);
    await hook(id);
    expect(await hook(old, "subscription.revoked")).toBe(202);
    as(c);
    expect(await plan()).toMatchObject({ open: true, floors: 2 });
  });

  it("вторая подписка той же компании прекращается, а не списывает деньги вдвойне", async () => {
    const c = await company("Дважды"), one = buy(c.auth.orgId, c.auth.userId), two = buy(c.auth.orgId, c.auth.userId, 2);
    await hook(two); await hook(one);
    expect([polar.subs.get(one)!.status, polar.subs.get(two)!.status]).toEqual(["canceled", "active"]);
  });

  it("неудачное продление офис не закрывает, отзыв закрывает и останавливает ИИ", async () => {
    const c = await company("Просрочка"), id = buy(c.auth.orgId, c.auth.userId), s = polar.subs.get(id)!;
    await hook(id); as(c);
    s.status = "past_due"; await hook(id);
    expect(await docs()).toBe(200);
    expect((await floors(2)).status).toBe(409);
    s.status = "canceled"; await hook(id);
    expect(await docs()).toBe(402);
    const { systemDb, schema } = await import("@/server/db/client"), db = await systemDb(), { claimRun } = await import("@/server/agent/runner");
    const [ai] = await db.insert(schema.staff).values({ orgId: c.auth.orgId, kind: "ai", name: "Вера", title: "Sales", department: "sales", avatar: "sales" }).returning();
    await db.insert(schema.runs).values({ orgId: c.auth.orgId, staffId: ai.id, trigger: "chat", prompt: "x" });
    expect(await claimRun()).toBeNull();
    s.status = "active"; await hook(id);
    expect((await claimRun())?.orgId).toBe(c.auth.orgId);
  });
});

describe("этажи", () => {
  async function paid(name: string, n = 1) {
    const c = await company(name), id = buy(c.auth.orgId, c.auth.userId, n);
    await hook(id); as(c);
    return { ...c, id, s: polar.subs.get(id)! };
  }
  const hire = async (i: number) => call((await import("@/app/api/staff/route")).POST, { body: { template: "sales", name: `ИИ ${i}` } });

  it("десятому сотруднику нужен второй этаж", async () => {
    const c = await paid("Рост");
    for (let i = 0; i < 9; i++) expect((await hire(i)).status).toBe(200);
    expect((await hire(9)).data.error).toBe("Все места на ваших этажах заняты. Добавьте этаж");
    expect((await floors(2)).status).toBe(200);
    expect(c.s.units).toBe(2);
    expect((await hire(9)).status).toBe(200);
    expect((await floors(1)).status).toBe(409);
  });

  it("банк отказал: этаж не появился", async () => {
    await paid("Отказ");
    polar.declined = true;
    expect((await floors(2)).data.error).toMatch(/^Банк не принял платёж/);
    expect((await plan()).floors).toBe(1);
  });

  it("меньше этажей становится со следующего срока, и это можно отменить", async () => {
    const c = await paid("Меньше", 3);
    expect((await floors(2)).status).toBe(200);
    expect(await plan()).toMatchObject({ floors: 3, plan: { nextFloors: 2 } });
    expect((await floors(3)).status).toBe(200);
    expect((await plan()).plan.nextFloors).toBeNull();
    c.s.units = 2; await hook(c.id);
    expect((await plan()).floors).toBe(2);
  });

  it("этажи меняет только владелец", async () => {
    const c = await paid("Права"), { systemDb, schema } = await import("@/server/db/client"), db = await systemDb();
    await db.update(schema.memberships).set({ role: "admin" }).where(eq(schema.memberships.orgId, c.auth.orgId));
    expect((await floors(2)).status).toBe(403);
    expect(c.s.units).toBe(1);
  });
});

describe("конец тарифа", () => {
  const ending = async (v: boolean) => (await call((await import("@/app/api/billing/ending/route")).PUT, { method: "PUT", body: { ending: v } })).status;
  const del = async () => (await call((await import("@/app/api/org/route")).DELETE, { method: "DELETE", body: { password: PASSWORD } })).status;

  it("отмена доживает оплаченный срок и возобновляется", async () => {
    const c = await company("Отмена"), id = buy(c.auth.orgId, c.auth.userId);
    await hook(id); as(c);
    expect(await ending(true)).toBe(200);
    expect(await plan()).toMatchObject({ open: true, plan: { ending: true } });
    expect((await floors(2)).status).toBe(409);
    expect(await ending(false)).toBe(200);
    expect(polar.subs.get(id)!.cancel_at_period_end).toBe(false);
  });

  it("вместе с компанией прекращается и подписка, а без связи с Polar компания остаётся", async () => {
    const c = await company("Удаление"), id = buy(c.auth.orgId, c.auth.userId);
    await hook(id); as(c);
    polar.down = true;
    expect(await del()).toBe(502);
    polar.down = false;
    expect(await docs()).toBe(200);
    expect(await del()).toBe(200);
    expect(polar.subs.get(id)!.status).toBe("canceled");
    // оплата догнала уже удалённую компанию
    const late = buy(c.auth.orgId, c.auth.userId);
    await hook(late);
    expect(polar.subs.get(late)!.status).toBe("canceled");
  });

  it("после передачи компании прежний владелец не платит, а новый не видит его карту", async () => {
    const c = await company("Передача"), id = buy(c.auth.orgId, c.auth.userId, 2);
    await hook(id);
    const next = await company("Новый владелец"), { systemDb, schema } = await import("@/server/db/client"), db = await systemDb();
    await db.insert(schema.memberships).values({ orgId: c.auth.orgId, userId: next.auth.userId, role: "admin" });
    as(c);
    expect((await call((await import("@/app/api/org/transfer/route")).POST, { body: { userId: next.auth.userId, password: PASSWORD } })).status).toBe(200);
    expect(polar.subs.get(id)!.cancel_at_period_end).toBe(true);
    as(next);
    await call((await import("@/app/api/auth/switch/route")).POST, { body: { orgId: c.auth.orgId } });
    expect(await plan()).toMatchObject({ open: true, plan: { mine: false, ending: true } });
    expect((await call((await import("@/app/api/billing/portal/route")).POST, { body: {} })).status).toBe(403);
    expect((await call((await import("@/app/api/billing/checkout/route")).POST, { body: { floors: 2, every: "year" } })).status).toBe(200);
    const own = buy(c.auth.orgId, next.auth.userId, 2);
    await hook(own);
    expect(polar.subs.get(id)!.status).toBe("canceled");
    expect(await plan()).toMatchObject({ plan: { mine: true } });
  });

  it("потерянный вебхук догоняет проверка раз в час", async () => {
    const c = await company("Потеря"), id = buy(c.auth.orgId, c.auth.userId, 1, { current_period_end: new Date(Date.now() - 60_000).toISOString() });
    await hook(id); as(c);
    polar.subs.get(id)!.status = "canceled";
    const { reconcile } = await import("@/server/billing");
    await reconcile();
    expect(await docs()).toBe(200);
    await reconcile(Date.now() + 2 * 3600_000);
    expect(await docs()).toBe(402);
  });
});

it("неполные настройки оплаты не дают серверу запуститься", async () => {
  delete process.env.POLAR_WEBHOOK_SECRET;
  vi.resetModules();
  const { env } = await import("@/server/env");
  expect(() => env()).toThrow(/POLAR_WEBHOOK_SECRET/);
  process.env.POLAR_WEBHOOK_SECRET = SECRET;
});

describe("решения сервиса", () => {
  it("открытый без оплаты офис работает, закрытый не работает и не платит", async () => {
    const c = await company("Подарок");
    const [{ schema, systemDb }, checkout] = await Promise.all([import("@/server/db/client"), import("@/app/api/billing/checkout/route")]);
    const set = async (x: { gift?: boolean; blockedAt?: Date | null }) => (await systemDb()).update(schema.organizations).set(x).where(eq(schema.organizations.id, c.auth.orgId));
    expect(await docs()).toBe(402);
    await set({ gift: true });
    expect(await docs()).toBe(200);
    expect(await plan()).toMatchObject({ gift: true, open: true });
    expect((await floors(2)).status).toBe(409);
    await set({ blockedAt: new Date() });
    expect(await docs()).toBe(423);
    expect((await call(checkout.POST, { body: { floors: 1, every: "month" } })).status).toBe(423);
    await set({ blockedAt: null, gift: false });
    expect(await docs()).toBe(402);
  });
});
