import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { schema, type Tx } from "../db/client";
import { logEvent } from "../modules/events";
import { editPlan, finishPart } from "../modules/task-core";

const { runs, staff, tasks, notes, orgSettings, docs } = schema;

export class RunLimitError extends Error {}

/** Ставит работу в очередь. Дневной лимит считается в той же транзакции под блокировкой строки сотрудника. */
export async function enqueueRun(tx: Tx, r: { orgId: string; staffId: string; taskId?: string; threadId?: string; trigger: "task" | "chat" | "schedule" | "followup" | "inbox"; prompt: string; trusted: string }) {
  const [s] = await tx.select({ limit: staff.dailyRunLimit, enabled: staff.enabled, kind: staff.kind, archived: staff.archivedAt }).from(staff).where(eq(staff.id, r.staffId)).for("update");
  if (!s || s.archived || s.kind !== "ai") throw new RunLimitError("ИИ-сотрудник не найден");
  if (!s.enabled) throw new RunLimitError("Сотрудник на паузе");
  const dayAgo = new Date(Date.now() - 864e5);
  const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(runs).where(and(eq(runs.staffId, r.staffId), gte(runs.createdAt, dayAgo)));
  if (n >= s.limit) throw new RunLimitError(`Достигнут дневной лимит: ${s.limit} запусков`);
  // месячный бюджет компании: когда потрачено столько, сколько разрешили, новые работы не начинаются
  const [b] = await tx.select({ cap: orgSettings.monthlyBudgetMicros }).from(orgSettings).where(eq(orgSettings.orgId, r.orgId));
  if (b?.cap != null) {
    const [{ spent }] = await tx.select({ spent: sql<number>`coalesce(sum(${runs.costMicros}), 0)::bigint`.mapWith(Number) }).from(runs).where(gte(runs.createdAt, sql`date_trunc('month', now())`));
    if (spent >= b.cap) throw new RunLimitError("Месячный бюджет на ИИ исчерпан. Увеличьте его в «Настройках»");
  }
  const [row] = await tx.insert(runs).values(r).returning({ id: runs.id });
  return row.id;
}

const OPEN = ["todo", "running"] as const;

/**
 * Подзадача руководителя закончилась. Если это была последняя открытая часть,
 * руководитель получает работу: собрать итог. Строка общей задачи блокируется,
 * поэтому две одновременно закончившиеся части не создадут двух сборок.
 */
export async function afterChildDone(tx: Tx, orgId: string, childId: string) {
  const [child] = await tx.select({ parentId: tasks.parentId, result: tasks.result }).from(tasks).where(eq(tasks.id, childId));
  if (!child?.parentId) return;
  const [parent] = await tx.select().from(tasks).where(eq(tasks.id, child.parentId)).for("update");
  if (!parent || parent.status !== "running") return;
  await editPlan(tx, parent.id, (s) => finishPart(s, childId, child.result.split("\n")[0]));
  const kids = await tx.select({ id: tasks.id, title: tasks.title, status: tasks.status, result: tasks.result, who: staff.name }).from(tasks).innerJoin(staff, eq(staff.id, tasks.assigneeId)).where(eq(tasks.parentId, parent.id)).orderBy(tasks.createdAt);
  if (kids.some((k) => (OPEN as readonly string[]).includes(k.status))) return;
  const [busy] = await tx.select({ id: runs.id }).from(runs).where(and(eq(runs.taskId, parent.id), inArray(runs.status, ["queued", "running", "waiting"]))).limit(1);
  if (busy) return;
  const files = await tx.select({ taskId: docs.taskId, title: docs.title, body: docs.body }).from(docs).where(inArray(docs.taskId, kids.map((k) => k.id)));
  const filesOf = (id: string) => files.filter((c) => c.taskId === id).map((c) => `\nDocument “${c.title}”:\n${c.body.slice(0, 5000)}`).join("");
  const report = kids.map((k, i) => `${i + 1}. ${k.title} — ${k.who}, ${k.status === "cancelled" ? "not done" : "done"}:\n${k.result.slice(0, 3000) || "(no text)"}${filesOf(k.id)}`).join("\n\n");
  const prompt = `All parts of the task “${parent.title}” are finished.\n\n${report}\n\nCheck the results. If something is missing, hand it out again. If everything is ready, put the overall result together, save it (save_result) and write a short summary for the person.`;
  try {
    await enqueueRun(tx, { orgId, staffId: parent.assigneeId, taskId: parent.id, trigger: "followup", prompt, trusted: parent.byAi ? "" : `${parent.title}\n${parent.brief}` });
  } catch (e) {
    if (!(e instanceof RunLimitError)) throw e;
    // руководитель не может работать — человек получает собранные результаты сразу
    await tx.update(tasks).set({ status: "review", result: `This summary was put together automatically.\n\n${report}`.slice(0, 20_000), updatedAt: new Date() }).where(eq(tasks.id, parent.id));
    await tx.insert(notes).values({ orgId, taskId: parent.id, authorType: "staff", authorName: "System", text: `The lead could not sum up the work. ${e.message}` });
    await logEvent(tx, { orgId, actorType: "system", actorName: "System", type: "task.ready", subject: parent.title, staffId: parent.assigneeId });
  }
}
