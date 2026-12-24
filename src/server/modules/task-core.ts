import "server-only";
import { eq, sql } from "drizzle-orm";
import { schema, type Tx } from "../db/client";
import type { PlanStep } from "../db/schema";

const { tasks } = schema;
export type { PlanStep };

export const MAX_PLAN = 8;

/** Новый план: первый шаг сразу в работе. */
export function makePlan(titles: string[], keep: PlanStep[] = []): PlanStep[] {
  const done = keep.filter((s) => s.state === "done");
  const todo = titles.map((t) => t.trim().slice(0, 60)).filter(Boolean).slice(0, MAX_PLAN - done.length);
  return [...done, ...todo.map((title, i): PlanStep => ({ title, state: i ? "todo" : "now", note: "", at: null }))];
}

/** Шаг закончен, начат следующий. */
export function finishStep(plan: PlanStep[], note: string, now = new Date()): PlanStep[] {
  const at = plan.findIndex((s) => s.state === "now");
  if (at < 0) return plan;
  return plan.map((s, i) => (i === at ? { ...s, state: "done", note: note.trim().slice(0, 400) || s.note, at: now.toISOString() } : i === at + 1 ? { ...s, state: "now" } : s));
}

/** Работа сдана: всё, что осталось, считается законченным. */
export const finishAll = (plan: PlanStep[], now = new Date()): PlanStep[] => plan.map((s) => (s.state === "done" ? s : { ...s, state: "done", at: now.toISOString() }));

/** Шаги руководителя — это части, которые он раздал: отмечаем ту, что закончилась. */
export function finishPart(plan: PlanStep[], partId: string, note: string, now = new Date()): PlanStep[] {
  const next = plan.map((s) => (s.partId === partId ? { ...s, state: "done" as const, note: note.slice(0, 400), at: now.toISOString() } : s));
  const cur = next.findIndex((s) => s.state !== "done");
  return next.map((s, i) => (s.state === "done" ? s : { ...s, state: i === cur ? "now" : "todo" }));
}

/** Номера идут подряд внутри компании; блокировка не даёт двум задачам получить один номер. */
export async function insertTask(tx: Tx, v: Omit<typeof tasks.$inferInsert, "number">) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`task:${v.orgId}`}))`);
  const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(${tasks.number}), 100) + 1` }).from(tasks).where(eq(tasks.orgId, v.orgId));
  const [r] = await tx.insert(tasks).values({ ...v, number: Number(n) }).returning({ id: tasks.id, number: tasks.number });
  return r;
}

/** Меняет план под блокировкой строки: два ответа модели не затрут друг друга. */
export async function editPlan(tx: Tx, id: string, fn: (s: PlanStep[]) => PlanStep[]): Promise<PlanStep[] | null> {
  const [t] = await tx.select({ plan: tasks.plan }).from(tasks).where(eq(tasks.id, id)).for("update");
  if (!t) return null;
  const plan = fn(t.plan);
  await tx.update(tasks).set({ plan, updatedAt: new Date() }).where(eq(tasks.id, id));
  return plan;
}

// ───── Время запуска ─────

function partsIn(tz: string, d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return { y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute, s: p.second };
}
/** Местное время пояса → момент UTC. Второй проход нужен рядом с переводом часов. */
export function toUtc(tz: string, y: number, m: number, d: number, minute: number) {
  const want = Date.UTC(y, m - 1, d, Math.floor(minute / 60), minute % 60);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = partsIn(tz, new Date(t));
    t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return new Date(t);
}
/** Ближайший запуск строго после `after`. days: 1 — понедельник … 7 — воскресенье. */
export function nextRun(days: number[], minute: number, tz: string, after = new Date()): Date {
  const p = partsIn(tz, after);
  for (let i = 0; i <= 8; i++) {
    const day = new Date(Date.UTC(p.y, p.m - 1, p.d + i));
    if (!days.includes(day.getUTCDay() || 7)) continue;
    const at = toUtc(tz, day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), minute);
    if (at > after) return at;
  }
  throw new Error("Не выбран ни один день");
}
export const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
