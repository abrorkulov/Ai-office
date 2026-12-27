import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, desc, eq, sql } from "drizzle-orm";
import { as, call, company, jar, PASSWORD } from "./helpers";
import { closeDb, schema, systemDb, tenant } from "@/server/db/client";
import { currentAuth } from "@/server/security/session";
import * as overview from "@/app/api/admin/route";
import * as orgs from "@/app/api/admin/orgs/route";
import * as org from "@/app/api/admin/orgs/[id]/route";
import * as users from "@/app/api/admin/users/route";
import * as user from "@/app/api/admin/users/[id]/route";
import * as devices from "@/app/api/admin/users/[id]/sessions/route";
import * as reset from "@/app/api/admin/users/[id]/reset/route";
import * as log from "@/app/api/admin/log/route";
import * as docs from "@/app/api/docs/route";
import * as me from "@/app/api/me/route";
import * as login from "@/app/api/auth/login/route";
import * as resetSelf from "@/app/api/auth/reset/route";
import * as demo from "@/app/api/auth/demo/route";
import * as staff from "@/app/api/staff/route";

afterAll(closeDb);
type C = Awaited<ReturnType<typeof company>>;
let boss: C, shop: C;
const at = (id: string) => ({ params: { id } });
const patch = (h: Parameters<typeof call>[0], id: string, body: unknown) => call(h, { method: "PATCH", body, ...at(id) });
const row = async (id: string) => (await (await systemDb()).select().from(schema.users).where(eq(schema.users.id, id)))[0];

beforeAll(async () => {
  shop = await company("Лавка");
  boss = await company("Сервис");
  await (await systemDb()).update(schema.users).set({ superadmin: true }).where(eq(schema.users.id, boss.auth.userId));
});

describe("вход в управление", () => {
  it("посторонний, владелец компании и гость демо получают «не найдено» на каждый адрес", async () => {
    const every = async () => {
      const id = shop.auth.orgId, u = boss.auth.userId, m = (h: Parameters<typeof call>[0], method: string, body: unknown, x = id) => call(h, { method, body, ...at(x) });
      return (await Promise.all([
        call(overview.GET), call(orgs.GET), call(org.GET, at(id)), m(org.PATCH, "PATCH", { blocked: true }), m(org.DELETE, "DELETE", { name: "Лавка", password: PASSWORD }),
        call(users.GET), m(user.PATCH, "PATCH", { blocked: true }, u), m(devices.DELETE, "DELETE", {}, u), m(reset.POST, "POST", { password: PASSWORD }, u), call(log.GET),
      ])).map((r) => r.status);
    };
    jar.clear();
    expect(new Set(await every())).toEqual(new Set([404]));
    as(shop);
    expect(new Set(await every())).toEqual(new Set([404]));
    jar.clear();
    await call(demo.POST, { body: {} });
    expect((await currentAuth())!.demo).toBe(true);
    expect(new Set(await every())).toEqual(new Set([404]));
    expect((await row(boss.auth.userId)).blockedAt).toBeNull();
  });
  it("право нельзя выдать себе через профиль, а его владельцу оно видно", async () => {
    as(shop);
    await call(me.PATCH, { method: "PATCH", body: { name: "Хитрый", superadmin: true } });
    expect((await row(shop.auth.userId)).superadmin).toBe(false);
    as(boss);
    expect((await call(me.GET)).data.superadmin).toBe(true);
  });
  it("показывает счёт, а не содержимое компаний", async () => {
    as(shop);
    await call(docs.POST, { body: { title: "Секретный рецепт", body: "мука и вода" } });
    as(boss);
    const all = [await call(overview.GET), await call(orgs.GET), await call(org.GET, at(shop.auth.orgId)), await call(users.GET)];
    expect(all.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const text = JSON.stringify(all.map((r) => r.data));
    for (const secret of ["Секретный", "мука", "passwordHash", "password_hash", "totp", "keyEnc", "tokenHash"]) expect(text).not.toContain(secret);
    expect(all[0].data.days).toHaveLength(30);
    expect(all[0].data.orgs).toBe(2); // пробная компания не в счёт
    expect(all[2].data).toMatchObject({ name: "Лавка", docs: 1, people: 1, email: shop.email });
  });
  it("поиск понимает имя и почту, а знаки шаблона — обычные буквы", async () => {
    as(boss);
    const find = async (h: Parameters<typeof call>[0], q: string) => ((await call(h, { path: `/api/x?q=${encodeURIComponent(q)}` })).data as { name: string }[]).map((x) => x.name);
    expect(await find(orgs.GET, "лавк")).toEqual(["Лавка"]);
    expect(await find(orgs.GET, shop.email)).toEqual(["Лавка"]);
    expect(await find(orgs.GET, "%")).toEqual([]);
    expect(await find(users.GET, boss.email)).toHaveLength(1);
    expect((await call(orgs.GET, { path: "/api/x?kind=чужой" })).status).toBe(400);
  });
});

describe("компании", () => {
  it("закрытая компания не работает, открытая работает как прежде", async () => {
    as(boss);
    expect((await patch(org.PATCH, shop.auth.orgId, { blocked: true })).status).toBe(200);
    as(shop);
    expect((await call(docs.GET)).status).toBe(423);
    expect((await call(docs.POST, { body: { title: "x" } })).status).toBe(423);
    expect((await call(me.GET)).data.blocked).toBe(true); // узнать причину человек может
    const { officeOpen } = await import("@/server/billing");
    const open = async () => (await (await systemDb()).select({ id: schema.organizations.id }).from(schema.organizations).where(and(eq(schema.organizations.id, shop.auth.orgId), officeOpen(sql`${shop.auth.orgId}::uuid`)))).length;
    expect(await open()).toBe(0); // и ИИ стоит
    as(boss);
    await patch(org.PATCH, shop.auth.orgId, { blocked: false });
    expect(await open()).toBe(1);
    as(shop);
    expect((await call(docs.GET)).status).toBe(200);
    const seen = await tenant(shop.auth.orgId, (tx) => tx.select({ type: schema.events.type }).from(schema.events).where(eq(schema.events.actorName, "Shtat")));
    expect(seen.map((x) => x.type).sort()).toEqual(["service.blocked", "service.unblocked"]);
  });
  it("свою компанию изнутри не закрыть и не удалить", async () => {
    as(boss);
    expect((await patch(org.PATCH, boss.auth.orgId, { blocked: true })).status).toBe(409);
    expect((await call(org.DELETE, { method: "DELETE", body: { name: "Сервис", password: PASSWORD }, ...at(boss.auth.orgId) })).status).toBe(409);
  });
  it("этажей не меньше, чем нужно нанятым, и не больше предела", async () => {
    as(shop);
    for (let i = 0; i < 9; i++) expect((await call(staff.POST, { body: { template: "sales", name: `ИИ ${i}` } })).status).toBe(200);
    as(boss);
    expect((await patch(org.PATCH, shop.auth.orgId, { floors: 2 })).status).toBe(200);
    as(shop);
    await call(staff.POST, { body: { template: "sales", name: "Десятый" } });
    as(boss);
    expect((await call(org.GET, at(shop.auth.orgId))).data).toMatchObject({ floors: 2, least: 2, ai: 10 });
    expect((await patch(org.PATCH, shop.auth.orgId, { floors: 1 })).status).toBe(409);
    expect((await patch(org.PATCH, shop.auth.orgId, { floors: 0 })).status).toBe(400);
    expect((await patch(org.PATCH, shop.auth.orgId, { floors: 9999 })).status).toBe(400);
    expect((await patch(org.PATCH, shop.auth.orgId, { name: "Моя" })).status).toBe(400);
  });
  it("удаляет только с точным названием и своим паролем", async () => {
    const victim = await company("На удаление");
    as(boss);
    const kill = (name: string, password: string) => call(org.DELETE, { method: "DELETE", body: { name, password }, ...at(victim.auth.orgId) });
    expect((await kill("Не та", PASSWORD)).status).toBe(400);
    expect((await kill("На удаление", "не тот пароль")).status).toBe(400);
    expect((await call(org.GET, at(victim.auth.orgId))).status).toBe(200);
    expect((await kill("На удаление", PASSWORD)).status).toBe(200);
    expect((await call(org.GET, at(victim.auth.orgId))).status).toBe(404);
    expect((await call(log.GET)).data[0]).toMatchObject({ action: "org.deleted", subject: "На удаление" });
  });
});

describe("аккаунты", () => {
  it("закрытый аккаунт сразу выходит и не входит, открытый входит снова", async () => {
    const u = await company("Аккаунт");
    as(boss);
    expect((await patch(user.PATCH, u.auth.userId, { blocked: true })).status).toBe(200);
    as(u);
    expect(await currentAuth()).toBeNull();
    jar.clear();
    const enter = (password = PASSWORD) => call(login.POST, { body: { email: u.email, password } });
    const shut = await enter();
    expect(shut.status).toBe(403);
    // с неверным паролем о закрытии не узнать
    expect((await enter("совсем не тот пароль")).data).not.toEqual(shut.data);
    as(boss);
    await patch(user.PATCH, u.auth.userId, { blocked: false });
    jar.clear();
    expect((await enter()).status).toBe(200);
  });
  it("права даются и снимаются только с паролем, себя изменить нельзя", async () => {
    const u = await company("Помощник");
    as(boss);
    expect((await patch(user.PATCH, u.auth.userId, { superadmin: true })).status).toBe(400);
    expect((await patch(user.PATCH, u.auth.userId, { superadmin: true, password: "не тот пароль" })).status).toBe(400);
    expect((await row(u.auth.userId)).superadmin).toBe(false);
    expect((await patch(user.PATCH, u.auth.userId, { superadmin: true, password: PASSWORD })).status).toBe(200);
    as(u);
    expect((await call(overview.GET)).status).toBe(200);
    expect((await patch(user.PATCH, u.auth.userId, { blocked: true })).status).toBe(409);
    // другого управляющего без пароля не закрыть
    expect((await patch(user.PATCH, boss.auth.userId, { blocked: true })).status).toBe(400);
    as(boss);
    expect((await patch(user.PATCH, u.auth.userId, { blocked: true, password: PASSWORD })).status).toBe(200);
    expect(await row(u.auth.userId)).toMatchObject({ superadmin: false });
  });
  it("гостя демо управляющим не сделать", async () => {
    jar.clear();
    await call(demo.POST, { body: {} });
    const guest = (await currentAuth())!;
    as(boss);
    expect((await patch(user.PATCH, guest.userId, { superadmin: true, password: PASSWORD })).status).toBe(404);
  });
  it("ссылка для пароля: только с паролем управляющего, один раз, прежние сеансы кончаются", async () => {
    const u = await company("Забывчивый");
    as(boss);
    expect((await call(reset.POST, { body: { password: "не тот пароль" }, ...at(u.auth.userId) })).status).toBe(400);
    const r = await call(reset.POST, { body: { password: PASSWORD }, ...at(u.auth.userId) });
    const token = (r.data.path as string).split("#")[1];
    jar.clear();
    const set = () => call(resetSelf.POST, { body: { token, password: "novyi-parol-2027" } });
    expect((await set()).status).toBe(200);
    expect((await set()).status).toBe(404);
    as(u);
    expect(await currentAuth()).toBeNull();
    const [stored] = await (await systemDb()).select().from(schema.adminLog).orderBy(desc(schema.adminLog.createdAt)).limit(1);
    expect(JSON.stringify(stored)).not.toContain(token);
  });
  it("завершает чужие сеансы", async () => {
    const u = await company("Ноутбук");
    as(boss);
    expect((await call(devices.DELETE, { method: "DELETE", body: {}, ...at(u.auth.userId) })).status).toBe(200);
    as(u);
    expect(await currentAuth()).toBeNull();
  });
});

describe("журнал управляющих", () => {
  it("роль компаний его не видит", async () => {
    await expect(tenant(shop.auth.orgId, (tx) => tx.select().from(schema.adminLog))).rejects.toThrow();
  });
});
