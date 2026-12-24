import "server-only";
import { headers } from "next/headers";
import { eq, notInArray, sql } from "drizzle-orm";
import { schema, systemDb, type Tx } from "../db/client";
import { logError } from "../log";
import { hashToken, newToken } from "../security/crypto";
import { limit } from "../security/rate-limit";

/**
 * Витрина: сайт без базы, который можно показать по ссылке (SHOWCASE=true, без DATABASE_URL).
 * У каждого гостя пробная компания в памяти сервера. Хостинг может ответить с другой, ещё пустой машины,
 * поэтому компания собирается заново из самого токена: те же номера записей, тот же срок.
 * Изменения гостя при этом теряются. Настоящей регистрации в этом режиме нет.
 */
export const DEMO_MS = 6 * 3600_000;
const KEEP = 40;
const g = globalThis as unknown as { __revive?: Map<string, Promise<boolean>> };

export const showcaseToken = () => `${Date.now().toString(36)}.${newToken()}`;
/** Когда закончится пробная компания с таким токеном; null — токен чужой или устарел. */
export function expiryOf(token: string): Date | null {
  const m = /^([0-9a-z]{8,9})\.[\w-]{43}$/.exec(token);
  const born = m ? parseInt(m[1], 36) : NaN, now = Date.now();
  return born <= now + 60_000 && born > now - DEMO_MS ? new Date(born + DEMO_MS) : null;
}

/** Номера записей внутри транзакции считаются из токена (см. IDS в db/client.ts). */
export const seedIds = (tx: Tx, seed: string) => tx.execute(sql`select set_config('app.seed', ${hashToken(seed)}, true), set_config('app.seed_n', '0', true)`);

/** Память не бесконечна: остаются последние пробные компании. */
export async function trimDemos() {
  const db = await systemDb(), { organizations, users, memberships } = schema;
  await db.delete(organizations).where(notInArray(organizations.id, db.select({ id: organizations.id }).from(organizations).orderBy(sql`${organizations.createdAt} desc`).limit(KEEP)));
  await db.delete(users).where(sql`not exists (select 1 from ${memberships} m where m.user_id = ${users.id})`);
}

/** Собирает компанию гостя на машине, которая его ещё не видела. */
export async function revive(token: string): Promise<boolean> {
  const until = expiryOf(token);
  if (!until) return false;
  const jobs = (g.__revive ??= new Map());
  const running = jobs.get(token);
  if (running) return running;
  const job = (async () => {
    const h = await headers(), ip = h.get("x-vercel-forwarded-for") ?? "direct";
    if (!(await limit(`revive:${ip}`, 60, 3600))) return false;
    const { openDemo } = await import("./accounts");
    await openDemo(token, until);
    return true;
  })().catch(async (e) => {
    // соседний запрос успел раньше
    const [s] = await (await systemDb()).select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.id, hashToken(token)));
    if (!s) logError("showcase", e);
    return !!s;
  });
  jobs.set(token, job);
  try {
    return await job;
  } finally {
    jobs.delete(token);
  }
}
