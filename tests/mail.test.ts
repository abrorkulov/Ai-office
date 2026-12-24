import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { as, call, company, jar, PASSWORD } from "./helpers";
import { closeDb, schema, systemDb, tenant } from "@/server/db/client";
import { mailWaiting } from "@/server/modules/nudge-mail";
import * as confirm from "@/app/api/auth/confirm/route";
import * as meRoute from "@/app/api/me/route";
import * as emailRoute from "@/app/api/me/email/route";
import * as staffRoute from "@/app/api/staff/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as invites from "@/app/api/org/invites/route";
import * as forgot from "@/app/api/auth/forgot/route";
import * as reset from "@/app/api/auth/reset/route";
import * as login from "@/app/api/auth/login/route";
import { letter } from "@/server/mail";

process.env.APP_URL = "https://localhost:4321";
process.env.RESEND_API_KEY = "re_test_1234567890";
process.env.MAIL_FROM = "Shtat <noreply@example.com>";
afterAll(closeDb);
afterEach(() => vi.unstubAllGlobals());

function fakeResend() {
  const sent: { to: string[]; subject: string; text: string; html: string; auth: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.resend.com/emails");
    sent.push({ ...JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).authorization });
    return new Response(JSON.stringify({ id: "x" }), { status: 200 });
  }));
  return sent;
}

const verified = async (c: { auth: { userId: string } }) => void (await (await systemDb()).update(schema.users).set({ emailVerifiedAt: new Date() }).where(sql`id = ${c.auth.userId}`));
const tokenIn = (text: string) => text.match(/\/confirm#([\w-]+)/)![1];

describe("подтверждение почты", () => {
  it("до подтверждения офис закрыт, ссылка из письма открывает его один раз", async () => {
    const sent = fakeResend();
    const o = await company("Новая");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([o.email]);
    expect((await call(staffRoute.GET)).status).toBe(403);
    expect((await call(invites.POST, { body: { email: "x@example.com", role: "member" } })).status).toBe(403);
    expect((await call(meRoute.GET)).data).toMatchObject({ verified: false, mail: true });
    // новое письмо отключает прежнюю ссылку
    expect((await call(emailRoute.POST, { body: {} })).status).toBe(200);
    expect((await call(confirm.POST, { body: { token: tokenIn(sent[0].text) } })).status).toBe(404);
    jar.clear(); // письмо открывают и на другом устройстве, без входа
    expect((await call(confirm.POST, { body: { token: tokenIn(sent[1].text) } })).status).toBe(200);
    expect((await call(confirm.POST, { body: { token: tokenIn(sent[1].text) } })).status).toBe(404);
    as(o);
    expect((await call(staffRoute.GET)).status).toBe(200);
  });

  it("новый адрес действует только после перехода по ссылке, прежний узнаёт о смене", async () => {
    const sent = fakeResend();
    const o = await company("Переезд");
    await verified(o);
    sent.length = 0;
    expect((await call(emailRoute.PUT, { method: "PUT", body: { email: "moved@example.com", password: PASSWORD } })).data).toEqual({ sent: true });
    expect(sent[0].to).toEqual(["moved@example.com"]);
    expect((await call(meRoute.GET)).data.email).toBe(o.email);
    expect((await call(confirm.POST, { body: { token: tokenIn(sent[0].text) } })).data).toEqual({ kind: "change", email: "moved@example.com" });
    expect((await call(meRoute.GET)).data).toMatchObject({ email: "moved@example.com", verified: true });
    expect(sent[1].to).toEqual([o.email]);
  });
});

describe("письма «вас ждут»", () => {
  it("приходят, только когда человека нет, и не чаще раза в полчаса", async () => {
    const sent = fakeResend();
    const o = await company("Ждут"), db = await systemDb();
    await verified(o);
    const s = (await call(staffRoute.POST, { body: { template: "sales", name: "Vera" } })).data.id as string;
    await call(tasksRoute.POST, { body: { title: "Quarter report", brief: "", assigneeId: s, reviewPlan: false, priority: "normal", dueAt: null, sourceId: null, plan: [] } });
    const past = (min: number) => sql`now() - make_interval(mins => ${min})`;
    const away = (seen: number, mailed: number) => tenant(o.auth.orgId, (tx) => tx.update(schema.staff).set({ lastSeenAt: past(seen) }).where(sql`user_id = ${o.auth.userId}`)).then(() => db.update(schema.memberships).set({ notifiedAt: past(mailed) }).where(sql`user_id = ${o.auth.userId}`));
    await tenant(o.auth.orgId, (tx) => tx.update(schema.tasks).set({ status: "review", updatedAt: new Date() }));
    sent.length = 0;
    await away(1, 60); // человек за компьютером
    expect(await mailWaiting()).toBe(0);
    await away(10, 5); // письмо было только что
    expect(await mailWaiting()).toBe(0);
    await away(10, 60);
    expect((await Promise.all([mailWaiting(), mailWaiting()])).sort()).toEqual([0, 1]); // два сервера — одно письмо
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("Vera has finished: Quarter report");
    await away(10, 31); // нового с тех пор ничего
    await tenant(o.auth.orgId, (tx) => tx.update(schema.tasks).set({ updatedAt: past(40) }));
    expect(await mailWaiting()).toBe(0);
    await tenant(o.auth.orgId, (tx) => tx.update(schema.tasks).set({ updatedAt: new Date() }));
    await call(meRoute.PATCH, { method: "PATCH", body: { notifyEmail: false } });
    expect(await mailWaiting()).toBe(0);
  });
});

describe("почта", () => {
  it("приглашение уходит письмом со ссылкой", async () => {
    await verified(await company("Почта"));
    const sent = fakeResend();
    const r = await call(invites.POST, { body: { email: "new@example.com", role: "member" } });
    expect(r.data.emailed).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(["new@example.com"]);
    expect(sent[0].auth).toBe("Bearer re_test_1234567890");
    expect(sent[0].text).toContain(`https://localhost:4321${r.data.path}`);
  });

  it("«забыли пароль»: одинаковый ответ, письмо только существующему, ссылка меняет пароль", async () => {
    const owner = await company("Забыли");
    const sent = fakeResend();
    jar.clear();
    expect((await call(forgot.POST, { body: { email: "nobody@example.com" } })).status).toBe(200);
    expect(sent).toHaveLength(0);
    expect((await call(forgot.POST, { body: { email: owner.email.toUpperCase() } })).status).toBe(200);
    expect(sent).toHaveLength(1);
    const token = sent[0].text.match(/\/reset#([\w-]+)/)![1];
    expect((await call(reset.POST, { body: { token, password: "novyi-parol-2026" } })).status).toBe(200);
    // второй раз ссылка не работает, старый пароль больше не подходит
    expect((await call(reset.POST, { body: { token, password: "eshe-odin-parol-1" } })).status).toBe(404);
    expect((await call(login.POST, { body: { email: owner.email, password: PASSWORD } })).status).toBe(401);
    expect((await call(login.POST, { body: { email: owner.email, password: "novyi-parol-2026" } })).status).toBe(200);
  });

  it("в письме экранируется HTML", () => {
    const l = letter(['<script>alert(1)</script> «Ромашка"'], { label: "Открыть", url: 'https://x.test/a"b' });
    expect(l.html).not.toContain("<script>");
    expect(l.html).toContain("&lt;script&gt;");
    expect(l.html).toContain('href="https://x.test/a&quot;b"');
  });
});
