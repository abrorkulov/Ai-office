import "server-only";
import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { afterTransfer } from "../billing";
import { schema, systemDb } from "../db/client";
import { HttpError, notFound } from "../http/route";
import { absolute, letter, mailEnabled, sendMail } from "../mail";
import { hashToken, newToken, verifyPassword } from "../security/crypto";
import { limit } from "../security/rate-limit";
import { endSession, startSession, type Auth } from "../security/session";
import { byUser } from "./events";

const { users, memberships, sessions, staff, events, emailTokens, organizations } = schema;

// ───── Кто этот человек: почта, имя, владение и уход ─────

export const profileSchema = z.object({ name: z.string().trim().min(1, "Заполните поле").max(80).optional(), notifyEmail: z.boolean().optional() }).strict();
export const emailChangeSchema = z.object({ email: z.string().trim().toLowerCase().max(200).pipe(z.email("Введите корректный email")), password: z.string().min(1).max(200) });
export const transferSchema = z.object({ userId: z.uuid(), password: z.string().min(1).max(200) });
export const passwordOnly = z.object({ password: z.string().min(1).max(200) });

export async function checkPassword(a: Auth, password: string) {
  if (!(await limit(`pwd:${a.userId}`, 8, 900))) throw new HttpError(429, "Слишком много попыток");
  const [u] = await (await systemDb()).select({ hash: users.passwordHash }).from(users).where(eq(users.id, a.userId));
  if (!u || !(await verifyPassword(password, u.hash))) throw new HttpError(400, "Неверный пароль");
}

async function issue(userId: string, kind: "verify" | "change", email: string, hours: number) {
  const db = await systemDb(), token = newToken();
  await db.transaction(async (tx) => {
    // работает только последняя ссылка каждого вида
    await tx.delete(emailTokens).where(and(eq(emailTokens.userId, userId), eq(emailTokens.kind, kind)));
    await tx.insert(emailTokens).values({ tokenHash: hashToken(token), userId, kind, email, expiresAt: new Date(Date.now() + hours * 3600_000) });
  });
  return absolute(`/confirm#${token}`);
}

/** Письмо «подтвердите почту». false — почта не настроена, лимит исчерпан или сервис не принял письмо. */
export async function sendVerification(userId: string, email: string): Promise<boolean> {
  if (!mailEnabled() || !(await limit(`verify:${userId}`, 5, 3600))) return false;
  const url = await issue(userId, "verify", email, 48);
  return sendMail(email, "Confirm your email", letter(["Welcome to Shtat. Confirm that this address is yours, and the office opens.", "The link works for two days. If you didn’t sign up, just delete this email."], { label: "Confirm email", url }));
}

export async function resendVerification(a: Auth) {
  if (a.verified) return { sent: false };
  if (!(await sendVerification(a.userId, a.email))) throw new HttpError(503, "Письмо не отправилось. Попробуйте позже");
  return { sent: true };
}

/** Переход по ссылке из письма. Вход для этого не нужен: письмо часто открывают на телефоне. */
export async function confirmEmail(token: string) {
  const db = await systemDb();
  const bad = () => new HttpError(404, "Ссылка недействительна или истекла");
  const done = await db.transaction(async (tx) => {
    const [r] = await tx.delete(emailTokens).where(and(eq(emailTokens.tokenHash, hashToken(token)), gt(emailTokens.expiresAt, new Date()))).returning();
    if (!r) throw bad();
    const [u] = await tx.select({ email: users.email }).from(users).where(eq(users.id, r.userId)).for("update");
    if (r.kind === "verify") {
      // почту успели сменить: старая ссылка новую не подтверждает
      if (u.email !== r.email) throw bad();
      await tx.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, r.userId));
      return { kind: r.kind, was: u.email, email: r.email };
    }
    const [taken] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, r.email), ne(users.id, r.userId)));
    if (taken) throw new HttpError(409, "Этот email уже занят");
    await tx.update(users).set({ email: r.email, emailVerifiedAt: new Date() }).where(eq(users.id, r.userId));
    return { kind: r.kind, was: u.email, email: r.email };
  });
  // прежний адрес узнаёт о смене: если это был чужой человек, владелец успеет вмешаться
  if (done.kind === "change") await sendMail(done.was, "Your sign-in email has changed", letter([`You now sign in to Shtat with ${done.email}.`, "If it wasn’t you, set a new password right away and write to support."], { label: "Open Shtat", url: absolute("/forgot") }));
  return { kind: done.kind, email: done.email };
}

export async function requestEmailChange(a: Auth, i: z.infer<typeof emailChangeSchema>) {
  if (a.demo) throw new HttpError(403, "В пробной компании почты нет");
  await checkPassword(a, i.password);
  if (i.email === a.email) throw new HttpError(400, "Это ваш нынешний адрес");
  const db = await systemDb();
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, i.email));
  if (taken) throw new HttpError(409, "Этот email уже занят");
  if (!mailEnabled()) {
    await db.update(users).set({ email: i.email }).where(eq(users.id, a.userId));
    return { sent: false };
  }
  if (!(await limit(`mail-change:${a.userId}`, 5, 3600))) throw new HttpError(429, "Слишком много попыток. Подождите час");
  const url = await issue(a.userId, "change", i.email, 24);
  if (!(await sendMail(i.email, "Confirm your new email", letter(["Confirm this address, and you will sign in to Shtat with it.", "The link works for a day. If you didn’t ask for this, just delete the email."], { label: "Use this email", url })))) throw new HttpError(503, "Письмо не отправилось. Попробуйте позже");
  return { sent: true };
}

export async function updateProfile(a: Auth, i: z.infer<typeof profileSchema>) {
  const db = await systemDb();
  await db.transaction(async (tx) => {
    if (i.name) {
      await tx.update(users).set({ name: i.name }).where(eq(users.id, a.userId));
      await tx.update(staff).set({ name: i.name }).where(and(eq(staff.userId, a.userId), isNull(staff.archivedAt)));
    }
    if (i.notifyEmail !== undefined) await tx.update(memberships).set({ notifyEmail: i.notifyEmail }).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, a.userId)));
  });
}

export async function myProfile(a: Auth) {
  const [m] = await (await systemDb()).select({ notifyEmail: memberships.notifyEmail }).from(memberships).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, a.userId)));
  return { notifyEmail: m?.notifyEmail ?? true, mail: mailEnabled() };
}

/** Передать компанию другому человеку. Прежний владелец остаётся администратором. */
export async function transferOrg(a: Auth, i: z.infer<typeof transferSchema>) {
  if (a.demo) throw new HttpError(403, "Недоступно в пробной компании");
  if (i.userId === a.userId) throw new HttpError(400, "Вы и так владелец");
  await checkPassword(a, i.password);
  const db = await systemDb();
  await db.transaction(async (tx) => {
    // обе строки под блокировкой: у компании всегда ровно один владелец
    const rows = await tx.select().from(memberships).where(eq(memberships.orgId, a.orgId)).orderBy(memberships.userId).for("update");
    const me = rows.find((m) => m.userId === a.userId), next = rows.find((m) => m.userId === i.userId);
    if (me?.role !== "owner") throw new HttpError(403, "Недостаточно прав");
    if (!next) throw notFound("Сотрудник не найден");
    const [u] = await tx.select({ name: users.name, ok: users.emailVerifiedAt }).from(users).where(eq(users.id, i.userId));
    if (mailEnabled() && !u.ok) throw new HttpError(409, "Этот человек ещё не подтвердил почту");
    await tx.update(memberships).set({ role: "admin" }).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, a.userId)));
    await tx.update(memberships).set({ role: "owner" }).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, i.userId)));
    await tx.insert(events).values({ ...byUser(a), type: "org.transferred", subject: u.name, audit: true });
  });
  await afterTransfer(a.orgId);
}

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof systemDb>>["transaction"]>[0]>[0];
/** Карточка уходит из офиса, работа и документы остаются компании. */
async function part(tx: Tx, orgId: string, userId: string, name: string) {
  await tx.delete(memberships).where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)));
  await tx.delete(sessions).where(and(eq(sessions.orgId, orgId), eq(sessions.userId, userId)));
  await tx.update(staff).set({ archivedAt: new Date() }).where(and(eq(staff.orgId, orgId), eq(staff.userId, userId), isNull(staff.archivedAt)));
  await tx.insert(events).values({ orgId, actorType: "user", actorId: userId, actorName: name, type: "member.left", subject: "", audit: true });
}

/** Уйти из компании самому. Владелец сначала передаёт её. */
export async function leaveOrg(a: Auth) {
  if (a.demo) throw new HttpError(403, "Недоступно в пробной компании");
  const db = await systemDb();
  const next = await db.transaction(async (tx) => {
    const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, a.userId))).for("update");
    if (!m || m.role === "owner") throw new HttpError(409, "Владелец сначала передаёт компанию другому человеку");
    await part(tx, a.orgId, a.userId, a.userName);
    const [other] = await tx.select({ orgId: memberships.orgId }).from(memberships).where(eq(memberships.userId, a.userId)).limit(1);
    return other?.orgId ?? null;
  });
  if (next) await startSession(a.userId, next);
  else await endSession();
  return { next: next ? "/app" : "/login" };
}

/** Удалить аккаунт насовсем. Компании, которыми человек владеет, сначала передаются или удаляются. */
export async function deleteAccount(a: Auth, password: string) {
  if (a.demo) throw new HttpError(403, "Пробная компания удалится сама");
  await checkPassword(a, password);
  const db = await systemDb();
  await db.transaction(async (tx) => {
    const mine = await tx.select({ orgId: memberships.orgId, role: memberships.role, name: organizations.name }).from(memberships).innerJoin(organizations, eq(organizations.id, memberships.orgId)).where(eq(memberships.userId, a.userId)).for("update", { of: memberships });
    const own = mine.find((m) => m.role === "owner");
    if (own) throw new HttpError(409, `Вы владеете компанией «${own.name}». Передайте её или удалите`);
    for (const m of mine) await part(tx, m.orgId, a.userId, a.userName);
    await tx.delete(users).where(eq(users.id, a.userId));
  });
  await endSession();
}
