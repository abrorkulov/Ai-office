import "server-only";
import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { enqueueRun, RunLimitError } from "../agent/queue";
import { officeOpen } from "../billing";
import { schema, systemDb, tenant, type Tx } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";
import { insertTask, isTimeZone, nextRun } from "./task-core";

const { schedules, staff } = schema;

// ───── Расписание: задачи, которые ставятся сами ─────

const fields = z.object({
  staffId: z.uuid(),
  title: z.string().trim().min(1, "Напишите, что нужно сделать").max(200),
  brief: z.string().max(6000),
  days: z.array(z.number().int().min(1).max(7)).min(1, "Выберите хотя бы один день").max(7).transform((d) => [...new Set(d)].sort()),
  minute: z.number().int().min(0).max(1439),
  tz: z.string().max(60).refine(isTimeZone, "Неизвестный часовой пояс"),
});
export const scheduleSchema = fields.extend({ brief: fields.shape.brief.default("") });
export const schedulePatch = fields.extend({ enabled: z.boolean() }).partial().strict();

export async function listSchedules(a: Auth) {
  return tenant(a.orgId, (tx) =>
    tx.select({ id: schedules.id, title: schedules.title, brief: schedules.brief, days: schedules.days, minute: schedules.minute, tz: schedules.tz, enabled: schedules.enabled, nextAt: schedules.nextAt, lastError: schedules.lastError, staffId: staff.id, staff: staff.name, color: staff.color, avatar: staff.avatar })
      .from(schedules).innerJoin(staff, eq(staff.id, schedules.staffId)).orderBy(schedules.minute).limit(100),
  );
}
async function performer(tx: Tx, id: string) {
  const [s] = await tx.select({ kind: staff.kind, name: staff.name }).from(staff).where(and(eq(staff.id, id), isNull(staff.archivedAt)));
  if (s?.kind !== "ai") throw new HttpError(400, "По расписанию работают только ИИ-сотрудники");
  return s;
}
export async function createSchedule(a: Auth, i: z.infer<typeof scheduleSchema>) {
  return tenant(a.orgId, async (tx) => {
    const s = await performer(tx, i.staffId);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schedules);
    if (n >= 50) throw new HttpError(409, "В расписании уже 50 задач");
    const [r] = await tx.insert(schedules).values({ ...i, orgId: a.orgId, nextAt: nextRun(i.days, i.minute, i.tz), createdBy: a.userName }).returning({ id: schedules.id, nextAt: schedules.nextAt });
    await logEvent(tx, { ...byUser(a), type: "schedule.created", subject: `${i.title} → ${s.name}`, staffId: i.staffId });
    return r;
  });
}
export async function updateSchedule(a: Auth, id: string, p: z.infer<typeof schedulePatch>) {
  await tenant(a.orgId, async (tx) => {
    const [cur] = await tx.select().from(schedules).where(eq(schedules.id, id)).for("update");
    if (!cur) throw notFound("Задача не найдена в расписании");
    if (p.staffId) await performer(tx, p.staffId);
    const next = { ...cur, ...p };
    // после паузы пропущенное не догоняем
    await tx.update(schedules).set({ ...p, lastError: "", nextAt: nextRun(next.days, next.minute, next.tz) }).where(eq(schedules.id, id));
    await logEvent(tx, { ...byUser(a), type: "schedule.updated", subject: next.title, staffId: next.staffId });
  });
}
export async function deleteSchedule(a: Auth, id: string) {
  await tenant(a.orgId, async (tx) => {
    const [r] = await tx.delete(schedules).where(eq(schedules.id, id)).returning({ title: schedules.title });
    if (!r) throw notFound("Задача не найдена в расписании");
    await logEvent(tx, { ...byUser(a), type: "schedule.deleted", subject: r.title, audit: true });
  });
}

/** Ставит задачи, чьё время пришло. Время следующего ставится до работы: сбой не даст отправить дважды. */
export async function runDue(now = new Date()) {
  const db = await systemDb();
  const due = await db.transaction(async (tx) => {
    const rows = await tx.select().from(schedules).where(and(eq(schedules.enabled, true), lte(schedules.nextAt, now), officeOpen(schedules.orgId))).limit(20).for("update", { skipLocked: true });
    for (const r of rows) await tx.update(schedules).set({ nextAt: nextRun(r.days, r.minute, r.tz, now) }).where(eq(schedules.id, r.id));
    return rows;
  });
  for (const r of due) {
    try {
      await tenant(r.orgId, async (tx) => {
        const t = await insertTask(tx, { orgId: r.orgId, title: r.title, brief: r.brief, assigneeId: r.staffId, status: "running", scheduleId: r.id, createdBy: `${r.createdBy}, on schedule` });
        await enqueueRun(tx, { orgId: r.orgId, staffId: r.staffId, taskId: t.id, trigger: "schedule", prompt: `Task: ${r.title}${r.brief ? `\n\n${r.brief}` : ""}`, trusted: `${r.title}\n${r.brief}` });
        await tx.update(schedules).set({ lastError: "" }).where(eq(schedules.id, r.id));
      });
    } catch (e) {
      if (!(e instanceof RunLimitError)) throw e;
      await tenant(r.orgId, (tx) => tx.update(schedules).set({ lastError: e.message }).where(eq(schedules.id, r.id)));
    }
  }
  return due.length;
}
