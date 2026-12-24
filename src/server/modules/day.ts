import "server-only";
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, tenant } from "../db/client";
import type { Auth } from "../security/session";
import { isTimeZone, toUtc } from "./task-core";

const { events, runs, staff, tasks, docs, checks, monitors } = schema;

// ───── День компании: всё, что произошло за сутки, и чем он отличается от соседних ─────

export const dayQuery = z.object({
  date: z.iso.date(),
  tz: z.string().max(60).refine(isTimeZone, "Неизвестный часовой пояс"),
});
const STRIP = 21;
const HOUR = 36e5;

export async function companyDay(a: Auth, { date, tz }: z.infer<typeof dayQuery>) {
  const [y, m, d] = date.split("-").map(Number);
  // границы суток считаем в поясе человека: день с переводом часов длится 23 или 25 часов
  const at = (shift: number) => { const x = new Date(Date.UTC(y, m - 1, d + shift)); return toUtc(tz, x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate(), 0); };
  const from = at(0), to = at(1), before = at(-1), stripFrom = at(-(STRIP - 1));
  const seen = a.role === "member" ? eq(events.audit, false) : undefined;
  return tenant(a.orgId, async (tx) => {
    const list = await tx.select({ id: events.id, type: events.type, subject: events.subject, who: events.actorName, actor: events.actorType, staffId: events.staffId, taskId: events.taskId, at: events.createdAt })
      .from(events).where(and(gte(events.createdAt, from), lt(events.createdAt, to), seen)).orderBy(events.createdAt).limit(600);
    const work = await tx.select({ id: runs.id, staffId: runs.staffId, name: staff.name, avatar: staff.avatar, color: staff.color, taskId: runs.taskId, title: tasks.title, trigger: runs.trigger, status: runs.status, startedAt: runs.startedAt, finishedAt: runs.finishedAt })
      .from(runs).innerJoin(staff, eq(staff.id, runs.staffId)).leftJoin(tasks, eq(tasks.id, runs.taskId))
      .where(and(lt(runs.startedAt, to), or(isNull(runs.finishedAt), gte(runs.finishedAt, from)))).orderBy(runs.startedAt).limit(400);
    const down = await tx.select({ id: checks.id, name: monitors.name, error: checks.error, at: checks.at }).from(checks).innerJoin(monitors, eq(monitors.id, checks.monitorId))
      .where(and(eq(checks.ok, false), gte(checks.at, from), lt(checks.at, to))).orderBy(checks.at).limit(50);

    const totals = async (lo: Date, hi: Date) => {
      const [ev] = await tx.select({
        ready: sql<number>`(count(*) filter (where ${events.type} = 'task.ready'))::int`,
        accepted: sql<number>`(count(*) filter (where ${events.type} in ('task.accept', 'task.done')))::int`,
        returned: sql<number>`(count(*) filter (where ${events.type} = 'task.return'))::int`,
        decided: sql<number>`(count(*) filter (where ${events.type} in ('signal.green', 'signal.red')))::int`,
      }).from(events).where(and(gte(events.createdAt, lo), lt(events.createdAt, hi)));
      const [w] = await tx.select({
        seconds: sql<number>`coalesce(sum(greatest(0, extract(epoch from least(coalesce(${runs.finishedAt}, now()), ${hi.toISOString()}::timestamptz) - greatest(${runs.startedAt}, ${lo.toISOString()}::timestamptz)))) filter (where ${runs.status} not in ('waiting', 'queued')), 0)::int`,
        cost: sql<number>`coalesce(sum(${runs.costMicros}), 0)::bigint`.mapWith(Number),
      }).from(runs).where(and(lt(runs.startedAt, hi), or(isNull(runs.finishedAt), gte(runs.finishedAt, lo))));
      const [f] = await tx.select({ n: sql<number>`count(*)::int` }).from(docs).where(and(gte(docs.createdAt, lo), lt(docs.createdAt, hi)));
      return { ...ev, seconds: w.seconds, docs: f.n, cost: a.role === "member" ? null : w.cost };
    };

    const strip = Array.from({ length: STRIP }, (_, i) => ({ from: at(i - STRIP + 1).getTime(), ready: 0, total: 0 }));
    const marks = await tx.select({ hour: sql<number>`floor(extract(epoch from ${events.createdAt}) / 1800)::int`, type: events.type, n: sql<number>`count(*)::int` })
      .from(events).where(and(gte(events.createdAt, stripFrom), lt(events.createdAt, to), seen)).groupBy(sql`1`, events.type);
    for (const x of marks) {
      const t = x.hour * 1800_000, cell = strip.findLast((s) => s.from <= t);
      if (!cell) continue;
      cell.total += x.n;
      if (x.type === "task.ready") cell.ready += x.n;
    }
    return {
      from: from.toISOString(), hours: Math.round((to.getTime() - from.getTime()) / HOUR), events: list, runs: work, down,
      now: await totals(from, to), prev: await totals(before, from),
      strip: strip.map((s) => ({ ...s, from: new Date(s.from).toISOString() })),
    };
  });
}

// ───── Нагрузка команды ─────

export const LOAD_DAYS = 14;
/** Кто сколько делает, у кого очередь и кто кому даёт работу. */
export async function teamLoad(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const month = new Date(Date.now() - 30 * 864e5), from = new Date(Date.now() - LOAD_DAYS * 864e5);
    const people = await tx.select({ id: staff.id, userId: staff.userId, name: staff.name, kind: staff.kind, limit: staff.dailyRunLimit }).from(staff).where(isNull(staff.archivedAt));
    const open = await tx.select({ id: tasks.assigneeId, status: tasks.status, n: sql<number>`count(*)::int` }).from(tasks).where(inArray(tasks.status, ["todo", "running", "review"])).groupBy(tasks.assigneeId, tasks.status);
    const ago = sql<number>`floor(extract(epoch from now() - ${tasks.updatedAt}) / 86400)::int`;
    const done = await tx.select({ id: tasks.assigneeId, ago, n: sql<number>`count(*)::int` }).from(tasks).where(and(inArray(tasks.status, ["review", "done"]), gte(tasks.updatedAt, from))).groupBy(tasks.assigneeId, ago);
    const today = await tx.select({ id: runs.staffId, n: sql<number>`count(*)::int` }).from(runs).where(gte(runs.createdAt, sql`now() - interval '1 day'`)).groupBy(runs.staffId);
    const pace = await tx.select({ id: runs.staffId, sec: sql<number>`percentile_cont(0.5) within group (order by extract(epoch from ${runs.finishedAt} - ${runs.startedAt}))::int` }).from(runs).where(and(eq(runs.status, "succeeded"), eq(runs.trigger, "task"), gte(runs.createdAt, month))).groupBy(runs.staffId);
    const back = await tx.select({ id: events.staffId, n: sql<number>`count(*)::int` }).from(events).where(and(eq(events.type, "task.return"), gte(events.createdAt, month))).groupBy(events.staffId);
    const given = await tx.select({ lead: tasks.delegatorId, user: tasks.createdById, by: tasks.createdBy, to: tasks.assigneeId, n: sql<number>`count(*)::int`, live: sql<number>`(count(*) filter (where ${tasks.status} = 'running'))::int` })
      .from(tasks).where(gte(tasks.createdAt, month)).groupBy(tasks.delegatorId, tasks.createdById, tasks.createdBy, tasks.assigneeId).orderBy(desc(sql`count(*)`)).limit(400);
    const links = new Map<string, { from: string; to: string; n: number; live: number }>();
    for (const g of given) {
      const src = g.lead ?? people.find((p) => (g.user ? p.userId === g.user : p.name === g.by))?.id;
      if (!src || src === g.to) continue;
      const key = `${src}>${g.to}`, cur = links.get(key) ?? { from: src, to: g.to, n: 0, live: 0 };
      links.set(key, { ...cur, n: cur.n + g.n, live: cur.live + g.live });
    }
    const n = (list: { id: string | null; n: number }[], id: string) => list.find((x) => x.id === id)?.n ?? 0;
    return {
      links: [...links.values()],
      people: people.map((p) => {
        const count = (st: string) => open.find((o) => o.id === p.id && o.status === st)?.n ?? 0;
        const days = Array.from({ length: LOAD_DAYS }, (_, i) => done.find((x) => x.id === p.id && x.ago === LOAD_DAYS - 1 - i)?.n ?? 0);
        return { id: p.id, todo: count("todo"), running: count("running"), review: count("review"), days, today: p.kind === "ai" ? n(today, p.id) : null, limit: p.kind === "ai" ? p.limit : null, medianSec: pace.find((x) => x.id === p.id)?.sec ?? null, returned: n(back, p.id) };
      }),
    };
  });
}
