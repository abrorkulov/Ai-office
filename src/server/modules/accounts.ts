import "server-only";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, systemDb, tenant, type Tx } from "../db/client";
import { closePlan } from "../billing";
import { env } from "../env";
import { HttpError, notFound } from "../http/route";
import { hashPassword, hashToken, newToken, verifyAgainstDummy, verifyPassword } from "../security/crypto";
import { clearLimit, limit } from "../security/rate-limit";
import { endOtherSessions, endSession, startSession, type Auth } from "../security/session";
import { absolute, letter, mailEnabled, sendMail } from "../mail";
import { checkSecondFactor } from "./twofa";
import { byUser, logEvent } from "./events";
import { sendVerification } from "./identity";
import { seedDemo } from "./demo";
import { DEMO_MS, seedIds, showcaseToken, trimDemos } from "./showcase";

const { users, organizations, memberships, sessions, invites, staff, events, passwordResets } = schema;

export const emailSchema = z.string().trim().toLowerCase().max(200).pipe(z.email("Введите корректный email"));
const COMMON = new Set(["password123", "1234567890", "qwertyuiop", "qwerty12345", "пароль12345", "demo1234demo"]);
export const passwordSchema = z
  .string()
  .min(10, "Не короче 10 символов")
  .max(200)
  .refine((p) => !COMMON.has(p.toLowerCase()) && new Set(p).size >= 5, "Слишком простой пароль");
const nameSchema = z.string().trim().min(1, "Заполните поле").max(80);

export const registerSchema = z.object({ company: nameSchema, name: nameSchema, email: emailSchema, password: passwordSchema });
export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(200), code: z.string().trim().max(20).optional(), company: nameSchema.optional() });
export const inviteSchema = z.object({ email: emailSchema, role: z.enum(["admin", "member"]) });
export const acceptSchema = z.object({ token: z.string().min(20).max(100), name: nameSchema, password: z.string().min(1).max(200) });
export const passwordChangeSchema = z.object({ current: z.string().min(1).max(200), next: passwordSchema });
export const roleSchema = z.object({ role: z.enum(["admin", "member"]) });

export async function register(i: z.infer<typeof registerSchema>) {
  // данные витрины живут в памяти: аккаунт пропал бы вместе с ней
  if (env().showcase) throw new HttpError(403, "Регистрация скоро откроется. Пока посмотрите пробный офис");
  const db = await systemDb();
  const passwordHash = await hashPassword(i.password);
  const ids = await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ email: i.email, name: i.name, passwordHash }).onConflictDoNothing().returning({ id: users.id });
    if (!u) throw new HttpError(409, "Этот email уже зарегистрирован. Войдите в аккаунт");
    return { userId: u.id, orgId: await openOrg(tx as Tx, u.id, i.name, i.company) };
  });
  await startSession(ids.userId, ids.orgId);
  // письмо не дошло — человек запросит его ещё раз со страницы подтверждения
  await sendVerification(ids.userId, i.email);
}

/** Новая компания: человек становится владельцем и получает место в офисе. */
async function openOrg(tx: Tx, userId: string, userName: string, company: string) {
  const [o] = await tx.insert(organizations).values({ name: company }).returning({ id: organizations.id });
  await tx.insert(memberships).values({ orgId: o.id, userId, role: "owner" });
  await tx.insert(staff).values({ orgId: o.id, kind: "human", userId, name: userName, title: "Director", department: "ops", avatar: "human" });
  await tx.insert(events).values({ orgId: o.id, actorType: "user", actorId: userId, actorName: userName, type: "org.created", subject: company, audit: true });
  return o.id;
}

export const orgSchema = z.object({ company: nameSchema });
const MAX_OWNED = 10;
/** Ещё одна компания того же человека. */
export async function createOrg(a: Auth, company: string) {
  if (a.demo) throw new HttpError(403, "Создайте аккаунт, чтобы открыть свою компанию");
  const db = await systemDb();
  const orgId = await db.transaction(async (tx) => {
    // строка человека блокируется: два одновременных запроса не обойдут предел
    await tx.select({ id: users.id }).from(users).where(eq(users.id, a.userId)).for("update");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(memberships).where(and(eq(memberships.userId, a.userId), eq(memberships.role, "owner")));
    if (n >= MAX_OWNED) throw new HttpError(409, `Можно владеть не больше чем ${MAX_OWNED} компаниями`);
    return openOrg(tx as Tx, a.userId, a.userName, company);
  });
  await startSession(a.userId, orgId);
}

export async function login(i: z.infer<typeof loginSchema>, ip: string) {
  const key = `login:${i.email}`;
  // лимит на аккаунт: перебор с разных IP тоже упрётся в него
  if (!(await limit(key, 10, 900)) || !(await limit(`login-ip:${ip}`, ip === "direct" ? 300 : 30, 900))) throw new HttpError(429, "Слишком много попыток. Подождите 15 минут");
  const db = await systemDb();
  const [u] = await db.select().from(users).where(eq(users.email, i.email));
  if (!u) {
    await verifyAgainstDummy(i.password);
    throw new HttpError(401, "Неверный email или пароль");
  }
  if (!(await verifyPassword(i.password, u.passwordHash))) throw new HttpError(401, "Неверный email или пароль");
  if (u.totpEnc) {
    if (!i.code) throw new HttpError(401, "Введите код из приложения", { code: ["Введите код из приложения-аутентификатора"] });
    if (!(await checkSecondFactor(u.id, i.code))) throw new HttpError(401, "Неверный код", { code: ["Неверный код. Подождите новый или введите резервный"] });
  }
  if (u.blockedAt) throw new HttpError(403, "Аккаунт закрыт. Напишите в поддержку сервиса");
  const [m] = await db.select({ orgId: memberships.orgId }).from(memberships).where(eq(memberships.userId, u.id)).orderBy(desc(memberships.createdAt)).limit(1);
  await clearLimit(key);
  if (m) return startSession(u.id, m.orgId);
  // компанию удалили или из неё убрали: аккаунт остался, и с ним можно открыть новую
  if (!i.company) throw new HttpError(409, "Назовите новую компанию", { company: ["У вас нет ни одной компании. Назовите новую или попросите приглашение"] });
  const orgId = await db.transaction((tx) => openOrg(tx as Tx, u.id, u.name, i.company!));
  await startSession(u.id, orgId);
}

/** Отдельная одноразовая компания для каждого, кто пробует демо. */
export async function startDemo() {
  if (!env().demo) throw new HttpError(404, "Демо отключено");
  const token = env().showcase ? showcaseToken() : undefined;
  const ids = await makeDemo(new Date(Date.now() + DEMO_MS), token);
  await startSession(ids.userId, ids.orgId, token);
  if (token) await trimDemos();
}

/** Витрина: та же пробная компания с уже выданным токеном (cookie гостя не меняется). */
export async function openDemo(token: string, until: Date) {
  const ids = await makeDemo(until, token);
  await (await systemDb()).insert(schema.sessions).values({ id: hashToken(token), ...ids, userAgent: "", expiresAt: until });
}

async function makeDemo(demoExpiresAt: Date, seed?: string) {
  const db = await systemDb();
  // паролем в пробную компанию не входят; в витрине не тратим на него время: «-» не подойдёт ни к чему
  const passwordHash = seed ? "-" : await hashPassword(newToken());
  const ids = await db.transaction(async (tx) => {
    if (seed) await seedIds(tx as Tx, seed);
    const [u] = await tx.insert(users).values({ email: `${newToken().slice(0, 20).toLowerCase()}@demo.invalid`, name: "Guest", passwordHash }).returning({ id: users.id });
    const [o] = await tx.insert(organizations).values({ name: "North Studio", floors: 2, demoExpiresAt }).returning({ id: organizations.id });
    await tx.insert(memberships).values({ orgId: o.id, userId: u.id, role: "owner" });
    await tx.insert(staff).values({ orgId: o.id, kind: "human", userId: u.id, name: "Guest", title: "Director", department: "ops", avatar: "human", presence: "working", lastSeenAt: new Date() });
    return { userId: u.id, orgId: o.id };
  });
  await tenant(ids.orgId, async (tx) => {
    if (seed) await seedIds(tx, `${seed}:office`);
    await seedDemo(tx, ids.orgId, ids.userId);
  });
  return ids;
}

// ───── Компания и люди ─────

export async function orgPeople(a: Auth) {
  const db = await systemDb();
  const people = await db
    .select({ userId: users.id, name: users.name, email: users.email, role: memberships.role, since: memberships.createdAt })
    .from(memberships).innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.orgId, a.orgId)).orderBy(memberships.createdAt);
  if (a.role === "member") return { people: people.map((p) => ({ ...p, email: "" })), invites: [] };
  const open = await db
    .select({ id: invites.id, email: invites.email, role: invites.role, expiresAt: invites.expiresAt })
    .from(invites).where(and(eq(invites.orgId, a.orgId), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date()))).orderBy(desc(invites.createdAt));
  return { people, invites: open };
}

export async function createInvite(a: Auth, i: z.infer<typeof inviteSchema>) {
  if (a.demo) throw new HttpError(403, "В демо-компании приглашать людей нельзя");
  if (i.role === "admin" && a.role !== "owner") throw new HttpError(403, "Администратора приглашает только владелец");
  const db = await systemDb();
  const [member] = await db.select({ id: users.id }).from(users).innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.orgId, a.orgId))).where(eq(users.email, i.email));
  if (member) throw new HttpError(409, "Этот человек уже в компании");
  const token = newToken();
  await db.transaction(async (tx) => {
    await tx.delete(invites).where(and(eq(invites.orgId, a.orgId), eq(invites.email, i.email), isNull(invites.acceptedAt)));
    await tx.insert(invites).values({ orgId: a.orgId, email: i.email, role: i.role, tokenHash: hashToken(token), createdBy: a.userId, expiresAt: new Date(Date.now() + 7 * 864e5) });
    await tx.insert(events).values({ ...byUser(a), type: "invite.created", subject: i.email, audit: true });
  });
  // токен после # не попадает в логи серверов и заголовок Referer
  const path = `/invite#${token}`;
  const emailed = mailEnabled() && (await sendMail(i.email, `Join ${a.orgName} on Shtat`, letter([`${a.userName} invites you to ${a.orgName} on Shtat.`, "The link works for 7 days. If you weren’t expecting this email, just delete it."], { label: "Accept the invitation", url: absolute(path) })));
  return { path, emailed };
}

export async function revokeInvite(a: Auth, id: string) {
  const db = await systemDb();
  const r = await db.delete(invites).where(and(eq(invites.id, id), eq(invites.orgId, a.orgId), isNull(invites.acceptedAt))).returning({ id: invites.id });
  if (!r.length) throw notFound("Приглашение не найдено");
}

async function findInvite(token: string) {
  const db = await systemDb();
  const [r] = await db
    .select({ id: invites.id, email: invites.email, role: invites.role, orgId: invites.orgId, orgName: organizations.name })
    .from(invites).innerJoin(organizations, eq(organizations.id, invites.orgId))
    .where(and(eq(invites.tokenHash, hashToken(token)), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
  if (!r) throw new HttpError(404, "Приглашение недействительно или истекло");
  return r;
}

export async function inspectInvite(token: string) {
  const i = await findInvite(token);
  const [u] = await (await systemDb()).select({ id: users.id }).from(users).where(eq(users.email, i.email));
  return { company: i.orgName, email: i.email, hasAccount: !!u };
}

export async function acceptInvite(b: z.infer<typeof acceptSchema>) {
  const i = await findInvite(b.token);
  if (!(await limit(`invite:${i.id}`, 10, 900))) throw new HttpError(429, "Слишком много попыток");
  const db = await systemDb();
  const [existing] = await db.select().from(users).where(eq(users.email, i.email));
  let passwordHash = "";
  if (existing) {
    if (!(await verifyPassword(b.password, existing.passwordHash))) throw new HttpError(401, "Неверный пароль от вашего аккаунта");
  } else {
    const p = passwordSchema.safeParse(b.password);
    if (!p.success) throw new HttpError(400, p.error.issues[0].message);
    passwordHash = await hashPassword(p.data);
  }
  const userId = await db.transaction(async (tx) => {
    // приглашение гасится условным обновлением: второй одновременный приём не пройдёт
    const [used] = await tx.update(invites).set({ acceptedAt: new Date() }).where(and(eq(invites.id, i.id), isNull(invites.acceptedAt))).returning({ id: invites.id });
    if (!used) throw new HttpError(404, "Приглашение уже использовано");
    const uid = existing?.id ?? (await tx.insert(users).values({ email: i.email, name: b.name, passwordHash }).returning({ id: users.id }))[0].id;
    await tx.insert(memberships).values({ orgId: i.orgId, userId: uid, role: i.role }).onConflictDoNothing();
    // нет свободного стола — человек всё равно в компании, просто без места в офисе
    await tx.insert(staff).values({ orgId: i.orgId, kind: "human", userId: uid, name: existing?.name ?? b.name, title: "Employee", department: "ops", avatar: "human" }).onConflictDoNothing();
    await tx.insert(events).values({ orgId: i.orgId, actorType: "user", actorId: uid, actorName: existing?.name ?? b.name, type: "member.joined", subject: "" });
    return uid;
  });
  await startSession(userId, i.orgId);
  if (!existing) await sendVerification(userId, i.email);
}

/** Имя для журнала: по записи должно быть видно, о ком она. */
async function nameOf(db: Pick<Awaited<ReturnType<typeof systemDb>>, "select">, userId: string) {
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return u?.name ?? "";
}

export async function changeRole(a: Auth, userId: string, role: "admin" | "member") {
  if (a.role !== "owner") throw new HttpError(403, "Роли меняет только владелец");
  const db = await systemDb();
  const r = await db.update(memberships).set({ role }).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, userId), sql`${memberships.role} <> 'owner'`)).returning();
  if (!r.length) throw notFound("Сотрудник не найден");
  const name = await nameOf(db, userId);
  await tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: "member.role", subject: `${name} → ${role === "admin" ? "Admin" : "Employee"}`, audit: true }));
}

/** Увольнение человека: доступ пропадает сразу на всех устройствах. */
export async function removeMember(a: Auth, userId: string) {
  if (userId === a.userId) throw new HttpError(400, "Нельзя исключить себя");
  const db = await systemDb();
  await db.transaction(async (tx) => {
    const [m] = await tx.select().from(memberships).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, userId))).for("update");
    if (!m) throw notFound("Сотрудник не найден");
    if (m.role === "owner" || (m.role === "admin" && a.role !== "owner")) throw new HttpError(403, "Недостаточно прав");
    await tx.delete(memberships).where(and(eq(memberships.orgId, a.orgId), eq(memberships.userId, userId)));
    await tx.delete(sessions).where(and(eq(sessions.userId, userId), eq(sessions.orgId, a.orgId)));
    await tx.update(staff).set({ archivedAt: new Date() }).where(and(eq(staff.orgId, a.orgId), eq(staff.userId, userId)));
    await tx.insert(events).values({ ...byUser(a), type: "member.removed", subject: await nameOf(tx, userId), audit: true });
  });
}

export async function renameOrg(a: Auth, name: string) {
  await (await systemDb()).update(organizations).set({ name }).where(eq(organizations.id, a.orgId));
  await tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: "org.renamed", subject: name, audit: true }));
}

/**
 * Ссылка для нового пароля. Только если у человека нет других компаний:
 * иначе владелец одной компании получил бы доступ к чужой.
 */
export async function createPasswordReset(a: Auth, userId: string) {
  if (a.role !== "owner") throw new HttpError(403, "Сбросить пароль может только владелец");
  if (userId === a.userId) throw new HttpError(400, "Свой пароль меняйте в профиле");
  const db = await systemDb();
  const all = await db.select().from(memberships).where(eq(memberships.userId, userId));
  if (!all.some((m) => m.orgId === a.orgId && m.role !== "owner")) throw notFound("Сотрудник не найден");
  if (all.length > 1) throw new HttpError(403, "Человек состоит и в других компаниях: сменить пароль может только он сам");
  const token = newToken();
  await db.transaction(async (tx) => {
    await tx.delete(passwordResets).where(eq(passwordResets.userId, userId));
    await tx.insert(passwordResets).values({ tokenHash: hashToken(token), userId, orgId: a.orgId, expiresAt: new Date(Date.now() + 864e5) });
    await tx.insert(events).values({ ...byUser(a), type: "member.reset", subject: await nameOf(tx, userId), audit: true });
  });
  const path = `/reset#${token}`;
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  const emailed = mailEnabled() && !!u && (await sendMail(u.email, "A new password for Shtat", letter([`${a.userName} sent you a link to set a new password.`, "The link works once, within 24 hours."], { label: "Set a password", url: absolute(path) })));
  return { path, emailed };
}

export async function resetPassword(token: string, password: string) {
  const db = await systemDb();
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const [r] = await tx.delete(passwordResets).where(and(eq(passwordResets.tokenHash, hashToken(token)), gt(passwordResets.expiresAt, new Date()))).returning();
    if (!r) throw new HttpError(404, "Ссылка недействительна или истекла");
    // за время жизни ссылки человек мог вступить в другую компанию
    const all = await tx.select().from(memberships).where(eq(memberships.userId, r.userId));
    // ссылка от сервиса (без компании) годится всегда: её выдал управляющий, подтвердив своим паролем
    if (!r.selfService && r.orgId && (all.length !== 1 || all[0].orgId !== r.orgId)) throw new HttpError(404, "Ссылка недействительна или истекла");
    // ссылка из письма доказывает и то, что почта его
    await tx.update(users).set({ passwordHash, ...(r.selfService ? { emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` } : {}) }).where(eq(users.id, r.userId));
    await tx.delete(sessions).where(eq(sessions.userId, r.userId));
  });
}

export const forgotSchema = z.object({ email: z.email().max(200).transform((e) => e.toLowerCase()) });

/**
 * «Забыли пароль»: ссылка уходит на почту. Ответ одинаковый, есть аккаунт или нет,
 * чтобы по нему нельзя было узнать, кто зарегистрирован.
 */
export async function requestPasswordReset(email: string) {
  if (!mailEnabled()) throw new HttpError(503, "Восстановление по почте не настроено. Попросите владельца компании выдать ссылку");
  if (!(await limit(`forgot:${email}`, 3, 3600))) return;
  const db = await systemDb();
  const [u] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email));
  if (!u) return;
  const [m] = await db.select({ orgId: memberships.orgId }).from(memberships).where(eq(memberships.userId, u.id)).limit(1);
  const token = newToken();
  await db.transaction(async (tx) => {
    await tx.delete(passwordResets).where(eq(passwordResets.userId, u.id));
    await tx.insert(passwordResets).values({ tokenHash: hashToken(token), userId: u.id, orgId: m?.orgId ?? null, selfService: true, expiresAt: new Date(Date.now() + 3600_000) });
  });
  await sendMail(u.email, "Reset your password", letter(["Someone, probably you, asked to change the password on Shtat.", "The link works for an hour. If it wasn’t you, do nothing: your password stays the same."], { label: "Set a new password", url: absolute(`/reset#${token}`) }));
}

/** Удаление компании со всеми данными. Требует пароль: чужая открытая вкладка этого не сделает. */
export const deleteOrgSchema = z.object({ password: z.string().min(1).max(200), account: z.boolean().default(false) });
/** Компания исчезает насовсем. account — вместе с ней и аккаунт, если это была последняя компания человека. */
export async function deleteOrg(a: Auth, { password, account }: z.infer<typeof deleteOrgSchema>) {
  if (a.demo) throw new HttpError(403, "Пробная компания удалится сама");
  if (!(await limit(`del:${a.userId}`, 5, 900))) throw new HttpError(429, "Слишком много попыток");
  const db = await systemDb();
  const [u] = await db.select().from(users).where(eq(users.id, a.userId));
  if (!(await verifyPassword(password, u.passwordHash))) throw new HttpError(400, "Неверный пароль");
  await closePlan(a.orgId);
  const next = await db.transaction(async (tx) => {
    await tx.delete(organizations).where(eq(organizations.id, a.orgId));
    const [other] = await tx.select({ orgId: memberships.orgId }).from(memberships).where(eq(memberships.userId, a.userId)).limit(1);
    if (!other && account) await tx.delete(users).where(eq(users.id, a.userId));
    return other?.orgId;
  });
  if (next) await startSession(a.userId, next);
  else await endSession();
  return { next: next ? "/app" : "/" };
}

// ───── Ссылка для команды ─────

export const joinLinkSchema = z.object({ domain: z.string().trim().toLowerCase().max(100).regex(/^$|^([a-z0-9-]+\.)+[a-z]{2,}$/, "Домен вида company.ru").default("") });
export const joinSchema = z.object({ token: z.string().min(20).max(100), name: nameSchema, email: emailSchema, password: z.string().min(1).max(200), title: z.string().trim().max(80).default("Employee") });

/** Одна многоразовая ссылка: по ней коллега сам создаёт аккаунт. */
export async function createJoinLink(a: Auth, i: z.infer<typeof joinLinkSchema>) {
  if (a.demo) throw new HttpError(403, "В демо-компании ссылка недоступна");
  const token = newToken();
  await (await systemDb()).update(organizations).set({ joinTokenHash: hashToken(token), joinDomain: i.domain || null }).where(eq(organizations.id, a.orgId));
  await tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: "join.created", subject: i.domain ? `@${i.domain}` : "", audit: true }));
  return { path: `/join#${token}` };
}
export async function disableJoinLink(a: Auth) {
  await (await systemDb()).update(organizations).set({ joinTokenHash: null, joinDomain: null }).where(eq(organizations.id, a.orgId));
  await tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: "join.disabled", subject: "", audit: true }));
}
export async function joinLinkState(a: Auth) {
  const [o] = await (await systemDb()).select({ on: organizations.joinTokenHash, domain: organizations.joinDomain }).from(organizations).where(eq(organizations.id, a.orgId));
  return { enabled: !!o?.on, domain: o?.domain ?? null };
}

async function findJoin(token: string) {
  const [o] = await (await systemDb()).select({ id: organizations.id, name: organizations.name, domain: organizations.joinDomain }).from(organizations).where(eq(organizations.joinTokenHash, hashToken(token)));
  if (!o) throw new HttpError(404, "Ссылка недействительна. Попросите новую у руководителя");
  return o;
}
export async function inspectJoin(token: string) {
  const o = await findJoin(token);
  return { company: o.name, domain: o.domain };
}

export async function acceptJoin(b: z.infer<typeof joinSchema>, ip: string) {
  if (!(await limit(`join-ip:${ip}`, ip === "direct" ? 100 : 10, 3600))) throw new HttpError(429, "Слишком много попыток. Подождите час");
  const o = await findJoin(b.token);
  if (o.domain && !b.email.endsWith(`@${o.domain}`)) throw new HttpError(403, `Нужен рабочий адрес @${o.domain}`);
  const db = await systemDb();
  const [existing] = await db.select().from(users).where(eq(users.email, b.email));
  let passwordHash = "";
  if (existing) {
    // чужой аккаунт по одной ссылке не присвоить: нужен его пароль
    if (!(await verifyPassword(b.password, existing.passwordHash))) throw new HttpError(401, "У этого email уже есть аккаунт. Введите его пароль");
  } else {
    const p = passwordSchema.safeParse(b.password);
    if (!p.success) throw new HttpError(400, p.error.issues[0].message);
    passwordHash = await hashPassword(p.data);
  }
  const userId = await db.transaction(async (tx) => {
    const uid = existing?.id ?? (await tx.insert(users).values({ email: b.email, name: b.name, passwordHash }).returning({ id: users.id }))[0].id;
    const [m] = await tx.insert(memberships).values({ orgId: o.id, userId: uid, role: "member" }).onConflictDoNothing().returning();
    if (!m) throw new HttpError(409, "Вы уже в этой компании. Просто войдите");
    await tx.insert(staff).values({ orgId: o.id, kind: "human", userId: uid, name: existing?.name ?? b.name, title: b.title || "Employee", department: "ops", avatar: "human" });
    await tx.insert(events).values({ orgId: o.id, actorType: "user", actorId: uid, actorName: existing?.name ?? b.name, type: "member.joined", subject: "" });
    return uid;
  });
  await startSession(userId, o.id);
  if (!existing) await sendVerification(userId, b.email);
}

// ───── Мой аккаунт ─────

export async function myOrgs(a: Auth) {
  return (await systemDb()).select({ id: organizations.id, name: organizations.name, role: memberships.role }).from(memberships).innerJoin(organizations, eq(organizations.id, memberships.orgId)).where(eq(memberships.userId, a.userId));
}

export async function switchOrg(a: Auth, orgId: string) {
  const list = await myOrgs(a);
  if (!list.some((o) => o.id === orgId)) throw notFound("Компания не найдена");
  await startSession(a.userId, orgId);
}

export async function changePassword(a: Auth, i: z.infer<typeof passwordChangeSchema>) {
  if (!(await limit(`pwd:${a.userId}`, 8, 900))) throw new HttpError(429, "Слишком много попыток");
  const db = await systemDb();
  const [u] = await db.select().from(users).where(eq(users.id, a.userId));
  if (!(await verifyPassword(i.current, u.passwordHash))) throw new HttpError(400, "Текущий пароль неверный");
  await db.update(users).set({ passwordHash: await hashPassword(i.next) }).where(eq(users.id, a.userId));
  await endOtherSessions(a.userId, a.sessionId);
}

export async function mySessions(a: Auth) {
  const rows = await (await systemDb()).select().from(sessions).where(and(eq(sessions.userId, a.userId), gt(sessions.expiresAt, new Date()))).orderBy(desc(sessions.lastSeenAt));
  return rows.map((s) => ({ current: s.id === a.sessionId, userAgent: s.userAgent, lastSeenAt: s.lastSeenAt, createdAt: s.createdAt }));
}
