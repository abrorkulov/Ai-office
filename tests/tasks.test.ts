import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { as, call, company, jar, PASSWORD } from "./helpers";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, schema, systemDb, tenant } from "@/server/db/client";
import { currentAuth } from "@/server/security/session";
import { anthropicProvider, demoProvider, type StepResult } from "@/server/agent/providers";
import { drainRuns, tick } from "@/server/agent/worker";
import { execute } from "@/server/agent/tools";
import { finishAll, makePlan, nextRun, finishPart, finishStep } from "@/server/modules/task-core";
import * as demo from "@/app/api/auth/demo/route";
import * as team from "@/app/api/staff/route";
import * as staff from "@/app/api/staff/[id]/route";
import * as rulesRoute from "@/app/api/staff/[id]/rules/route";
import * as ruleOne from "@/app/api/staff/[id]/rules/[rule]/route";
import * as conn from "@/app/api/connections/route";
import * as tasks from "@/app/api/tasks/route";
import * as task from "@/app/api/tasks/[id]/route";
import * as act from "@/app/api/tasks/[id]/action/route";
import * as approvals from "@/app/api/approvals/route";
import * as signal from "@/app/api/approvals/[id]/route";
import * as docs from "@/app/api/docs/route";
import * as docOne from "@/app/api/docs/[id]/route";
import * as schedules from "@/app/api/schedule/route";
import * as departure from "@/app/api/schedule/[id]/route";
import * as map from "@/app/api/overview/route";
import * as invites from "@/app/api/org/invites/route";
import * as accept from "@/app/api/invites/accept/route";

afterAll(closeDb);
beforeEach(async () => {
  vi.restoreAllMocks();
  await (await systemDb()).update(schema.runs).set({ status: "cancelled" }).where(sql`status in ('queued', 'running')`);
});

const step = (tools: [string, Record<string, unknown>][] = [], text = ""): StepResult => {
  const calls = tools.map(([name, input]) => ({ id: `c_${crypto.randomUUID()}`, name, input }));
  return { append: { role: "assistant", content: calls.map((c) => ({ type: "tool_use", ...c })) }, text, calls, stop: calls.length ? "tool" : "end", tokensIn: 1, tokensOut: 1 };
};
const script = (...s: StepResult[]) => {
  const spy = vi.spyOn(anthropicProvider, "step");
  s.forEach((x) => spy.mockResolvedValueOnce(x));
  return spy;
};
async function setup(template = "copy") {
  const c = await company();
  await call(conn.POST, { body: { provider: "anthropic", label: "Claude", key: "sk-test-1234567890", model: "claude-opus-5-6" } });
  const s = (await call(team.POST, { body: { template, name: "Марк" } })).data as { id: string; color: number };
  return { c, s: s.id, color: s.color, org: c.auth.orgId };
}
const send = async (assigneeId: string, o: Record<string, unknown> = {}) => (await call(tasks.POST, { body: { title: "Письмо", assigneeId, ...o } })).data as { id: string; number: number };
const get = async (id: string) => (await call(task.GET, { params: { id } })).data;
const act1 = (id: string, body: Record<string, unknown>) => call(act.POST, { body, params: { id } });
const red = async () => ((await call(approvals.GET)).data as { id: string; status: string; tool: string; input: Record<string, unknown> }[]).filter((x) => x.status === "pending");
const states = (t: { plan: { state: string }[] }) => t.plan.map((s) => s.state);

describe("план", () => {
  it("шаги идут по порядку, новый план хранит законченное", () => {
    let s = makePlan(["А", "Б", "В"]);
    expect(s.map((x) => x.state)).toEqual(["now", "todo", "todo"]);
    s = finishStep(s, "сделано А");
    expect(s.map((x) => x.state)).toEqual(["done", "now", "todo"]);
    s = makePlan(["Г", "Д"], s);
    expect(s.map((x) => [x.title, x.state])).toEqual([["А", "done"], ["Г", "now"], ["Д", "todo"]]);
    expect(finishAll(s).every((x) => x.state === "done")).toBe(true);
    const all = finishAll(s);
    expect(finishStep(all, "ещё")).toEqual(all); // закончить больше нечего
    const p = finishPart([{ title: "1", state: "now", note: "", at: null, partId: "a" }, { title: "2", state: "todo", note: "", at: null, partId: "b" }], "b", "готово");
    expect(p.map((x) => x.state)).toEqual(["now", "done"]);
  });

  it("ИИ составляет план, сохраняет результат, человек принимает", async () => {
    const { s } = await setup();
    script(
      step([["make_plan", { plan: ["Факты", "Черновик"] }]]), step([["finish_step", { note: "Нашёл цены" }]]),
      step([["save_result", { title: "Письмо", kind: "letter", body: "Старый текст" }]]), step([["save_result", { title: "Письмо", kind: "letter", body: "Добрый день" }], ["finish_step", { note: "Готово" }]]),
      step([], "Письмо готово"),
    );
    const t = await send(s);
    expect(t.number).toBe(101);
    await drainRuns(1);
    const d = await get(t.id);
    expect([d.status, d.result]).toEqual(["review", "Письмо готово"]);
    expect(d.plan.map((x: { note: string }) => x.note)).toEqual(["Нашёл цены", "Готово"]);
    expect(states(d)).toEqual(["done", "done"]);
    expect(d.files).toHaveLength(1);
    expect(d.files[0]).toMatchObject({ kind: "letter", body: "Добрый день" });
    expect((await act1(t.id, { action: "accept" })).status).toBe(200);
    expect((await send(s)).number).toBe(102);
  });

  it("непринятый результат не попадает к другим ИИ, принятый попадает", async () => {
    const { s, org } = await setup();
    script(step([["save_result", { title: "Сводка", kind: "doc", body: "ромашка цветёт" }]]), step([], "ок"));
    const t = await send(s);
    await drainRuns(1);
    const ctx = { orgId: org, staffId: s, staffName: "М", demo: false, trustedText: "", seenUrls: new Set<string>() };
    const find = () => execute("search_docs", { query: "ромашка", id: "" }, ctx);
    expect(await find()).toBe("[]");
    await act1(t.id, { action: "accept" });
    expect(await find()).toContain("Сводка");
    expect(await find()).toContain('"written_by":"AI"');
  });

  it("показать план до начала: ждёт человека даже у самостоятельного ИИ, правка шагов действует", async () => {
    const { s } = await setup();
    await call(staff.PATCH, { method: "PATCH", body: { autonomy: "auto" }, params: { id: s } });
    script(step([["make_plan", { plan: ["Раз", "Два"] }]]), step([], "готово"));
    const t = await send(s, { reviewPlan: true });
    await drainRuns(1);
    const [r] = await red();
    expect(r.tool).toBe("make_plan");
    expect((await get(t.id)).plan).toEqual([]);
    expect((await call(signal.POST, { body: { approve: true, input: { plan: [] } }, params: { id: r.id } })).status).toBe(400);
    expect((await call(signal.POST, { body: { approve: true, input: { plan: ["Только это"], chuzhoe: 1 } }, params: { id: r.id } })).status).toBe(200);
    await drainRuns(1);
    expect((await get(t.id)).plan.map((x: { title: string }) => x.title)).toEqual(["Только это"]);
  });

  it("правленое действие выполняется в правленом виде", async () => {
    const { s, org } = await setup("sales");
    script(step([["save_contact", { name: "Ошибка", company: "", email: "", phone: "", notes: "" }]]), step([], "ок"));
    await send(s);
    await drainRuns(1);
    const [r] = await red();
    await call(signal.POST, { body: { approve: true, input: { name: "Верно" } }, params: { id: r.id } });
    await drainRuns(1);
    expect((await tenant(org, (tx) => tx.select().from(schema.contacts))).map((c) => c.name)).toEqual(["Верно"]);
  });

  it("неудача: задача остановилась с причиной, повтор возможен", async () => {
    const { s } = await setup();
    script({ ...step(), stop: "refusal" });
    const t = await send(s);
    await drainRuns(1);
    const d = await get(t.id);
    expect(d.status).toBe("todo");
    expect(d.trouble).toContain("отказалась");
    script(step([], "ок"));
    await act1(t.id, { action: "start" });
    await drainRuns(1);
    expect(await get(t.id)).toMatchObject({ status: "review", trouble: "" });
  });
});

describe("возврат и правила", () => {
  it("замечание становится правилом и доходит до модели в следующей задаче; старый результат удаляется", async () => {
    const { s } = await setup();
    const spy = script(step([["save_result", { title: "Т", kind: "doc", body: "ура!!!" }]]), step([], "раз"), step([], "два"), step([], "три"));
    const t = await send(s);
    await drainRuns(1);
    expect((await act1(t.id, { action: "return", comment: "Без восклицательных знаков", remember: true })).status).toBe(200);
    expect((await get(t.id)).files).toHaveLength(0);
    await drainRuns(1);
    expect(JSON.stringify(spy.mock.calls[2][0].transcript)).toContain("Без восклицательных знаков");
    await send(s, { title: "Новое" });
    await drainRuns(1);
    expect(spy.mock.calls[3][0].system).toContain("Без восклицательных знаков");
    const list = (await call(staff.GET, { params: { id: s } })).data.rules;
    expect(list).toHaveLength(1);
    expect((await call(ruleOne.DELETE, { method: "DELETE", body: {}, params: { id: s, rule: list[0].id } })).status).toBe(200);
  });

  it("сотрудник не меняет правила и не решает сигналы", async () => {
    const { s } = await setup();
    script(step([], "раз"));
    const t = await send(s);
    await drainRuns(1);
    const inv = (await call(invites.POST, { body: { email: "m1@example.com", role: "member" } })).data.path.split("#")[1];
    jar.clear();
    await call(accept.POST, { body: { token: inv, name: "Сотрудник", password: PASSWORD } });
    expect((await currentAuth())!.role).toBe("member");
    expect((await call(rulesRoute.POST, { body: { text: "Х" }, params: { id: s } })).status).toBe(403);
    expect((await act1(t.id, { action: "return", comment: "Х", remember: true })).status).toBe(403);
    expect((await call(schedules.POST, { body: {} })).status).toBe(403);
    expect((await call(signal.POST, { body: { approve: true }, params: { id: crypto.randomUUID() } })).status).toBe(403);
  });
});

describe("задача человека", () => {
  it("шаги отмечает сам, после последнего задача ждёт проверки", async () => {
    const { c } = await setup();
    const me = c.auth.staffId!;
    const t = await send(me, { plan: ["Черновик", "Подпись"] });
    expect((await act1(t.id, { action: "step" })).status).toBe(409);
    await act1(t.id, { action: "start" });
    await act1(t.id, { action: "step", comment: "черновик есть" });
    expect(states(await get(t.id))).toEqual(["done", "now"]);
    await act1(t.id, { action: "step" });
    expect((await get(t.id)).status).toBe("review");
  });
  it("ИИ за человека не отмечает, человек за ИИ тоже", async () => {
    const { s } = await setup();
    vi.spyOn(anthropicProvider, "step").mockImplementation(async () => step([], "ок"));
    const t = await send(s);
    expect((await act1(t.id, { action: "step" })).status).toBe(409);
    expect((await act1(t.id, { action: "cancel" })).status).toBe(200);
    await drainRuns(1);
    expect((await get(t.id)).status).toBe("cancelled");
  });
});

describe("расписание", () => {
  it("считает ближайшее отправление в поясе компании, в том числе при переводе часов", () => {
    // среда, 10:00 UTC — 15:00 в Ташкенте
    const now = new Date("2026-12-23T10:00:00Z");
    expect(nextRun([3], 16 * 60, "Asia/Tashkent", now).toISOString()).toBe("2026-12-23T11:00:00.000Z");
    expect(nextRun([3], 15 * 60, "Asia/Tashkent", now).toISOString()).toBe("2026-12-30T10:00:00.000Z");
    expect(nextRun([4, 5], 9 * 60, "Asia/Tashkent", now).toISOString()).toBe("2026-12-24T04:00:00.000Z");
    // Берлин: до и после перехода на летнее время 28 марта 2027
    expect(nextRun([6], 540, "Europe/Berlin", new Date("2027-03-26T12:00:00Z")).toISOString()).toBe("2027-03-27T08:00:00.000Z");
    expect(nextRun([7], 540, "Europe/Berlin", new Date("2027-03-26T12:00:00Z")).toISOString()).toBe("2027-03-28T07:00:00.000Z");
  });

  it("ставит задачу один раз и видна причина, если не вышло", async () => {
    const { s, org } = await setup();
    vi.spyOn(anthropicProvider, "step").mockImplementation(async () => step([], "Сводка"));
    const body = { staffId: s, title: "Сводка", days: [1, 2, 3, 4, 5, 6, 7], minute: 600, tz: "Asia/Tashkent" };
    expect((await call(schedules.POST, { body: { ...body, tz: "Mars/Base" } })).status).toBe(400);
    expect((await call(schedules.POST, { body: { ...body, days: [] } })).status).toBe(400);
    const d = (await call(schedules.POST, { body })).data;
    const due = () => tenant(org, (tx) => tx.update(schema.schedules).set({ nextAt: new Date(0) }).where(eq(schema.schedules.id, d.id)));
    await due();
    await tick();
    await tick();
    const mine = await tenant(org, (tx) => tx.select().from(schema.tasks).where(eq(schema.tasks.scheduleId, d.id)));
    expect(mine).toHaveLength(1);
    expect(mine[0].status).toBe("review");
    await call(staff.PATCH, { method: "PATCH", body: { enabled: false }, params: { id: s } });
    await due();
    await tick();
    const [row] = (await call(schedules.GET)).data;
    expect(row.lastError).toContain("паузе");
    expect(await tenant(org, (tx) => tx.select().from(schema.tasks).where(eq(schema.tasks.scheduleId, d.id)))).toHaveLength(1);
    expect((await call(departure.PATCH, { method: "PATCH", body: { enabled: false }, params: { id: d.id } })).status).toBe(200);
    // правка времени пересчитывает следующий запуск, чужие поля не принимаются
    const edit = (body: object) => call(departure.PATCH, { method: "PATCH", body, params: { id: d.id } });
    expect((await edit({ title: "Сводка дня", minute: 660, enabled: true })).status).toBe(200);
    const [now] = (await call(schedules.GET)).data;
    expect(now).toMatchObject({ title: "Сводка дня", minute: 660, enabled: true, lastError: "", brief: "" });
    expect(new Date(now.nextAt).toISOString()).toBe(nextRun(body.days, 660, body.tz).toISOString());
    expect((await edit({ orgId: org })).status).toBe(400);
    expect((await edit({ days: [] })).status).toBe(400);
    const other = await company();
    as(other);
    expect((await edit({ title: "Чужая" })).status).toBe(404);
    expect((await call(departure.DELETE, { method: "DELETE", body: {}, params: { id: d.id } })).status).toBe(404);
  });
});

describe("сотрудники", () => {
  it("цвета раздаются по кругу и не повторяются, пока есть свободные; цвет можно сменить на любой", async () => {
    const { s, color, c } = await setup();
    expect(color).toBe(1);
    const two = await Promise.all(["А", "Б"].map((name) => call(team.POST, { body: { template: "sales", name } })));
    expect(two.every((r) => r.data.color > 1)).toBe(true);
    expect((await call(staff.PATCH, { method: "PATCH", body: { color: 7 }, params: { id: s } })).status).toBe(200);
    expect(((await call(team.GET)).data as { id: string; color: number }[]).find((x) => x.id === s)!.color).toBe(7);
    // у человека нет настроек ИИ, в том числе цвета
    expect((await call(staff.PATCH, { method: "PATCH", body: { color: 9 }, params: { id: c.auth.staffId! } })).status).toBe(400);
  });
  it("служебные инструменты задачи нельзя выдать как умение", async () => {
    const { s } = await setup();
    expect((await call(staff.PATCH, { method: "PATCH", body: { tools: ["make_plan"] }, params: { id: s } })).status).toBe(400);
  });
});

describe("изоляция", () => {
  it("чужие задачи, результаты, правила и главная недоступны", async () => {
    const a = await setup();
    const t = await send(a.s, { start: false });
    const d = (await call(docs.POST, { body: { title: "Тайна", body: "x" } })).data.id;
    const b = await setup();
    expect((await call(task.GET, { params: { id: t.id } })).status).toBe(404);
    expect((await act1(t.id, { action: "start" })).status).toBe(404);
    expect((await call(docOne.GET, { params: { id: d } })).status).toBe(404);
    expect((await call(tasks.POST, { body: { title: "x", assigneeId: a.s } })).status).toBe(400);
    expect((await call(tasks.POST, { body: { title: "x", assigneeId: b.s, sourceId: d } })).status).toBe(400);
    expect((await call(rulesRoute.POST, { body: { text: "x" }, params: { id: a.s } })).status).toBe(404);
    expect((await call(map.GET)).data.staff.some((x: { id: string }) => x.id === a.s)).toBe(false);
  });
});

describe("пробная компания", () => {
  it("задачи доходят до конца, одобрение отпускает работу, руководитель раздаёт и собирает", async () => {
    jar.clear();
    expect((await call(demo.POST, { body: {} })).status).toBe(200);
    const org = (await currentAuth())!.orgId;
    const spy = vi.spyOn(demoProvider, "step");
    const m0 = (await call(map.GET)).data;
    expect(m0.approvals).toHaveLength(2);
    expect(m0.tasks.filter((t: { status: string }) => t.status === "running").length).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 6; i++) await drainRuns(3);
    // новые красные сигналы появились сами; отпускаем все
    for (let i = 0; i < 6; i++) {
      for (const r of await red()) await call(signal.POST, { body: { approve: true }, params: { id: r.id } });
      await drainRuns(3);
    }
    const ai = await tenant(org, (tx) => tx.select({ t: schema.tasks }).from(schema.tasks).innerJoin(schema.staff, eq(schema.staff.id, schema.tasks.assigneeId)).where(and(eq(schema.staff.kind, "ai"), eq(schema.tasks.status, "running"))));
    expect(ai).toHaveLength(0);
    expect(spy).toHaveBeenCalled();
    const lead = ((await call(team.GET)).data as { id: string; lead: boolean }[]).find((x) => x.lead)!;
    const t = await send(lead.id, { title: "Запуск тарифа" });
    for (let i = 0; i < 10; i++) {
      for (const r of await red()) await call(signal.POST, { body: { approve: true }, params: { id: r.id } });
      await drainRuns(4);
    }
    const d = await get(t.id);
    expect(d.status).toBe("review");
    expect(d.plan).toHaveLength(3);
    expect(states(d)).toEqual(["done", "done", "done"]);
    expect(d.parts).toHaveLength(3);
    expect(d.files).toHaveLength(1);
  });
});
