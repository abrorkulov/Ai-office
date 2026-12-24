import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { prepareCall } from "../agent/tools";
import { schema, tenant } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { approvals, staff, runs, tasks } = schema;

// ───── Одобрения: ИИ остановился и ждёт решения человека ─────

export const decisionSchema = z.object({
  approve: z.boolean(),
  comment: z.string().trim().max(1000).default(""),
  /** Правка человека: письмо, сумму или план можно изменить прямо в запросе, выполнится правленное. */
  input: z.record(z.string(), z.unknown()).optional(),
});

export async function listApprovals(a: Auth, staffId?: string) {
  return tenant(a.orgId, (tx) =>
    tx
      .select({ id: approvals.id, tool: approvals.tool, input: approvals.input, summary: approvals.summary, status: approvals.status, comment: approvals.comment, createdAt: approvals.createdAt, decidedAt: approvals.decidedAt, staffId: approvals.staffId, name: staff.name, title: staff.title, color: staff.color, avatar: staff.avatar, taskId: runs.taskId, threadId: runs.threadId, task: tasks.title, number: tasks.number })
      .from(approvals).innerJoin(staff, eq(staff.id, approvals.staffId)).innerJoin(runs, eq(runs.id, approvals.runId)).leftJoin(tasks, eq(tasks.id, runs.taskId))
      .where(staffId ? eq(approvals.staffId, staffId) : undefined)
      .orderBy(sql`case when ${approvals.status} = 'pending' then 0 else 1 end`, desc(approvals.createdAt)).limit(100),
  );
}

export async function decide(a: Auth, id: string, i: z.infer<typeof decisionSchema>) {
  return tenant(a.orgId, async (tx) => {
    const [head] = await tx.select({ runId: approvals.runId }).from(approvals).where(eq(approvals.id, id));
    if (!head) throw notFound("Запрос не найден");
    // блокируем работу: два последних решения не разойдутся
    const [run] = await tx.select({ id: runs.id, status: runs.status, taskId: runs.taskId }).from(runs).where(eq(runs.id, head.runId)).for("update");
    if (run.status !== "waiting") throw new HttpError(409, "Работа уже не ждёт решения");
    let edited: { input: Record<string, unknown>; summary: string } | null = null;
    if (i.approve && i.input) {
      const [cur] = await tx.select({ tool: approvals.tool, input: approvals.input }).from(approvals).where(eq(approvals.id, id));
      // менять можно только поля, которые предложил ИИ; проверка та же, что и для его собственного вызова
      const merged = Object.fromEntries(Object.entries(cur.input).map(([k, v]) => [k, k in i.input! ? i.input![k] : v]));
      const p = prepareCall(cur.tool, merged, [cur.tool]);
      if (!p.ok) throw new HttpError(400, p.error);
      edited = { input: p.input, summary: p.summary };
    }
    const [x] = await tx
      .update(approvals)
      .set({ ...(edited ?? {}), status: i.approve ? "approved" : "rejected", comment: i.comment, decidedBy: a.userId, decidedAt: new Date() })
      .where(and(eq(approvals.id, id), eq(approvals.status, "pending")))
      .returning();
    if (!x) throw new HttpError(409, "Решение уже принято");
    const [{ left }] = await tx.select({ left: sql<number>`count(*)::int` }).from(approvals).where(and(eq(approvals.runId, run.id), eq(approvals.status, "pending")));
    if (left === 0) await tx.update(runs).set({ status: "queued" }).where(eq(runs.id, run.id));
    await logEvent(tx, { ...byUser(a), type: i.approve ? "signal.green" : "signal.red", subject: x.summary, staffId: x.staffId, taskId: run.taskId });
  });
}
