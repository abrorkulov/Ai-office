import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { and, eq, gt, isNull, lt, ne, sql } from "drizzle-orm";
import { schema, systemDb } from "../db/client";
import { env } from "../env";
import { billingEnabled, isLive } from "../billing/polar";
import { mailEnabled } from "../mail";
import { hashToken, newToken } from "./crypto";

export type Role = "owner" | "admin" | "member";
export interface Auth {
  sessionId: string;
  userId: string;
  userName: string;
  email: string;
  orgId: string;
  orgName: string;
  demo: boolean;
  demoExpiresAt: string | null;
  role: Role;
  /** Почта подтверждена. Без настроенной отправки писем подтверждать нечем, поэтому всегда true. */
  verified: boolean;
  /** Офис открыт: тариф оплачен, компания пробная или оплата не подключена. */
  open: boolean;
  /** Компания закрыта сервисом. */
  blocked: boolean;
  /** Управляет всем сервисом: видит /admin-shtat. */
  superadmin: boolean;
  /** Этажей у компании и сколько их будет со следующего срока, если число уменьшили. */
  floors: number;
  keepFloors: number;
  /** Карточка человека в офисе. */
  staffId: string | null;
}

const DAYS = 14;
const cookieName = () => (env().prod ? "__Host-session" : "session");
const cookieOpts = () => ({ httpOnly: true, secure: env().prod, sameSite: "lax" as const, path: "/" });

/** Токен из cookie как есть, без проверки. */
export const rawToken = async () => (await cookies()).get(cookieName())?.value ?? "";

/**
 * Кто сделал запрос. Проверяется по базе каждый раз: исключённый сотрудник теряет доступ сразу.
 * cache() — не больше одного запроса к базе на один запрос клиента.
 */
export const currentAuth = cache(async (): Promise<Auth | null> => {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token || token.length > 100) return null;
  const db = await systemDb();
  const { sessions: s, users: u, memberships: m, organizations: o, subscriptions: p, staff } = schema;
  const find = () => db
    .select({ id: s.id, userId: u.id, userName: u.name, email: u.email, verifiedAt: u.emailVerifiedAt, orgId: o.id, orgName: o.name, demo: o.demoExpiresAt, role: m.role, floors: o.floors, gift: o.gift, blocked: o.blockedAt, superadmin: u.superadmin, plan: p.status, next: p.nextFloors, staffId: staff.id, seen: s.lastSeenAt })
    .from(s)
    .innerJoin(u, eq(u.id, s.userId))
    .innerJoin(o, eq(o.id, s.orgId))
    .innerJoin(m, and(eq(m.orgId, o.id), eq(m.userId, u.id)))
    .leftJoin(p, eq(p.orgId, o.id))
    .leftJoin(staff, and(eq(staff.orgId, o.id), eq(staff.userId, u.id), isNull(staff.archivedAt)))
    .where(and(eq(s.id, hashToken(token)), gt(s.expiresAt, new Date()), isNull(u.blockedAt)))
    .limit(1);
  let [r] = await find();
  if (!r && env().showcase && (await (await import("../modules/showcase")).revive(token))) [r] = await find();
  if (!r || (r.demo && r.demo < new Date())) return null;
  if (Date.now() - r.seen.getTime() > 10 * 60_000) {
    await db.update(s).set({ lastSeenAt: new Date(), expiresAt: new Date(Date.now() + DAYS * 864e5) }).where(eq(s.id, r.id));
  }
  return {
    sessionId: r.id, userId: r.userId, userName: r.userName, email: r.email, orgId: r.orgId, orgName: r.orgName,
    demo: !!r.demo, demoExpiresAt: r.demo?.toISOString() ?? null, role: r.role, verified: !!r.demo || !mailEnabled() || !!r.verifiedAt,
    open: !!r.demo || !billingEnabled() || r.gift || isLive(r.plan), blocked: !!r.blocked, superadmin: r.superadmin, floors: r.floors, keepFloors: Math.min(r.floors, r.next ?? r.floors), staffId: r.staffId,
  };
});

export async function startSession(userId: string, orgId: string, token = newToken()) {
  const db = await systemDb();
  const jar = await cookies();
  // новый вход — новый токен, прежний в этом браузере гасим (защита от фиксации сессии)
  const old = jar.get(cookieName())?.value;
  if (old) await db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(old)));
  await db.insert(schema.sessions).values({
    id: hashToken(token),
    userId,
    orgId,
    userAgent: ((await headers()).get("user-agent") ?? "").slice(0, 200),
    expiresAt: new Date(Date.now() + DAYS * 864e5),
  });
  jar.set(cookieName(), token, { ...cookieOpts(), maxAge: DAYS * 86400 });
}

export async function endSession() {
  const jar = await cookies();
  const t = jar.get(cookieName())?.value;
  if (t) await (await systemDb()).delete(schema.sessions).where(eq(schema.sessions.id, hashToken(t)));
  jar.set(cookieName(), "", { ...cookieOpts(), maxAge: 0 });
}

export async function endOtherSessions(userId: string, keepId?: string) {
  const db = await systemDb();
  await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), keepId ? ne(schema.sessions.id, keepId) : sql`true`));
}

export async function purgeSessions() {
  await (await systemDb()).delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
}
