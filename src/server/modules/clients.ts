import "server-only";
import { and, desc, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { StageMark } from "../db/schema";
import { CURRENCIES, DEAL_STAGES, type DealStage } from "@/shared/catalog";
import { schema, tenant, type Tx } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { contacts, deals, staff, touches, threads, inbox, tasks } = schema;

// ───── Клиенты и сделки ─────

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Введите имя").max(120),
  company: z.string().trim().max(120).default(""),
  email: z.union([z.literal(""), z.email("Неверный email")]).default(""),
  phone: z.string().trim().max(40).default(""),
  notes: z.string().max(8000).default(""),
});
// Частичная правка: без значений по умолчанию, иначе незаполненные поля обнулятся
export const contactPatch = z.object({ name: contactSchema.shape.name, company: z.string().trim().max(120), email: z.union([z.literal(""), z.email("Неверный email")]), phone: z.string().trim().max(40), notes: z.string().max(8000), nextAt: z.iso.datetime({ offset: true }).nullable() }).partial().strict();
const stage = z.enum(Object.keys(DEAL_STAGES) as [DealStage, ...DealStage[]]);
export const dealSchema = z.object({
  contactId: z.uuid(),
  title: z.string().trim().min(1, "Введите название").max(160),
  amount: z.number().int().min(0).max(1e12),
  currency: z.enum(CURRENCIES).default("USD"),
  stage: stage.default("new"),
  ownerId: z.uuid().nullable().default(null),
  expectedAt: z.iso.datetime({ offset: true }).nullable().default(null),
});
export const dealPatch = z.object({ stage, title: z.string().trim().min(1).max(160), amount: z.number().int().min(0).max(1e12), ownerId: z.uuid().nullable(), expectedAt: z.iso.datetime({ offset: true }).nullable() }).partial().strict();
export const touchSchema = z.object({ kind: z.enum(["call", "meeting", "letter", "note"]), text: z.string().trim().min(1, "Напишите, о чём говорили").max(4000), /** Когда вернуться к клиенту. */ nextAt: z.iso.datetime({ offset: true }).nullable().optional() }).strict();

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

const WEEKS = 12;
/** Когда с клиентом общались: звонки и встречи из журнала, сообщения из мессенджера. */
async function contactTimes(tx: Tx, ids: string[]) {
  if (!ids.length) return [];
  const own = await tx.select({ id: touches.contactId, last: sql<Date>`max(${touches.at})`.mapWith(touches.at) }).from(touches).where(inArray(touches.contactId, ids)).groupBy(touches.contactId);
  const chat = await tx.select({ id: threads.contactId, last: sql<Date>`max(${inbox.createdAt})`.mapWith(inbox.createdAt) }).from(inbox).innerJoin(threads, eq(threads.id, inbox.threadId)).where(inArray(threads.contactId, ids)).groupBy(threads.contactId);
  return [...own, ...chat];
}

export async function listContacts(a: Auth, q: string) {
  return tenant(a.orgId, async (tx) => {
    const list = await tx
      .select({ id: contacts.id, name: contacts.name, company: contacts.company, email: contacts.email, phone: contacts.phone, notes: contacts.notes, nextAt: contacts.nextAt, createdAt: contacts.createdAt, updatedAt: contacts.updatedAt })
      .from(contacts).where(q ? or(ilike(contacts.name, like(q)), ilike(contacts.company, like(q)), ilike(contacts.email, like(q)), ilike(contacts.phone, like(q))) : undefined)
      .orderBy(desc(contacts.updatedAt)).limit(200);
    const ids = list.map((c) => c.id);
    if (!ids.length) return [];
    const open = await tx.select({ id: deals.contactId, currency: deals.currency, n: sql<number>`count(*)::int`, sum: sql<number>`sum(${deals.amount})::bigint`.mapWith(Number) }).from(deals).where(and(inArray(deals.contactId, ids), sql`${deals.stage} not in ('won','lost')`)).groupBy(deals.contactId, deals.currency);
    const times = await contactTimes(tx, ids);
    const from = new Date(Date.now() - WEEKS * 7 * 864e5);
    const pulse = [
      ...(await tx.select({ id: touches.contactId, at: touches.at }).from(touches).where(and(inArray(touches.contactId, ids), gte(touches.at, from))).orderBy(desc(touches.at)).limit(4000)),
      ...(await tx.select({ id: threads.contactId, at: inbox.createdAt }).from(inbox).innerJoin(threads, eq(threads.id, inbox.threadId)).where(and(inArray(threads.contactId, ids), gte(inbox.createdAt, from))).orderBy(desc(inbox.createdAt)).limit(4000)),
    ];
    return list.map((c) => {
      const last = times.filter((t) => t.id === c.id).reduce<Date | null>((m, t) => (!m || t.last > m ? t.last : m), null);
      const weeks = Array<number>(WEEKS).fill(0);
      for (const p of pulse) if (p.id === c.id) weeks[Math.min(WEEKS - 1, Math.max(0, Math.floor((p.at.getTime() - from.getTime()) / (7 * 864e5))))]++;
      const own = open.filter((d) => d.id === c.id);
      return { ...c, lastAt: last, weeks, deals: own.reduce((n, d) => n + d.n, 0), sums: own.map((d) => ({ currency: d.currency, sum: d.sum })) };
    });
  });
}

export type TimelineItem = { id: string; at: Date; kind: "call" | "meeting" | "letter" | "note" | "in" | "out" | "deal" | "task" | "start"; title: string; text: string; who: string; ref: string | null; stage?: DealStage; status?: string; /** Эту запись человек может удалить. */ own?: boolean };

/** Карточка клиента: сделки, переписки, задачи и всё общение одной лентой. */
export async function getContact(a: Auth, id: string) {
  return tenant(a.orgId, async (tx) => {
    const [c] = await tx.select().from(contacts).where(eq(contacts.id, id));
    if (!c) throw notFound("Клиент не найден");
    const own = await tx.select({ id: deals.id, title: deals.title, stage: deals.stage, amount: deals.amount, currency: deals.currency, path: deals.path, expectedAt: deals.expectedAt, owner: staff.name, createdAt: deals.createdAt, updatedAt: deals.updatedAt }).from(deals).leftJoin(staff, eq(staff.id, deals.ownerId)).where(eq(deals.contactId, id)).orderBy(desc(deals.updatedAt)).limit(50);
    const log = await tx.select().from(touches).where(eq(touches.contactId, id)).orderBy(desc(touches.at)).limit(200);
    const chats = await tx.select({ id: threads.id, name: threads.name }).from(threads).where(eq(threads.contactId, id)).limit(10);
    const talk = chats.length ? await tx.select({ id: inbox.id, threadId: inbox.threadId, direction: inbox.direction, authorName: inbox.authorName, text: inbox.text, at: inbox.createdAt }).from(inbox).where(inArray(inbox.threadId, chats.map((t) => t.id))).orderBy(desc(inbox.createdAt)).limit(100) : [];
    const jobs = await tx.select({ id: tasks.id, title: tasks.title, status: tasks.status, who: staff.name, at: tasks.createdAt, result: tasks.result }).from(tasks).innerJoin(staff, eq(staff.id, tasks.assigneeId)).where(eq(tasks.contactId, id)).orderBy(desc(tasks.createdAt)).limit(50);
    const line: TimelineItem[] = [
      { id: "start", at: c.createdAt, kind: "start", title: "Появился в базе", text: "", who: "", ref: null },
      ...log.map((t): TimelineItem => ({ id: t.id, at: t.at, kind: t.kind, title: "", text: t.text, who: t.authorName, ref: null, own: a.role !== "member" || t.authorId === a.userId })),
      ...talk.map((m): TimelineItem => ({ id: m.id, at: m.at, kind: m.direction, title: "", text: m.text, who: m.authorName, ref: m.threadId })),
      ...jobs.map((t): TimelineItem => ({ id: t.id, at: t.at, kind: "task", title: t.title, text: t.result.split("\n")[0].slice(0, 240), who: t.who, ref: t.id, status: t.status })),
      ...own.flatMap((d) => d.path.map((m, i): TimelineItem => ({ id: `${d.id}-${i}`, at: new Date(m.at), kind: "deal", title: d.title, text: "", who: "", ref: d.id, stage: m.stage }))),
    ];
    line.sort((x, y) => y.at.getTime() - x.at.getTime());
    return { id: c.id, name: c.name, company: c.company, email: c.email, phone: c.phone, notes: c.notes, nextAt: c.nextAt, createdAt: c.createdAt, deals: own.map(({ path, ...d }) => ({ ...d, since: path.at(-1)?.at ?? d.updatedAt.toISOString() })), threads: chats, line: line.slice(0, 250) };
  });
}

/** Запись о звонке, встрече или письме. Вместе с ней можно назначить следующее касание. */
export async function addTouch(a: Auth, id: string, i: z.infer<typeof touchSchema>) {
  return tenant(a.orgId, async (tx) => {
    const [c] = await tx.update(contacts).set({ updatedAt: new Date(), ...(i.nextAt === undefined ? {} : { nextAt: i.nextAt ? new Date(i.nextAt) : null }) }).where(eq(contacts.id, id)).returning({ name: contacts.name });
    if (!c) throw notFound("Клиент не найден");
    const [r] = await tx.insert(touches).values({ orgId: a.orgId, contactId: id, kind: i.kind, text: i.text, authorId: a.userId, authorName: a.userName }).returning({ id: touches.id });
    await logEvent(tx, { ...byUser(a), type: `contact.${i.kind}`, subject: `${c.name}: ${i.text.slice(0, 160)}` });
    return r;
  });
}
export async function deleteTouch(a: Auth, id: string, touchId: string) {
  await tenant(a.orgId, async (tx) => {
    const [t] = await tx.select({ authorId: touches.authorId }).from(touches).where(and(eq(touches.id, touchId), eq(touches.contactId, id)));
    if (!t) throw notFound("Запись не найдена");
    if (a.role === "member" && t.authorId !== a.userId) throw new HttpError(403, "Удалять можно только свои записи");
    await tx.delete(touches).where(eq(touches.id, touchId));
  });
}

export async function createContact(a: Auth, i: z.infer<typeof contactSchema>) {
  return tenant(a.orgId, async (tx) => {
    const [r] = await tx.insert(contacts).values({ ...i, orgId: a.orgId }).returning({ id: contacts.id });
    await logEvent(tx, { ...byUser(a), type: "contact.created", subject: i.name });
    return r;
  });
}
export async function updateContact(a: Auth, id: string, i: z.infer<typeof contactPatch>) {
  const r = await tenant(a.orgId, (tx) => tx.update(contacts).set({ ...i, nextAt: i.nextAt === undefined ? undefined : i.nextAt ? new Date(i.nextAt) : null, updatedAt: new Date() }).where(eq(contacts.id, id)).returning({ id: contacts.id }));
  if (!r.length) throw notFound("Клиент не найден");
}
export async function deleteContact(a: Auth, id: string) {
  await tenant(a.orgId, async (tx) => {
    const [r] = await tx.delete(contacts).where(eq(contacts.id, id)).returning({ name: contacts.name });
    if (!r) throw notFound("Клиент не найден");
    await logEvent(tx, { ...byUser(a), type: "contact.deleted", subject: r.name, audit: true });
  });
}

/** Отметка о переходе на этап. Повтор того же этапа её не создаёт, хранятся последние пятьдесят. */
export const addMark = (stage: DealStage) => sql<StageMark[]>`case when ${deals.stage} = ${stage} then ${deals.path} else jsonb_path_query_array(${deals.path} || ${JSON.stringify([{ stage, at: new Date().toISOString() }])}::jsonb, '$[last - 49 to last]') end`;

export async function listDeals(a: Auth) {
  return tenant(a.orgId, (tx) =>
    tx
      .select({ id: deals.id, title: deals.title, stage: deals.stage, amount: deals.amount, currency: deals.currency, path: deals.path, expectedAt: deals.expectedAt, createdAt: deals.createdAt, updatedAt: deals.updatedAt, contactId: deals.contactId, contact: contacts.name, company: contacts.company, ownerId: deals.ownerId, owner: staff.name, ownerColor: staff.color, ownerAvatar: staff.avatar })
      .from(deals).innerJoin(contacts, eq(contacts.id, deals.contactId)).leftJoin(staff, eq(staff.id, deals.ownerId))
      .where(or(sql`${deals.stage} not in ('won','lost')`, gte(deals.updatedAt, new Date(Date.now() - 60 * 864e5))))
      .orderBy(desc(deals.updatedAt)).limit(500),
  );
}
export async function createDeal(a: Auth, i: z.infer<typeof dealSchema>) {
  return tenant(a.orgId, async (tx) => {
    const [r] = await tx.insert(deals).values({ ...i, expectedAt: i.expectedAt ? new Date(i.expectedAt) : null, orgId: a.orgId, path: [{ stage: i.stage, at: new Date().toISOString() }], closedAt: i.stage === "won" || i.stage === "lost" ? new Date() : null }).returning({ id: deals.id });
    await logEvent(tx, { ...byUser(a), type: "deal.created", subject: i.title });
    return r;
  });
}
export async function updateDeal(a: Auth, id: string, p: z.infer<typeof dealPatch>) {
  await tenant(a.orgId, async (tx) => {
    const closed = p.stage === "won" || p.stage === "lost";
    const [r] = await tx.update(deals).set({ ...p, expectedAt: p.expectedAt === undefined ? undefined : p.expectedAt ? new Date(p.expectedAt) : null, updatedAt: new Date(), ...(p.stage ? { path: addMark(p.stage), closedAt: closed ? new Date() : null } : {}) }).where(eq(deals.id, id)).returning({ title: deals.title });
    if (!r) throw notFound("Сделка не найдена");
    if (p.stage) await logEvent(tx, { ...byUser(a), type: "deal.moved", subject: `${r.title}: ${DEAL_STAGES[p.stage].label}` });
  });
}
export async function deleteDeal(a: Auth, id: string) {
  await tenant(a.orgId, async (tx) => {
    const [r] = await tx.delete(deals).where(eq(deals.id, id)).returning({ title: deals.title });
    if (!r) throw notFound("Сделка не найдена");
    await logEvent(tx, { ...byUser(a), type: "deal.deleted", subject: r.title, audit: true });
  });
}
