import "server-only";
import { desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { MAX_FLOORS } from "@/shared/plan";
import { closePlan, crew, least } from "../billing";
import { billingEnabled, isLive } from "../billing/polar";
import { schema, systemDb, tenant } from "../db/client";
import { env } from "../env";
import { HttpError, notFound } from "../http/route";
import { mailEnabled } from "../mail";
import { hashToken, newToken } from "../security/crypto";
import type { Auth } from "../security/session";
import { logEvent } from "./events";
import { checkPassword } from "./identity";

const { users, organizations, sessions, passwordResets, adminLog } = schema;

/**
 * Управление всем сервисом. Доступ проверяет route({ admin: true }).
 * Управляющий видит счёт: сколько людей, ИИ, задач, денег и какие сбои. Содержимое компаний (клиенты, переписка,
 * документы, ключи) сюда не попадает.
 */

type Row = Record<string, unknown>;
async function all<T extends Row>(q: SQL): Promise<T[]> {
  return ((await (await systemDb()).execute(q)) as unknown as { rows: T[] }).rows;
}
const LIVE_PLAN = sql`('active', 'trialing', 'past_due')`;
/** Время из простого запроса приходит то строкой, то датой: отдаём одинаково. */
const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());

export async function adminOverview(a: Auth) {
  const [[me], [n], days, faults] = await Promise.all([
    all<{ guarded: boolean }>(sql`select totp_enc is not null as guarded from users where id = ${a.userId}::uuid`),
    all<{ orgs: number; fresh: number; shut: number; demos: number; people: number; today: number; ai: number; tasks: number; runs: number; failed: number; queued: number; oldest: number | null; cost: number; paid: number; monthly: number }>(sql`
      with real as (select id, created_at, blocked_at from organizations where demo_expires_at is null),
      work as (select r.status, r.cost_micros, r.created_at from runs r join real on real.id = r.org_id where r.created_at > now() - interval '30 days')
      select
        (select count(*) from real)::int as orgs,
        (select count(*) from real where created_at > now() - interval '7 days')::int as fresh,
        (select count(*) from real where blocked_at is not null)::int as shut,
        (select count(*) from organizations where demo_expires_at > now())::int as demos,
        (select count(*) from users where email not like '%@demo.invalid')::int as people,
        (select count(distinct s.user_id) from sessions s join real on real.id = s.org_id where s.last_seen_at > now() - interval '1 day')::int as today,
        (select count(*) from staff join real on real.id = staff.org_id where kind = 'ai' and archived_at is null)::int as ai,
        (select count(*) from tasks join real on real.id = tasks.org_id where tasks.created_at > now() - interval '30 days')::int as tasks,
        (select count(*) from work)::int as runs,
        (select count(*) from work where status = 'failed')::int as failed,
        (select count(*) from runs where status = 'queued')::int as queued,
        (select extract(epoch from now() - min(created_at)) from runs where status = 'queued' and (not_before is null or not_before < now()))::float8 as oldest,
        (select coalesce(sum(cost_micros), 0) from work)::float8 as cost,
        (select count(*) from subscriptions where status in ${LIVE_PLAN})::int as paid,
        (select coalesce(sum(case when every = 'year' then amount / 12.0 else amount end), 0) from subscriptions where status in ${LIVE_PLAN})::float8 as monthly`),
    all<{ day: string; orgs: number; runs: number; cost: number }>(sql`
      select to_char(d, 'YYYY-MM-DD') as day,
        (select count(*) from organizations o where o.demo_expires_at is null and o.created_at >= d and o.created_at < d + interval '1 day')::int as orgs,
        count(r.id)::int as runs, coalesce(sum(r.cost_micros), 0)::float8 as cost
      from generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') d
      left join (runs r join organizations o on o.id = r.org_id and o.demo_expires_at is null) on r.created_at >= d and r.created_at < d + interval '1 day'
      group by d order by d`),
    all<{ error: string; n: number; orgs: number; last: unknown }>(sql`
      select left(r.error, 300) as error, count(*)::int as n, count(distinct r.org_id)::int as orgs, max(coalesce(r.finished_at, r.created_at)) as last
      from runs r join organizations o on o.id = r.org_id and o.demo_expires_at is null
      where r.status = 'failed' and r.error <> '' and r.created_at > now() - interval '7 days'
      group by 1 order by 2 desc limit 8`),
  ]);
  return {
    ...n, guarded: me.guarded, days, faults: faults.map((f) => ({ ...f, last: iso(f.last)! })),
    service: { mail: mailEnabled(), billing: billingEnabled(), demo: env().demo, cron: !!env().CRON_SECRET, version: (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7) },
  };
}

type OrgRow = { id: string; name: string; floors: number; gift: boolean; status: string | null; owner: string | null; email: string | null; people: number; ai: number; tasks: number; cost: number; createdAt: string; blockedAt: string | null; demoUntil: string | null; seenAt: string | null };
/** Одна строка о компании: только счёт, без содержимого. */
async function orgRows(where: SQL, limit = 100): Promise<OrgRow[]> {
  const rows = await all<OrgRow & Row>(sql`
    select o.id, o.name, o.floors, o.gift, o.created_at as "createdAt", o.blocked_at as "blockedAt", o.demo_expires_at as "demoUntil", p.status, own.name as owner, own.email,
      (select count(*) from memberships m where m.org_id = o.id)::int as people,
      (select count(*) from staff s where s.org_id = o.id and s.kind = 'ai' and s.archived_at is null)::int as ai,
      (select count(*) from tasks t where t.org_id = o.id and t.created_at > now() - interval '30 days')::int as tasks,
      (select coalesce(sum(r.cost_micros), 0) from runs r where r.org_id = o.id and r.created_at > now() - interval '30 days')::float8 as cost,
      (select max(greatest(s.last_seen_at, s.created_at)) from sessions s where s.org_id = o.id) as "seenAt"
    from organizations o
    left join subscriptions p on p.org_id = o.id
    left join lateral (select u.name, u.email from memberships m join users u on u.id = m.user_id where m.org_id = o.id and m.role = 'owner' limit 1) own on true
    where ${where} order by o.created_at desc limit ${limit}`);
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)!, blockedAt: iso(r.blockedAt), demoUntil: iso(r.demoUntil), seenAt: iso(r.seenAt) }));
}

export const orgsQuery = z.object({ q: z.string().trim().max(100).default(""), kind: z.enum(["all", "paid", "gift", "blocked", "demo"]).default("all") });
export async function adminOrgs(i: z.infer<typeof orgsQuery>) {
  const kind = {
    all: sql`o.demo_expires_at is null`, paid: sql`p.status in ${LIVE_PLAN}`, gift: sql`o.gift`, blocked: sql`o.blocked_at is not null`, demo: sql`o.demo_expires_at is not null`,
  }[i.kind];
  return orgRows(i.q ? sql`${kind} and (position(lower(${i.q}::text) in lower(o.name)) > 0 or position(lower(${i.q}::text) in lower(coalesce(own.email, ''))) > 0)` : kind);
}

export async function adminOrg(id: string) {
  const [org] = await orgRows(sql`o.id = ${id}::uuid`, 1);
  if (!org) throw notFound("Компания не найдена");
  const [people, models, [size], faults, used] = await Promise.all([
    all<{ id: string; name: string; email: string; role: "owner" | "admin" | "member" }>(sql`
      select u.id, u.name, u.email, m.role from memberships m join users u on u.id = m.user_id where m.org_id = ${id}::uuid order by m.role = 'owner' desc, m.role = 'admin' desc, u.name limit 200`),
    all<{ provider: "anthropic" | "openai" | "gemini" | "compatible"; model: string }>(sql`select provider, default_model as model from connections where org_id = ${id}::uuid order by created_at`),
    all<{ docs: number; clients: number; deals: number; telegram: boolean }>(sql`
      select (select count(*) from docs where org_id = ${id}::uuid)::int as docs, (select count(*) from contacts where org_id = ${id}::uuid)::int as clients,
        (select count(*) from deals where org_id = ${id}::uuid)::int as deals, exists (select 1 from channels where org_id = ${id}::uuid and enabled) as telegram`),
    all<{ error: string; at: unknown }>(sql`select left(error, 300) as error, coalesce(finished_at, created_at) as at from runs where org_id = ${id}::uuid and status = 'failed' and error <> '' order by created_at desc limit 5`),
    crew(id),
  ]);
  return { ...org, ...size, live: isLive(org.status), least: least(used), members: people, models, faults: faults.map((f) => ({ error: f.error, at: iso(f.at)! })) };
}

/** Запись о действии управляющего; в журнал самой компании попадает отдельной строкой. */
async function note(a: Auth, action: string, subject: string) {
  await (await systemDb()).insert(adminLog).values({ actorId: a.userId, actorName: a.userName, action, subject });
}

export const orgPatch = z.object({ blocked: z.boolean(), gift: z.boolean(), floors: z.number().int().min(1).max(MAX_FLOORS) }).partial().strict();
export async function setOrg(a: Auth, id: string, i: z.infer<typeof orgPatch>) {
  const [o] = await orgRows(sql`o.id = ${id}::uuid`, 1);
  if (!o) throw notFound("Компания не найдена");
  if (o.demoUntil) throw new HttpError(409, "Пробная компания удалится сама");
  if (i.blocked && id === a.orgId) throw new HttpError(409, "Вы сейчас в этой компании. Закрыть её изнутри нельзя");
  if (i.floors !== undefined) {
    if (billingEnabled() && isLive(o.status)) throw new HttpError(409, "Число этажей ставит подписка");
    const min = least(await crew(id));
    if (i.floors < min) throw new HttpError(409, `Для нанятых ИИ-сотрудников нужно этажей: ${min}`);
  }
  const db = await systemDb(), done: [string, string][] = [];
  if (i.blocked !== undefined && i.blocked !== !!o.blockedAt) done.push([i.blocked ? "org.blocked" : "org.unblocked", ""]);
  if (i.gift !== undefined && i.gift !== o.gift) done.push([i.gift ? "org.gift" : "org.ungift", ""]);
  if (i.floors !== undefined && i.floors !== o.floors) done.push(["org.floors", `${o.floors} → ${i.floors}`]);
  if (!done.length) return;
  await db.update(organizations).set({
    ...(i.blocked === undefined ? {} : { blockedAt: i.blocked ? new Date() : null }), ...(i.gift === undefined ? {} : { gift: i.gift }), ...(i.floors === undefined ? {} : { floors: i.floors }),
  }).where(eq(organizations.id, id));
  for (const [action, what] of done) {
    await note(a, action, what ? `${o.name}, ${what}` : o.name);
    // компания видит решение сервиса у себя в журнале
    await tenant(id, (tx) => logEvent(tx, { orgId: id, actorType: "system", actorName: "Shtat", type: action.replace("org.", "service."), subject: what, audit: true }));
  }
}

export const orgRemove = z.object({ name: z.string().trim().max(80), password: z.string().min(1).max(200) });
export async function removeOrg(a: Auth, id: string, i: z.infer<typeof orgRemove>) {
  const db = await systemDb();
  const [o] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, id));
  if (!o) throw notFound("Компания не найдена");
  if (id === a.orgId) throw new HttpError(409, "Вы сейчас в этой компании. Удалите её в её настройках");
  if (i.name !== o.name.trim()) throw new HttpError(400, "Название не совпадает", { name: ["Название не совпадает"] });
  await checkPassword(a, i.password);
  await closePlan(id);
  await db.delete(organizations).where(eq(organizations.id, id));
  await note(a, "org.deleted", o.name);
}

export const usersQuery = z.object({ q: z.string().trim().max(100).default(""), kind: z.enum(["all", "admins", "blocked"]).default("all") });
export async function adminUsers(a: Auth, i: z.infer<typeof usersQuery>) {
  const kind = { all: sql`true`, admins: sql`u.superadmin`, blocked: sql`u.blocked_at is not null` }[i.kind];
  const rows = await all<{ id: string; name: string; email: string; superadmin: boolean; twofa: boolean; verified: boolean; createdAt: unknown; blockedAt: unknown; seenAt: unknown; devices: number; orgs: { id: string; name: string; role: "owner" | "admin" | "member" }[] | null }>(sql`
    select u.id, u.name, u.email, u.superadmin, u.totp_enc is not null as twofa, u.email_verified_at is not null as verified, u.created_at as "createdAt", u.blocked_at as "blockedAt",
      (select max(greatest(s.last_seen_at, s.created_at)) from sessions s where s.user_id = u.id) as "seenAt",
      (select count(*) from sessions s where s.user_id = u.id and s.expires_at > now())::int as devices,
      (select json_agg(json_build_object('id', o.id, 'name', o.name, 'role', m.role) order by m.created_at) from memberships m join organizations o on o.id = m.org_id where m.user_id = u.id) as orgs
    from users u
    where u.email not like '%@demo.invalid' and ${kind} ${i.q ? sql`and (position(lower(${i.q}::text) in lower(u.name)) > 0 or position(lower(${i.q}::text) in u.email) > 0)` : sql``}
    order by u.created_at desc limit 100`);
  return rows.map((r) => ({ ...r, me: r.id === a.userId, orgs: r.orgs ?? [], createdAt: iso(r.createdAt)!, blockedAt: iso(r.blockedAt), seenAt: iso(r.seenAt) }));
}

/** Человек, над которым работают. Себя изменить нельзя: иначе сервис может остаться без управляющего. */
async function other(a: Auth, id: string) {
  if (id === a.userId) throw new HttpError(409, "Свой аккаунт меняйте в его настройках");
  const [u] = await (await systemDb()).select({ id: users.id, name: users.name, email: users.email, superadmin: users.superadmin }).from(users).where(eq(users.id, id));
  if (!u || u.email.endsWith("@demo.invalid")) throw notFound("Аккаунт не найден");
  return u;
}

export const userPatch = z.object({ blocked: z.boolean(), superadmin: z.boolean(), twofa: z.literal(false), password: z.string().min(1).max(200) }).partial().strict();
export async function setUser(a: Auth, id: string, i: z.infer<typeof userPatch>) {
  const u = await other(a, id);
  // права, вход без кода и всё, что касается другого управляющего, подтверждаются паролем
  if (i.superadmin !== undefined || i.twofa === false || u.superadmin) {
    if (!i.password) throw new HttpError(400, "Подтвердите паролем", { password: ["Подтвердите паролем"] });
    await checkPassword(a, i.password);
  }
  const db = await systemDb();
  await db.transaction(async (tx) => {
    const say = (action: string) => tx.insert(adminLog).values({ actorId: a.userId, actorName: a.userName, action, subject: u.name });
    if (i.blocked !== undefined) {
      await tx.update(users).set({ blockedAt: i.blocked ? new Date() : null, ...(i.blocked ? { superadmin: false } : {}) }).where(eq(users.id, id));
      if (i.blocked) await tx.delete(sessions).where(eq(sessions.userId, id));
      await say(i.blocked ? "user.blocked" : "user.unblocked");
    }
    if (i.superadmin !== undefined && !i.blocked) {
      await tx.update(users).set({ superadmin: i.superadmin }).where(eq(users.id, id));
      await say(i.superadmin ? "user.promoted" : "user.demoted");
    }
    if (i.twofa === false) {
      await tx.update(users).set({ totpEnc: null, totpPendingEnc: null, recoveryHashes: [] }).where(eq(users.id, id));
      await say("user.2fa");
    }
  });
}

/** Закончить все сеансы человека: украденный ноутбук, чужой вход. */
export async function signOutUser(a: Auth, id: string) {
  const u = await other(a, id);
  await (await systemDb()).delete(sessions).where(eq(sessions.userId, id));
  await note(a, "user.signout", u.name);
}

export const withPassword = z.object({ password: z.string().min(1).max(200) });
/** Ссылка для нового пароля: действует сутки, один раз. Передаёт её человеку сам управляющий. */
export async function resetUser(a: Auth, id: string, password: string) {
  const u = await other(a, id);
  await checkPassword(a, password);
  const token = newToken(), db = await systemDb();
  await db.transaction(async (tx) => {
    await tx.delete(passwordResets).where(eq(passwordResets.userId, id));
    await tx.insert(passwordResets).values({ tokenHash: hashToken(token), userId: id, orgId: null, expiresAt: new Date(Date.now() + 864e5) });
  });
  await note(a, "user.reset", u.name);
  return { path: `/reset#${token}` };
}

export async function adminJournal() {
  return (await systemDb()).select({ id: adminLog.id, actorName: adminLog.actorName, action: adminLog.action, subject: adminLog.subject, at: adminLog.createdAt }).from(adminLog).orderBy(desc(adminLog.createdAt)).limit(300);
}
