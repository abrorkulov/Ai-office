import "server-only";
import { and, eq, isNull, lt, lte, sql } from "drizzle-orm";
import { officeOpen, reconcile } from "../billing";
import { schema, systemDb, tenant } from "../db/client";
import { logEvent } from "../modules/events";
import { purgeLimits } from "../security/rate-limit";
import { safeFetch } from "../security/safe-fetch";
import { purgeSessions } from "../security/session";
import { claimRun, processRun } from "./runner";
import { sendOutbox } from "../modules/inbox";
import { mailWaiting } from "../modules/nudge-mail";
import { runDue } from "../modules/schedule";
import { logError } from "../log";

const { monitors, checks, organizations } = schema;

/**
 * Разбирает очередь работ. Несколько серверов могут делать это одновременно.
 * Пока не прошло forMs, освободившаяся дорожка сразу берёт следующую работу; без forMs — ровно по одной.
 */
export async function drainRuns(lanes = 4, forMs = 0) {
  const stopAt = Date.now() + forMs;
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      do {
        const r = await claimRun();
        if (!r) return;
        await processRun(r.orgId, r.id);
      } while (Date.now() < stopAt);
    }),
  );
  // одобренные ответы клиентам уходят сразу после работы
  await sendOutbox().catch((e) => logError("outbox", e));
}

async function runChecks() {
  const db = await systemDb();
  const due = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ m: monitors })
      .from(monitors)
      .innerJoin(organizations, eq(organizations.id, monitors.orgId))
      .where(and(eq(monitors.enabled, true), lte(monitors.nextCheckAt, new Date()), isNull(organizations.demoExpiresAt), officeOpen(monitors.orgId)))
      .limit(30)
      .for("update", { skipLocked: true, of: monitors });
    for (const { m } of rows) await tx.update(monitors).set({ nextCheckAt: new Date(Date.now() + m.everyMin * 60_000) }).where(eq(monitors.id, m.id));
    return rows.map((r) => r.m);
  });
  await Promise.all(due.map(checkOne));
}

async function checkOne(m: typeof monitors.$inferSelect) {
  let ok = false, status: number | null = null, latencyMs: number | null = null, error = "";
  try {
    const r = await safeFetch(m.url, { timeoutMs: 10_000, maxBytes: 16 * 1024 });
    status = r.status;
    latencyMs = r.ms;
    ok = r.status < 400;
    if (!ok) error = `HTTP ${r.status}`;
  } catch (e) {
    const code = (e as { code?: string }).code;
    error = code === "ENOTFOUND" ? "Domain not found" : code === "ECONNREFUSED" ? "Connection refused" : /CERT|SSL|TLS/.test(code ?? "") ? "Certificate problem" : (e as Error).name === "TimeoutError" ? "No reply in 10 seconds" : "Site unavailable";
  }
  await tenant(m.orgId, async (tx) => {
    await tx.insert(checks).values({ orgId: m.orgId, monitorId: m.id, ok, status, latencyMs, error });
    const failures = ok ? 0 : m.failures + 1;
    // одна неудача бывает случайной: сбоем считаем две подряд
    const state = ok ? "up" : failures >= 2 ? "down" : m.state;
    await tx.update(monitors).set({ failures, state }).where(eq(monitors.id, m.id));
    if (state !== m.state && (state === "down" || m.state === "down")) {
      await logEvent(tx, { orgId: m.orgId, actorType: "system", actorName: "Monitoring", type: state === "down" ? "monitor.down" : "monitor.up", subject: state === "down" ? `${m.name}: ${error}` : m.name, staffId: m.staffId });
    }
  });
}

let lastMail = 0;
/** Письма ждут минуту: чаще проверять незачем. */
async function remind() {
  if (Date.now() - lastMail < 60_000) return;
  lastMail = Date.now();
  await mailWaiting();
}

let lastPurge = 0;
async function housekeeping() {
  if (Date.now() - lastPurge < 3600_000) return;
  lastPurge = Date.now();
  const db = await systemDb();
  await purgeSessions();
  await purgeLimits();
  await db.delete(checks).where(lt(checks.at, new Date(Date.now() - 90 * 864e5)));
  await db.delete(schema.emailTokens).where(lt(schema.emailTokens.expiresAt, new Date()));
  await db.delete(schema.passwordResets).where(lt(schema.passwordResets.expiresAt, new Date()));
  // демо-компании вместе со всеми данными и демо-пользователями
  const dead = await db.delete(organizations).where(lt(organizations.demoExpiresAt, new Date())).returning({ id: organizations.id });
  if (dead.length) await db.delete(schema.users).where(sql`${schema.users.email} like '%@demo.invalid' and not exists (select 1 from ${schema.memberships} m where m.user_id = ${schema.users.id})`);
}

/** Расписание, проверки сайтов и уборка. Ошибка одной части не мешает остальным. */
async function chores() {
  const parts = await Promise.allSettled([runDue(), runChecks(), remind(), reconcile(), housekeeping()]);
  parts.forEach((p) => p.status === "rejected" && logError("worker", p.reason));
}

/** Один проход фоновых задач. */
export async function tick(forMs = 0) {
  await chores();
  await drainRuns(4, forMs);
}

const g = globalThis as unknown as { __worker?: boolean };
/** Постоянный обработчик для Railway и локальной разработки. */
export function startWorker() {
  if (g.__worker) return;
  g.__worker = true;
  // очередь и расписание крутятся отдельно: долгая работа не задерживает запуски по расписанию
  const every = (ms: number, job: () => Promise<void>) => {
    const next = () => void job().catch((e) => logError("worker", e)).finally(() => setTimeout(next, ms).unref());
    setTimeout(next, 2_000).unref();
  };
  every(10_000, chores);
  every(3_000, () => drainRuns(4, 60_000));
}

let lastNudge = 0;
/**
 * Проход от открытой страницы, не чаще раза в 20 секунд на сервер. Там, где нет постоянного процесса
 * (Vercel), расписание и очередь двигаются, пока приложение открыто хотя бы у кого-то.
 */
export async function nudge() {
  if (g.__worker || Date.now() - lastNudge < 20_000) return;
  lastNudge = Date.now();
  await tick(60_000);
}
