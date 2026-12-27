import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, tenant, type Tx } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { docs, docVersions, tasks, staff } = schema;

// ───── Документы: материалы людей и результаты задач ─────
// Документы людей ИИ читает инструментом search_docs, но не меняет. Результаты задач он видит после того, как человек их принял.

export const docSchema = z.object({
  title: z.string().trim().min(1, "Введите название").max(160),
  folder: z.string().trim().max(60).default(""),
  body: z.string().max(60_000, "Документ длиннее 60 000 символов").default(""),
  pinned: z.boolean().default(false),
});
// Без .default(): в Zod 4 значения по умолчанию подставляются и в .partial(), правка одного поля стёрла бы остальные
export const docPatch = z.object({ title: docSchema.shape.title, folder: z.string().trim().max(60), body: z.string().max(60_000, "Документ длиннее 60 000 символов"), pinned: z.boolean() }).partial().strict();

const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Кусок текста вокруг первого совпадения: чтобы в списке и у ИИ было видно, почему документ найден. */
export function snippet(body: string, q: string, size = 220) {
  const flat = body.replace(/\s+/g, " ").trim();
  if (!q) return flat.slice(0, size);
  const at = flat.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return flat.slice(0, size);
  const from = Math.max(0, at - Math.floor(size / 3));
  return (from > 0 ? "…" : "") + flat.slice(from, from + size) + (from + size < flat.length ? "…" : "");
}

/** Поиск для людей и для ИИ. Совпадение в названии важнее совпадения в тексте, закреплённые выше. */
export async function findDocs(tx: Tx, q: string, limit: number, forAi = false) {
  const words = q.trim().split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
  const accepted = forAi ? or(isNull(docs.taskId), sql`exists (select 1 from ${tasks} t where t.id = ${docs.taskId} and t.status = 'done')`) : undefined;
  const match = words.length ? and(...words.map((w) => or(ilike(docs.title, like(w)), ilike(docs.body, like(w)), ilike(docs.folder, like(w))))) : undefined;
  // без слов поиска сортируем только по закреплению и свежести: константа в ORDER BY означала бы номер столбца
  const titleHit = words.length ? [desc(sql<number>`(${sql.join(words.map((w) => sql`(${docs.title} ilike ${like(w)})::int`), sql` + `)})`)] : [];
  return tx
    .select({ id: docs.id, title: docs.title, folder: docs.folder, body: docs.body, pinned: docs.pinned, kind: docs.kind, staffId: docs.staffId, taskId: docs.taskId, authorName: docs.authorName, updatedAt: docs.updatedAt })
    .from(docs)
    .where(and(match, accepted))
    .orderBy(desc(docs.pinned), ...titleHit, desc(docs.updatedAt))
    .limit(limit);
}

export async function listDocs(a: Auth, q: string) {
  const first = q.trim().split(/\s+/)[0] ?? "";
  return tenant(a.orgId, async (tx) => {
    const rows = await findDocs(tx, q, 300);
    const people = await tx.select({ id: staff.id, color: staff.color, avatar: staff.avatar }).from(staff);
    const jobs = await tx.select({ id: tasks.id, number: tasks.number, status: tasks.status }).from(tasks).innerJoin(docs, eq(docs.taskId, tasks.id));
    return rows.map(({ body, staffId, taskId, ...d }) => {
      const s = people.find((x) => x.id === staffId), t = jobs.find((x) => x.id === taskId);
      return { ...d, size: body.length, head: body.slice(0, 900), snippet: snippet(body, first), ai: !!staffId, color: s?.color ?? null, avatar: s?.avatar ?? null, number: t?.number ?? null, accepted: !t || t.status === "done" };
    });
  });
}

export async function getDoc(a: Auth, id: string) {
  const [r] = await tenant(a.orgId, (tx) => tx.select({ d: docs, color: staff.color, avatar: staff.avatar, number: tasks.number, task: tasks.title, status: tasks.status }).from(docs).leftJoin(staff, eq(staff.id, docs.staffId)).leftJoin(tasks, eq(tasks.id, docs.taskId)).where(eq(docs.id, id)));
  const d = r?.d;
  if (!d) throw notFound("Документ не найден");
  return { id: d.id, title: d.title, folder: d.folder, body: d.body, pinned: d.pinned, authorName: d.authorName, editedBy: d.editedBy, ai: !!d.staffId, updatedAt: d.updatedAt, createdAt: d.createdAt, mine: d.authorId === a.userId, kind: d.kind, task: d.taskId && r.number ? { id: d.taskId, number: r.number, title: r.task!, accepted: r.status === "done", color: r.color, avatar: r.avatar } : null };
}

export async function createDoc(a: Auth, i: z.infer<typeof docSchema>) {
  if (a.role === "member" && i.pinned) throw new HttpError(403, "Закреплять документы может администратор");
  return tenant(a.orgId, async (tx) => {
    const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(docs);
    if (n.n >= 500) throw new HttpError(409, "Уже 500 документов. Удалите устаревшие");
    const [r] = await tx.insert(docs).values({ ...i, orgId: a.orgId, authorId: a.userId, authorName: a.userName }).returning({ id: docs.id });
    await logEvent(tx, { ...byUser(a), type: "doc.created", subject: i.title });
    return r;
  });
}

const MAX_VERSIONS = 30;
type DocState = Pick<typeof docs.$inferSelect, "id" | "orgId" | "title" | "body" | "authorName" | "editedBy" | "staffId" | "updatedAt">;
/** Откладывает текущий текст в историю. Вызывается под блокировкой строки документа, до замены. */
export async function keepVersion(tx: Tx, d: DocState) {
  if (!d.body.trim()) return;
  await tx.insert(docVersions).values({ orgId: d.orgId, docId: d.id, title: d.title, body: d.body, authorName: d.editedBy || d.authorName, byAi: !!d.staffId && !d.editedBy, at: d.updatedAt });
  const old = tx.select({ id: docVersions.id }).from(docVersions).where(eq(docVersions.docId, d.id)).orderBy(desc(docVersions.savedAt), desc(docVersions.at)).offset(MAX_VERSIONS);
  await tx.delete(docVersions).where(inArray(docVersions.id, old));
}

export async function listVersions(a: Auth, id: string) {
  return tenant(a.orgId, async (tx) => {
    const [d] = await tx.select({ id: docs.id }).from(docs).where(eq(docs.id, id));
    if (!d) throw notFound("Документ не найден");
    return tx.select({ id: docVersions.id, title: docVersions.title, body: docVersions.body, authorName: docVersions.authorName, byAi: docVersions.byAi, at: docVersions.at }).from(docVersions).where(eq(docVersions.docId, id)).orderBy(asc(docVersions.savedAt), asc(docVersions.at));
  });
}
export const restoreSchema = z.object({ versionId: z.uuid() });
/** Возврат к прежнему тексту. Текущий при этом тоже уходит в историю, ничего не теряется. */
export async function restoreVersion(a: Auth, id: string, versionId: string) {
  const [v] = await tenant(a.orgId, (tx) => tx.select({ title: docVersions.title, body: docVersions.body }).from(docVersions).where(and(eq(docVersions.id, versionId), eq(docVersions.docId, id))));
  if (!v) throw notFound("Версия не найдена");
  await updateDoc(a, id, v);
}

/** Править может автор, владелец и администраторы. Закреплять — только администраторы. */
export async function updateDoc(a: Auth, id: string, i: z.infer<typeof docPatch>) {
  await tenant(a.orgId, async (tx) => {
    const [d] = await tx.select().from(docs).where(eq(docs.id, id)).for("update");
    if (!d) throw notFound("Документ не найден");
    if (a.role === "member" && d.authorId && d.authorId !== a.userId) throw new HttpError(403, "Можно править только свои документы");
    if (a.role === "member" && i.pinned !== undefined) throw new HttpError(403, "Закреплять документы может администратор");
    const text = (i.body !== undefined && i.body !== d.body) || (i.title !== undefined && i.title !== d.title);
    if (text) await keepVersion(tx, d);
    // правка человека закрепляет документ за ним: повторная работа его не заменит
    await tx.update(docs).set({ ...i, ...(d.authorId ? {} : { authorId: a.userId }), ...(text ? { editedBy: a.userName } : {}), updatedAt: new Date() }).where(eq(docs.id, id));
    await logEvent(tx, { ...byUser(a), type: "doc.edited", subject: i.title ?? d.title });
  });
}

export async function deleteDoc(a: Auth, id: string) {
  await tenant(a.orgId, async (tx) => {
    const [d] = await tx.select({ authorId: docs.authorId }).from(docs).where(eq(docs.id, id));
    if (!d) throw notFound("Документ не найден");
    if (a.role === "member" && d.authorId !== a.userId) throw new HttpError(403, "Удалять можно только свои документы");
    const [r] = await tx.delete(docs).where(eq(docs.id, id)).returning({ title: docs.title });
    await logEvent(tx, { ...byUser(a), type: "doc.deleted", subject: r.title, audit: true });
  });
}
