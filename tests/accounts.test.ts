import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { as, call, company, jar, PASSWORD } from "./helpers";
import { closeDb, schema, systemDb, tenant } from "@/server/db/client";
import { currentAuth } from "@/server/security/session";
import * as me from "@/app/api/me/route";
import * as email from "@/app/api/me/email/route";
import * as org from "@/app/api/org/route";
import * as transfer from "@/app/api/org/transfer/route";
import * as leave from "@/app/api/org/leave/route";
import * as people from "@/app/api/org/people/route";
import * as invites from "@/app/api/org/invites/route";
import * as accept from "@/app/api/invites/accept/route";
import * as login from "@/app/api/auth/login/route";
import * as switchTo from "@/app/api/auth/switch/route";
import * as all from "@/app/api/export/all/route";
import * as contacts from "@/app/api/contacts/route";
import * as connections from "@/app/api/connections/route";
import * as staffRoute from "@/app/api/staff/route";
import * as overview from "@/app/api/overview/route";
import { NextRequest } from "next/server";

afterAll(closeDb);

let n = 0;
/** Человек, приглашённый в компанию: его cookie и id. */
async function invited(owner: { cookie: string }, role: "admin" | "member" = "member") {
  as(owner);
  const mail = `person${++n}@example.com`;
  const r = await call(invites.POST, { body: { email: mail, role } });
  jar.clear();
  const token = (r.data.path as string).split("#")[1];
  expect((await call(accept.POST, { body: { token, name: `Человек ${n}`, password: PASSWORD } })).status).toBe(200);
  const auth = (await currentAuth())!;
  return { email: mail, auth, cookie: jar.get("session")! };
}
const roles = async (o: { cookie: string }) => { as(o); return Object.fromEntries((await call(people.GET)).data.people.map((p: { userId: string; role: string }) => [p.userId, p.role])); };

describe("аккаунт", () => {
  it("имя меняется у человека и на его месте в офисе, чужие поля не принимаются", async () => {
    const o = await company("Имя");
    expect((await call(me.PATCH, { method: "PATCH", body: { name: "Новое Имя" } })).status).toBe(200);
    expect((await call(me.GET)).data.userName).toBe("Новое Имя");
    const [seat] = await tenant(o.auth.orgId, (tx) => tx.select().from(schema.staff).where(eq(schema.staff.userId, o.auth.userId)));
    expect(seat.name).toBe("Новое Имя");
    expect((await call(me.PATCH, { method: "PATCH", body: { name: "Х", role: "owner" } })).status).toBe(400);
  });

  it("почта меняется только с паролем и только на свободную", async () => {
    const other = await company("Занятая"), o = await company("Почта");
    const put = (body: unknown) => call(email.PUT, { method: "PUT", body });
    expect((await put({ email: "new-address@example.com", password: "ne-tot-parol-1" })).status).toBe(400);
    expect((await put({ email: other.email, password: PASSWORD })).status).toBe(409);
    expect((await put({ email: "New-Address@example.com", password: PASSWORD })).status).toBe(200);
    jar.clear();
    expect((await call(login.POST, { body: { email: o.email, password: PASSWORD } })).status).toBe(401);
    expect((await call(login.POST, { body: { email: "new-address@example.com", password: PASSWORD } })).status).toBe(200);
  });

  it("владение передаётся с паролем: владелец всегда ровно один", async () => {
    const o = await company("Передача"), p = await invited(o), stranger = await company("Чужая");
    as(p);
    expect((await call(transfer.POST, { body: { userId: p.auth.userId, password: PASSWORD } })).status).toBe(403);
    as(o);
    expect((await call(transfer.POST, { body: { userId: p.auth.userId, password: "ne-tot-parol-1" } })).status).toBe(400);
    expect((await call(transfer.POST, { body: { userId: stranger.auth.userId, password: PASSWORD } })).status).toBe(404);
    // два одновременных нажатия: проходит одно
    const both = await Promise.all([1, 2].map(() => call(transfer.POST, { body: { userId: p.auth.userId, password: PASSWORD } })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(await roles(p)).toEqual({ [o.auth.userId]: "admin", [p.auth.userId]: "owner" });
  });

  it("сотрудник уходит сам: доступ пропадает, работа остаётся, владелец уйти не может", async () => {
    const o = await company("Уход"), p = await invited(o);
    as(o);
    expect((await call(leave.POST, { body: {} })).status).toBe(409);
    as(p);
    const r = await call(leave.POST, { body: {} });
    expect(r).toMatchObject({ status: 200, data: { next: "/login" } });
    as(p);
    expect((await call(me.GET)).status).toBe(401);
    expect(Object.keys(await roles(o))).toEqual([o.auth.userId]);
  });

  it("без компании можно войти и открыть новую", async () => {
    const o = await company("Последняя"), p = await invited(o);
    as(p);
    await call(leave.POST, { body: {} });
    jar.clear();
    const r = await call(login.POST, { body: { email: p.email, password: PASSWORD } });
    expect(r.status).toBe(409);
    expect(r.data.fields.company).toHaveLength(1);
    // неверный пароль не выдаёт, что компании нет
    expect((await call(login.POST, { body: { email: p.email, password: "ne-tot-parol-1", company: "Моя" } })).status).toBe(401);
    expect((await call(login.POST, { body: { email: p.email, password: PASSWORD, company: "Моя" } })).status).toBe(200);
    expect(await currentAuth()).toMatchObject({ role: "owner", orgName: "Моя" });
  });

  it("аккаунт удаляется насовсем, но не раньше, чем передана компания", async () => {
    const o = await company("Удаление"), p = await invited(o, "admin");
    as(o);
    expect((await call(me.DELETE, { method: "DELETE", body: { password: PASSWORD } })).status).toBe(409);
    as(p);
    expect((await call(me.DELETE, { method: "DELETE", body: { password: "ne-tot-parol-1" } })).status).toBe(400);
    expect((await call(me.DELETE, { method: "DELETE", body: { password: PASSWORD } })).status).toBe(200);
    expect(await (await systemDb()).select().from(schema.users).where(eq(schema.users.id, p.auth.userId))).toEqual([]);
    const seats = await tenant(o.auth.orgId, (tx) => tx.select().from(schema.staff).where(and(eq(schema.staff.kind, "human"), eq(schema.staff.name, `Человек ${n}`))));
    expect(seats).toHaveLength(1);
    expect(seats[0]).toMatchObject({ userId: null });
    expect(seats[0].archivedAt).not.toBeNull();
  });

  it("последняя компания удаляется вместе с аккаунтом, а если есть другая — человек оказывается в ней", async () => {
    const o = await company("Раз");
    await call(org.POST, { body: { company: "Два" } });
    const del = (body: unknown) => call(org.DELETE, { method: "DELETE", body });
    expect((await del({ password: "ne-tot-parol-1" })).status).toBe(400);
    expect((await del({ password: PASSWORD, account: true })).data).toEqual({ next: "/app" });
    expect(await currentAuth()).toMatchObject({ orgName: "Раз", userId: o.auth.userId });
    expect((await del({ password: PASSWORD, account: true })).data).toEqual({ next: "/" });
    expect(await (await systemDb()).select().from(schema.users).where(eq(schema.users.id, o.auth.userId))).toEqual([]);
  });

  it("вторая компания открывается отдельно, данные первой в ней не видны", async () => {
    const o = await company("Первая");
    await call(contacts.POST, { body: { name: "Секретный клиент" } });
    expect((await call(org.POST, { body: { company: "Вторая" } })).status).toBe(200);
    const now = (await call(me.GET)).data;
    expect(now).toMatchObject({ orgName: "Вторая", role: "owner" });
    expect(now.orgs).toHaveLength(2);
    expect((await call(contacts.GET, { path: "/api/contacts?q=" })).data).toEqual([]);
    expect((await call(switchTo.POST, { body: { orgId: o.auth.orgId } })).status).toBe(200);
    expect((await call(contacts.GET, { path: "/api/contacts?q=" })).data).toHaveLength(1);
  });
});

describe("полная выгрузка", () => {
  const load = async () => {
    const res = await all.GET(new NextRequest(`http://localhost:4321/api/export/all${n++}`, { headers: { host: "localhost:4321" } }), { params: Promise.resolve({}) });
    return { status: res.status, text: await res.text() };
  };
  it("все данные своей компании, без ключей и чужих строк, только владельцу", async () => {
    const other = await company("Чужая выгрузка");
    await call(contacts.POST, { body: { name: "Чужой клиент" } });
    const o = await company("Своя выгрузка"), p = await invited(o, "admin");
    as(o);
    await call(contacts.POST, { body: { name: "Наш клиент" } });
    await call(connections.POST, { body: { provider: "anthropic", label: "Claude", key: "sk-secret-value-123", model: "claude-opus-5-6" } });
    const { status, text } = await load();
    expect(status).toBe(200);
    const data = JSON.parse(text);
    expect(data.company).toBe("Своя выгрузка");
    expect(data.contacts.map((c: { name: string }) => c.name)).toEqual(["Наш клиент"]);
    expect(text).not.toContain("Чужой клиент");
    expect(text).not.toContain(other.auth.orgId);
    for (const secret of ["sk-secret-value-123", "keyEnc", "transcript", "passwordHash", "tokenEnc"]) expect(text).not.toContain(secret);
    as(p);
    expect((await load()).status).toBe(403);
  });
});

describe("первые шаги", () => {
  it("офис знает, была ли у компании хоть одна задача", async () => {
    await company("Старт");
    expect((await call(overview.GET)).data).toMatchObject({ started: false });
    expect((await call(staffRoute.POST, { body: { template: "sales", name: "Вера" } })).status).toBe(200);
  });
});
