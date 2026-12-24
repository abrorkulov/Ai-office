import { afterAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { as, call, company, jar, PASSWORD } from "./helpers";
import { closeDb, schema, systemDb } from "@/server/db/client";
import { drainRuns } from "@/server/agent/worker";
import { chances, forecast, reached, river } from "@/features/clients/flow";
import { diffLines } from "@/shared/diff";
import * as accept from "@/app/api/invites/accept/route";
import * as approvalOne from "@/app/api/approvals/[id]/route";
import * as contactOne from "@/app/api/contacts/[id]/route";
import * as contactsRoute from "@/app/api/contacts/route";
import * as dayRoute from "@/app/api/day/route";
import * as dealOne from "@/app/api/deals/[id]/route";
import * as dealsRoute from "@/app/api/deals/route";
import * as demoRoute from "@/app/api/auth/demo/route";
import * as docOne from "@/app/api/docs/[id]/route";
import * as docsRoute from "@/app/api/docs/route";
import * as draftRoute from "@/app/api/threads/[id]/draft/route";
import * as invites from "@/app/api/org/invites/route";
import * as linkRoute from "@/app/api/threads/[id]/contact/route";
import * as loadRoute from "@/app/api/staff/load/route";
import * as peopleRoute from "@/app/api/org/people/route";
import * as personRoute from "@/app/api/org/people/[id]/route";
import * as auditRoute from "@/app/api/org/audit/route";
import * as staffRoute from "@/app/api/staff/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as threadOne from "@/app/api/threads/[id]/route";
import * as threadsRoute from "@/app/api/threads/route";
import * as touchOne from "@/app/api/contacts/[id]/touches/[touch]/route";
import * as touchesRoute from "@/app/api/contacts/[id]/touches/route";
import * as versionsRoute from "@/app/api/docs/[id]/versions/route";
import * as wiringRoute from "@/app/api/staff/wiring/route";

process.env.APP_URL = "https://localhost:4321";
afterAll(closeDb);

async function member(owner: { cookie: string }, email: string, name = "Сотрудник") {
  as(owner);
  const { data } = await call(invites.POST, { body: { email, role: "member" } });
  jar.clear();
  await call(accept.POST, { body: { token: data.path.split("#")[1], name, password: PASSWORD } });
  return { cookie: jar.get("session")! };
}
const contact = async (name = "Анна") => (await call(contactsRoute.POST, { body: { name, company: "Ромашка" } })).data.id as string;

describe("версии документа", () => {
  it("правка сохраняет прежний текст, возврат тоже можно отменить, чужим нельзя", async () => {
    const owner = await company("Версии"), stranger = await company("Чужие");
    as(owner);
    const id = (await call(docsRoute.POST, { body: { title: "Цены", folder: "", body: "сто" } })).data.id, params = { id };
    await call(docOne.PATCH, { method: "PATCH", params, body: { body: "двести" } });
    await call(docOne.PATCH, { method: "PATCH", params, body: { pinned: true } }); // без текста версии не прибавляется
    let old = (await call(versionsRoute.GET, { params })).data;
    expect(old.map((v: { body: string }) => v.body)).toEqual(["сто"]);

    const mate = await member(owner, "versions@example.com");
    as(mate);
    expect((await call(versionsRoute.GET, { params })).status).toBe(200);
    expect((await call(versionsRoute.POST, { params, body: { versionId: old[0].id } })).status).toBe(403);
    as(stranger);
    expect((await call(versionsRoute.GET, { params })).status).toBe(404);
    expect((await call(versionsRoute.POST, { params, body: { versionId: old[0].id } })).status).toBe(404);

    as(owner);
    const other = (await call(docsRoute.POST, { body: { title: "Другой", folder: "", body: "x" } })).data.id;
    expect((await call(versionsRoute.POST, { params: { id: other }, body: { versionId: old[0].id } })).status).toBe(404);
    expect((await call(versionsRoute.POST, { params, body: { versionId: old[0].id } })).status).toBe(200);
    expect((await call(docOne.GET, { params })).data.body).toBe("сто");
    old = (await call(versionsRoute.GET, { params })).data;
    expect(old.at(-1).body).toBe("двести");
  });

  it("сравнение строк складывается обратно в оба текста", () => {
    const pairs = [["а\nб\nв", "а\nг\nв\nд"], ["", "новая"], ["одно", "одно"], ["1\n2\n3\n4", "2\n4\n5"]];
    for (const [a, b] of pairs) {
      const d = diffLines(a, b);
      expect(d.filter((x) => x.kind !== "add").map((x) => x.text).join("\n")).toBe(a);
      expect(d.filter((x) => x.kind !== "del").map((x) => x.text).join("\n")).toBe(b);
    }
    expect(diffLines("а\nб\nв", "а\nг\nв").filter((x) => x.kind === "same")).toHaveLength(2);
  });
});

describe("история клиента", () => {
  it("разговоры, сделки и задачи идут одной лентой; чужие записи закрыты", async () => {
    const owner = await company("История"), stranger = await company("Соседи");
    as(owner);
    const id = await contact(), params = { id }, next = new Date(Date.now() + 864e5).toISOString();
    expect((await call(touchesRoute.POST, { params, body: { kind: "call", text: " " } })).status).toBe(400);
    expect((await call(touchesRoute.POST, { params, body: { kind: "deal", text: "x" } })).status).toBe(400);
    const touch = (await call(touchesRoute.POST, { params, body: { kind: "call", text: "Обсудили сроки", nextAt: next } })).data.id;
    // заметка без даты не стирает назначенный разговор
    await call(touchesRoute.POST, { params, body: { kind: "note", text: "Любит письма" } });
    const human = (await call(staffRoute.GET)).data.find((s: { kind: string }) => s.kind === "human").id;
    expect((await call(tasksRoute.POST, { body: { title: "Счёт для Анны", brief: "", assigneeId: human, contactId: id, plan: ["Выставить"] } })).status).toBe(200);
    const deal = (await call(dealsRoute.POST, { body: { contactId: id, title: "Поставка", amount: 100_00 } })).data.id;
    for (const stage of ["qualified", "qualified", "lost"]) await call(dealOne.PATCH, { method: "PATCH", params: { id: deal }, body: { stage } });

    const c = (await call(contactOne.GET, { params })).data;
    expect(c.nextAt).toBe(next);
    const kinds = c.line.map((x: { kind: string }) => x.kind);
    expect(kinds.filter((k: string) => k === "deal")).toHaveLength(3); // повтор этапа отметки не создал
    for (const k of ["call", "note", "task", "start"]) expect(kinds).toContain(k);
    const row = (await call(contactsRoute.GET)).data[0];
    expect(row).toMatchObject({ deals: 0, sums: [] });
    expect(row.weeks.at(-1)).toBe(2);
    expect(row.lastAt).toBeTruthy();

    const mate = await member(owner, "touch@example.com");
    as(mate);
    expect((await call(touchOne.DELETE, { method: "DELETE", params: { id, touch } })).status).toBe(403);
    const own = (await call(touchesRoute.POST, { params, body: { kind: "letter", text: "Отправил прайс" } })).data.id;
    expect((await call(touchOne.DELETE, { method: "DELETE", params: { id, touch: own } })).status).toBe(200);

    as(stranger);
    expect((await call(contactOne.GET, { params })).status).toBe(404);
    expect((await call(touchesRoute.POST, { params, body: { kind: "call", text: "x" } })).status).toBe(404);
    expect((await call(touchOne.DELETE, { method: "DELETE", params: { id, touch } })).status).toBe(404);
    const theirs = (await call(staffRoute.GET)).data.find((s: { kind: string }) => s.kind === "human").id;
    expect((await call(tasksRoute.POST, { body: { title: "Чужой клиент", brief: "", assigneeId: theirs, contactId: id, plan: ["x"] } })).status).toBeGreaterThanOrEqual(400);
  });
});

describe("река сделок", () => {
  const mk = (id: string, stage: string, way: string[], amount: number, expectedAt: string | null = null) => ({ id, stage, amount, currency: "RUB", expectedAt, createdAt: "2026-01-01T00:00:00.000Z", path: way.map((s) => ({ stage: s, at: "2026-01-02T00:00:00.000Z" })) }) as unknown as Parameters<typeof river>[0][number];
  it("проигранная помнит свой этап, вероятность берётся из своих сделок только с пяти закрытых", () => {
    const lost = mk("l", "lost", ["new", "proposal", "lost"], 10), won = mk("w", "won", ["new", "won"], 30);
    expect(reached(lost)).toBe(2);
    expect(reached(won)).toBe(4);
    expect(chances([lost, won])).toMatchObject({ own: false, closed: 2, by: [0.1, 0.25, 0.5, 0.75, 1] });
    const many = chances([won, won, lost, lost, lost]);
    expect(many.own).toBe(true);
    expect(many.by[0]).toBeCloseTo(0.4);
    expect(many.by[3]).toBe(1);
  });
  it("полосы не заходят друг на друга и не выходят за край, прогноз ничего не теряет", () => {
    const list = [mk("a", "new", ["new"], 5), mk("b", "won", ["won"], 900), mk("c", "lost", ["new", "lost"], 40), mk("d", "proposal", ["new", "proposal"], 300, "2026-03-05T12:00:00.000Z"), mk("e", "negotiation", ["negotiation"], 7, "2025-01-01T12:00:00.000Z"), mk("f", "new", ["new"], 11, "2027-01-01T12:00:00.000Z")];
    const s = river(list, 1000, 260);
    expect(s).toHaveLength(list.length);
    const start = s.map((x) => ({ y: Number(/^M0,([\d.]+)/.exec(x.path)![1]), w: x.width })).sort((a, b) => a.y - b.y);
    start.forEach((x, i) => { expect(x.y - x.w / 2).toBeGreaterThanOrEqual(0); if (i) expect(x.y - x.w / 2).toBeGreaterThanOrEqual(start[i - 1].y + start[i - 1].w / 2); });
    const f = forecast(list, [0.1, 0.25, 0.5, 0.75, 1], new Date(2026, 1, 10));
    expect(f.months.map((m) => m.sum)).toEqual([7, 300, 0, 0]); // просроченная дата попала в нынешний месяц
    expect(f.months[1].likely).toBe(150);
    expect([f.none, f.later]).toEqual([5, 11]);
  });
});

describe("день компании и нагрузка", () => {
  it("считает по поясу человека, участник не видит денег и служебных записей", async () => {
    const owner = await company("День");
    const today = new Date().toISOString().slice(0, 10), path = (q: string) => `/api/day?${q}`;
    expect((await call(dayRoute.GET, { path: path(`date=${today}&tz=Mars/Base`) })).status).toBe(400);
    expect((await call(dayRoute.GET, { path: path("date=2026-02-31&tz=UTC") })).status).toBe(400);
    const full = (await call(dayRoute.GET, { path: path(`date=${today}&tz=UTC`) })).data;
    expect(full.hours).toBe(24);
    expect(full.strip).toHaveLength(21);
    expect(full.now.cost).toBe(0);
    // день перехода на летнее время короче на час
    expect((await call(dayRoute.GET, { path: path("date=2026-03-29&tz=Europe/Berlin") })).data.hours).toBe(23);
    const mate = await member(owner, "day@example.com");
    as(mate);
    const part = (await call(dayRoute.GET, { path: path(`date=${today}&tz=UTC`) })).data;
    expect(part.now.cost).toBeNull();
    expect(part.events.some((e: { type: string }) => e.type.startsWith("invite."))).toBe(false);
    expect((await call(loadRoute.GET)).status).toBe(200);
    expect((await call(wiringRoute.GET)).status).toBe(403);
    as(owner);
    expect((await call(wiringRoute.GET)).status).toBe(200);
  });
});

describe("журнал", () => {
  it("по записи видно, о ком она", async () => {
    const owner = await company("Журнал");
    await member(owner, "log@example.com", "Дильноза");
    as(owner);
    const { people } = (await call(peopleRoute.GET)).data as { people: { userId: string; name: string }[] };
    const id = people.find((x) => x.name === "Дильноза")!.userId;
    expect((await call(personRoute.PATCH, { method: "PATCH", params: { id }, body: { role: "admin" } })).status).toBe(200);
    expect((await call(personRoute.DELETE, { method: "DELETE", params: { id } })).status).toBe(200);
    const log = (await call(auditRoute.GET)).data as { type: string; subject: string }[];
    expect(log.find((e) => e.type === "member.role")!.subject).toBe("Дильноза → Admin");
    expect(log.find((e) => e.type === "member.removed")!.subject).toBe("Дильноза");
  });
});

describe("черновик ответа клиенту", () => {
  it("ИИ готовит, человек правит и отправляет; второй черновик одновременно не начать", async () => {
    jar.clear();
    expect((await call(demoRoute.POST, { body: {} })).status).toBe(200);
    const demo = { cookie: jar.get("session")! };
    const list = (await call(threadsRoute.GET)).data as { id: string; name: string }[];
    const id = list.find((t) => t.name === "Anna Cole")!.id, params = { id };
    // остальные работы пробной компании здесь не нужны
    const db = await systemDb();
    await db.update(schema.runs).set({ status: "cancelled" }).where(eq(schema.runs.status, "queued"));
    expect((await call(draftRoute.POST, { params, body: { hint: "предложи созвон" } })).status).toBe(200);
    expect((await call(draftRoute.POST, { params, body: { hint: "" } })).status).toBe(409);
    await drainRuns(1);
    const ask = (await call(threadOne.GET, { params })).data.draft.ask;
    expect(ask.text).toContain("предложи созвон");

    const stranger = await company("Любопытные");
    as(stranger);
    expect((await call(threadOne.GET, { params })).status).toBe(404);
    expect((await call(draftRoute.POST, { params, body: { hint: "" } })).status).toBe(404);
    as(demo);
    expect((await call(approvalOne.POST, { params: { id: ask.id }, body: { approve: true, comment: "", input: { text: "Мой текст" } } })).status).toBe(200);
    await drainRuns(1);
    const after = (await call(threadOne.GET, { params })).data;
    expect(after.draft).toMatchObject({ busy: false, ask: null });
    expect(after.messages.at(-1)).toMatchObject({ direction: "out", text: "Мой текст", status: "failed" }); // пробная компания наружу не пишет

    // связать с известным клиентом можно только своим
    as(stranger);
    const foreign = await contact("Чужой");
    as(demo);
    expect((await call(linkRoute.POST, { params, body: { contactId: foreign } })).status).toBeGreaterThanOrEqual(400);
    const [row] = await db.select({ contactId: schema.threads.contactId }).from(schema.threads).where(and(eq(schema.threads.id, id)));
    expect(row.contactId).toBeNull();
    const mine = (await call(contactsRoute.GET)).data[0].id;
    expect((await call(linkRoute.POST, { params, body: { contactId: mine } })).status).toBe(200);
    expect((await call(threadOne.GET, { params })).data.contactId).toBe(mine);
  }, 40_000);
});
