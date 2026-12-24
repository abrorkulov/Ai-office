import "server-only";
import { DESKS } from "@/shared/plan";
import { and, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { DEPARTMENTS, AVATARS, COLORS, PRESENCE, SKILLS, TEMPLATES, type Department, type Avatar, type Presence, type ToolName } from "@/shared/catalog";
import { enqueueRun, RunLimitError } from "../agent/queue";
import { schema, tenant, type Tx } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { staff, runs, connections, messages, approvals, tasks, rules, docs } = schema;

// ───── Сотрудники: ИИ и люди ─────

const department = z.enum(Object.keys(DEPARTMENTS) as [Department, ...Department[]]);
const skill = z.enum(SKILLS as [ToolName, ...ToolName[]]);

export const presenceSchema = z.object({ presence: z.enum(Object.keys(PRESENCE) as [Presence, ...Presence[]]).optional() });
export const hireSchema = z.object({
  template: z.enum(TEMPLATES.map((t) => t.id) as [string, ...string[]]),
  name: z.string().trim().min(1, "Введите имя").max(60),
});
export const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    title: z.string().trim().min(1).max(80),
    department,
    avatar: z.enum(AVATARS),
    color: z.number().int().min(1).max(COLORS.length),
    enabled: z.boolean(),
    instructions: z.string().max(12_000),
    connectionId: z.uuid().nullable(),
    model: z.string().trim().min(1).max(100).regex(/^[\w.:/-]+$/, "Недопустимое название модели"),
    effort: z.enum(["low", "medium", "high"]),
    tools: z.array(skill).max(SKILLS.length),
    autonomy: z.enum(["ask", "auto"]),
    dailyRunLimit: z.number().int().min(1).max(500),
  })
  .partial()
  .strict();
export const ruleSchema = z.object({ text: z.string().trim().min(1, "Напишите правило").max(500) });

const ONLINE_MS = 90_000;
const BUSY = ["queued", "running", "waiting"] as const;
export type LiveStatus = "working" | "waiting" | "idle" | "paused" | "offline" | "break" | "setup" | "focus" | "meeting";

function liveStatus(s: typeof staff.$inferSelect, active: string | undefined, demo: boolean): LiveStatus {
  if (s.kind === "human") {
    if (!s.lastSeenAt || Date.now() - s.lastSeenAt.getTime() > ONLINE_MS) return "offline";
    return s.presence === "available" ? "idle" : s.presence;
  }
  if (!s.enabled) return "paused";
  if (active === "running" || active === "queued") return "working";
  if (active === "waiting") return "waiting";
  return !demo && !s.connectionId ? "setup" : "idle";
}
const urgency = sql`case ${runs.status} when 'running' then 0 when 'queued' then 1 else 2 end`;

export async function listStaff(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const rows = await tx.select().from(staff).where(isNull(staff.archivedAt)).orderBy(staff.createdAt);
    const active = await tx.select({ staffId: runs.staffId, status: runs.status }).from(runs).where(inArray(runs.status, [...BUSY])).orderBy(urgency).limit(500);
    return rows.map((s) => ({
      id: s.id, kind: s.kind, name: s.name, title: s.title, department: s.department as Department, avatar: s.avatar as Avatar, color: s.color,
      lead: s.kind === "ai" && s.tools.includes("delegate_task"), model: s.kind === "ai" ? s.model : null, status: liveStatus(s, active.find((r) => r.staffId === s.id)?.status, a.demo), me: s.userId === a.userId,
    }));
  });
}
export type StaffCard = Awaited<ReturnType<typeof listStaff>>[number];

/** Главная: команда и всё, чем она занята сейчас. Запрашивается часто, поэтому только нужное. */
export async function overview(a: Auth) {
  const people = await listStaff(a);
  return tenant(a.orgId, async (tx) => {
    const jobs = await tx
      .select({ id: tasks.id, number: tasks.number, title: tasks.title, status: tasks.status, plan: tasks.plan, staffId: tasks.assigneeId, parentId: tasks.parentId, trouble: tasks.trouble, updatedAt: tasks.updatedAt })
      .from(tasks).where(or(inArray(tasks.status, ["running", "review"]), and(eq(tasks.status, "todo"), sql`${tasks.trouble} <> ''`))).orderBy(desc(tasks.updatedAt)).limit(80);
    const asks = await tx.select({ id: approvals.id, staffId: approvals.staffId, taskId: runs.taskId, summary: approvals.summary }).from(approvals).innerJoin(runs, eq(runs.id, approvals.runId)).where(eq(approvals.status, "pending")).orderBy(approvals.createdAt).limit(50);
    const [today] = await tx.select({ ready: sql<number>`(count(*) filter (where ${tasks.status} in ('review', 'done')))::int` }).from(tasks).where(and(gte(tasks.updatedAt, sql`now() - interval '24 hours'`), isNull(tasks.parentId)));
    // подсказка «с чего начать» исчезает, когда у компании появилась первая задача
    const [any] = await tx.select({ id: tasks.id }).from(tasks).limit(1);
    return { staff: people, tasks: jobs, approvals: asks, readyToday: today.ready, started: !!any };
  });
}

export async function getStaff(a: Auth, id: string) {
  return tenant(a.orgId, async (tx) => {
    const [s] = await tx.select().from(staff).where(and(eq(staff.id, id), isNull(staff.archivedAt)));
    if (!s) throw notFound("Сотрудник не найден");
    const [active] = await tx.select({ status: runs.status }).from(runs).where(and(eq(runs.staffId, id), inArray(runs.status, [...BUSY]))).orderBy(urgency).limit(1);
    const month = new Date(Date.now() - 30 * 864e5);
    const [work] = await tx
      .select({ tokens: sql<number>`coalesce(sum(${runs.tokensIn} + ${runs.tokensOut}), 0)::bigint`.mapWith(Number), today: sql<number>`(count(*) filter (where ${runs.createdAt} > now() - interval '1 day'))::int` })
      .from(runs).where(and(eq(runs.staffId, id), gte(runs.createdAt, month)));
    const [counts] = await tx
      .select({ total: sql<number>`count(*)::int`, accepted: sql<number>`(count(*) filter (where ${tasks.status} = 'done'))::int` })
      .from(tasks).where(and(eq(tasks.assigneeId, id), gte(tasks.createdAt, month)));
    const [files] = await tx.select({ n: sql<number>`count(*)::int` }).from(docs).where(eq(docs.staffId, id));
    const [returns] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.events).where(and(eq(schema.events.staffId, id), eq(schema.events.type, "task.return"), gte(schema.events.createdAt, month)));
    const list = await tx.select({ id: rules.id, text: rules.text, createdBy: rules.createdBy, taskId: rules.taskId, at: rules.createdAt }).from(rules).where(eq(rules.staffId, id)).orderBy(desc(rules.createdAt)).limit(100);
    return {
      id: s.id, kind: s.kind, name: s.name, title: s.title, department: s.department as Department, avatar: s.avatar as Avatar, color: s.color, me: s.userId === a.userId,
      status: liveStatus(s, active?.status, a.demo), stats: { ...counts, returned: returns.n, files: files.n, tokens: work.tokens, today: work.today },
      tools: s.tools as ToolName[], autonomy: s.autonomy, rules: list,
      // настройки видят только те, кто может их менять
      settings: a.role !== "member" && s.kind === "ai" ? { enabled: s.enabled, instructions: s.instructions, connectionId: s.connectionId, model: s.model, effort: s.effort, dailyRunLimit: s.dailyRunLimit } : null,
    };
  });
}

/** Цвет, который в компании встречается реже всего: соседи по списку не сливаются. */
async function freshColor(tx: Tx) {
  const used = await tx.select({ color: staff.color }).from(staff).where(and(isNull(staff.archivedAt), isNotNull(staff.color)));
  const count = (n: number) => used.filter((u) => u.color === n).length;
  return COLORS.map((_, i) => i + 1).reduce((best, n) => (count(n) < count(best) ? n : best), 1);
}

export async function hire(a: Auth, i: z.infer<typeof hireSchema>) {
  const t = TEMPLATES.find((x) => x.id === i.template)!;
  return tenant(a.orgId, async (tx) => {
    // два найма сразу не займут одно последнее место
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hire:${a.orgId}`}))`);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(staff).where(and(eq(staff.kind, "ai"), isNull(staff.archivedAt)));
    if (n >= a.keepFloors * DESKS) throw new HttpError(409, "Все места на ваших этажах заняты. Добавьте этаж");
    const color = await freshColor(tx);
    const [conn] = await tx.select().from(connections).orderBy(connections.createdAt).limit(1);
    const [s] = await tx
      .insert(staff)
      .values({ orgId: a.orgId, kind: "ai", name: i.name, title: t.title, department: t.department, avatar: t.avatar, color, instructions: t.instructions, tools: t.tools, autonomy: t.autonomy ?? "ask", effort: t.effort ?? "medium", dailyRunLimit: t.dailyRunLimit ?? 25, connectionId: conn?.id ?? null, ...(conn ? { model: conn.defaultModel } : {}) })
      .returning({ id: staff.id, color: staff.color });
    await logEvent(tx, { ...byUser(a), type: "staff.hired", subject: `${i.name} — ${t.title}`, staffId: s.id });
    return s;
  });
}

const HUMAN_FIELDS = ["name", "title", "department"];
export async function updateStaff(a: Auth, id: string, p: z.infer<typeof updateSchema>) {
  return tenant(a.orgId, async (tx) => {
    const [cur] = await tx.select().from(staff).where(and(eq(staff.id, id), isNull(staff.archivedAt))).for("update");
    if (!cur) throw notFound("Сотрудник не найден");
    if (cur.kind === "human" && Object.keys(p).some((k) => !HUMAN_FIELDS.includes(k))) throw new HttpError(400, "У человека нет настроек ИИ");
    if (p.connectionId) {
      const [c] = await tx.select({ id: connections.id }).from(connections).where(eq(connections.id, p.connectionId));
      if (!c) throw new HttpError(400, "Подключение не найдено");
    }
    await tx.update(staff).set(p).where(eq(staff.id, id));
    await logEvent(tx, { ...byUser(a), type: "staff.updated", subject: p.name ?? cur.name, staffId: id, audit: true });
  });
}

/** Правила сотрудника: коротко, что учитывать всегда. Их читает модель перед каждой задачей. */
export async function addRule(a: Auth, id: string, text: string) {
  return tenant(a.orgId, async (tx) => {
    const [s] = await tx.select({ kind: staff.kind, name: staff.name }).from(staff).where(and(eq(staff.id, id), isNull(staff.archivedAt)));
    if (s?.kind !== "ai") throw notFound("ИИ-сотрудник не найден");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(rules).where(eq(rules.staffId, id));
    if (n >= 40) throw new HttpError(409, "Уже 40 правил. Удалите устаревшие");
    const [r] = await tx.insert(rules).values({ orgId: a.orgId, staffId: id, text, createdBy: a.userName }).returning({ id: rules.id });
    await logEvent(tx, { ...byUser(a), type: "rule.added", subject: `${s.name}: ${text}`, staffId: id, audit: true });
    return r;
  });
}
export async function deleteRule(a: Auth, id: string, ruleId: string) {
  await tenant(a.orgId, async (tx) => {
    const [r] = await tx.delete(rules).where(and(eq(rules.id, ruleId), eq(rules.staffId, id))).returning({ text: rules.text });
    if (!r) throw notFound("Правило не найдено");
    await logEvent(tx, { ...byUser(a), type: "rule.deleted", subject: r.text, staffId: id, audit: true });
  });
}

export async function fire(a: Auth, id: string) {
  return tenant(a.orgId, async (tx) => {
    const [s] = await tx.update(staff).set({ archivedAt: new Date(), color: null, enabled: false }).where(and(eq(staff.id, id), eq(staff.kind, "ai"), isNull(staff.archivedAt))).returning({ name: staff.name });
    if (!s) throw notFound("ИИ-сотрудник не найден");
    await tx.update(runs).set({ status: "cancelled", finishedAt: new Date(), lockedUntil: null }).where(and(eq(runs.staffId, id), inArray(runs.status, ["queued", "running", "waiting"])));
    await tx.update(approvals).set({ status: "rejected", comment: "The employee was let go", decidedAt: new Date() }).where(and(eq(approvals.staffId, id), inArray(approvals.status, ["pending", "approved"])));
    await tx.update(tasks).set({ status: "todo", updatedAt: new Date() }).where(and(eq(tasks.assigneeId, id), eq(tasks.status, "running")));
    await tx.update(schema.schedules).set({ enabled: false, lastError: "The employee was let go" }).where(eq(schema.schedules.staffId, id));
    await tx.update(schema.monitors).set({ enabled: false }).where(eq(schema.monitors.staffId, id));
    await logEvent(tx, { ...byUser(a), type: "staff.fired", subject: s.name, audit: true });
  });
}

// ───── Переписка и запуски ─────

export async function chatHistory(a: Auth, id: string) {
  return tenant(a.orgId, async (tx) => {
    const list = await tx.select({ id: messages.id, author: messages.author, authorName: messages.authorName, text: messages.text, at: messages.createdAt }).from(messages).where(eq(messages.staffId, id)).orderBy(desc(messages.createdAt)).limit(80);
    const [busy] = await tx.select({ id: runs.id, status: runs.status }).from(runs).where(and(eq(runs.staffId, id), eq(runs.trigger, "chat"), inArray(runs.status, ["queued", "running", "waiting"]))).limit(1);
    return { messages: list.reverse(), busy: busy?.status ?? null };
  });
}

export async function sendChat(a: Auth, id: string, text: string) {
  return tenant(a.orgId, async (tx) => {
    const [s] = await tx.select().from(staff).where(and(eq(staff.id, id), isNull(staff.archivedAt)));
    if (!s) throw notFound("Сотрудник не найден");
    const fromSelf = s.userId === a.userId;
    if (s.kind === "human") {
      await tx.insert(messages).values({ orgId: a.orgId, staffId: id, author: fromSelf ? "staff" : "user", authorName: a.userName, text });
      return { runId: null };
    }
    const prev = (await tx.select().from(messages).where(eq(messages.staffId, id)).orderBy(desc(messages.createdAt)).limit(10)).reverse();
    await tx.insert(messages).values({ orgId: a.orgId, staffId: id, author: "user", authorName: a.userName, text });
    const context = prev.filter((m) => m.author !== "system").map((m) => `${m.author === "user" ? m.authorName || "Manager" : s.name}: ${m.text.slice(0, 1500)}`).join("\n");
    const prompt = `${context ? `Recent messages:\n${context}\n\n` : ""}New message from ${a.userName}:\n${text}`;
    try {
      return { runId: await enqueueRun(tx, { orgId: a.orgId, staffId: id, trigger: "chat", prompt, trusted: [...prev.filter((m) => m.author === "user").map((m) => m.text), text].join("\n") }) };
    } catch (e) {
      if (e instanceof RunLimitError) throw new HttpError(409, e.message);
      throw e;
    }
  });
}

export async function cancelRun(a: Auth, runId: string) {
  return tenant(a.orgId, async (tx) => {
    const [r] = await tx.update(runs).set({ status: "cancelled", finishedAt: new Date(), lockedUntil: null }).where(and(eq(runs.id, runId), inArray(runs.status, ["queued", "running", "waiting"]))).returning();
    if (!r) throw new HttpError(409, "Работа уже завершена");
    await tx.update(approvals).set({ status: "rejected", comment: "The work was cancelled", decidedAt: new Date(), decidedBy: a.userId }).where(and(eq(approvals.runId, runId), inArray(approvals.status, ["pending", "approved"])));
    if (r.taskId) await tx.update(tasks).set({ status: "todo", updatedAt: new Date() }).where(and(eq(tasks.id, r.taskId), eq(tasks.status, "running")));
    await logEvent(tx, { ...byUser(a), type: "run.cancelled", subject: "", staffId: r.staffId });
  });
}

// ───── Присутствие человека ─────

export async function heartbeat(a: Auth, presence?: Presence) {
  if (!a.staffId) return;
  await tenant(a.orgId, (tx) => tx.update(staff).set({ lastSeenAt: new Date(), ...(presence ? { presence } : {}) }).where(eq(staff.id, a.staffId!)));
}
