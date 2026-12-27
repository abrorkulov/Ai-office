import "server-only";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { assertSafeUrl, BlockedUrlError } from "../security/safe-fetch";
import { schema, tenant } from "../db/client";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { monitors, checks, staff } = schema;

// ───── Мониторинг ─────

export const monitorSchema = z.object({ staffId: z.uuid(), name: z.string().trim().min(1, "Введите название").max(80), url: z.string().trim().min(4).max(500), everyMin: z.number().int().min(1).max(1440) });

export async function listMonitors(a: Auth, staffId?: string) {
  return tenant(a.orgId, async (tx) => {
    const list = await tx.select().from(monitors).where(staffId ? eq(monitors.staffId, staffId) : undefined).orderBy(monitors.createdAt).limit(50);
    if (!list.length) return [];
    const since = new Date(Date.now() - 864e5);
    const ids = list.map((m) => m.id);
    const agg = await tx
      .select({ monitorId: checks.monitorId, total: sql<number>`count(*)::int`, ok: sql<number>`(count(*) filter (where ${checks.ok}))::int`, avg: sql<number | null>`round(avg(${checks.latencyMs}) filter (where ${checks.ok}))::int`, last: sql<string>`max(${checks.at})` })
      .from(checks).where(and(inArray(checks.monitorId, ids), gte(checks.at, since))).groupBy(checks.monitorId);
    const series = await tx
      .select({ monitorId: checks.monitorId, hour: sql<string>`to_char(date_trunc('hour', ${checks.at}), 'YYYY-MM-DD"T"HH24:00:00"Z"')`, ms: sql<number | null>`round(avg(${checks.latencyMs}) filter (where ${checks.ok}))::int`, bad: sql<number>`(count(*) filter (where not ${checks.ok}))::int` })
      .from(checks).where(and(inArray(checks.monitorId, ids), gte(checks.at, since))).groupBy(checks.monitorId, sql`2`).orderBy(sql`2`);
    return list.map((m) => {
      const g = agg.find((x) => x.monitorId === m.id);
      return { id: m.id, name: m.name, url: m.url, everyMin: m.everyMin, enabled: m.enabled, state: m.state, total: g?.total ?? 0, ok: g?.ok ?? 0, avgMs: g?.avg ?? null, lastAt: g?.last ? new Date(g.last).toISOString() : null, hours: series.filter((s) => s.monitorId === m.id).map(({ hour, ms, bad }) => ({ hour, ms, bad })) };
    });
  });
}
export async function createMonitor(a: Auth, i: z.infer<typeof monitorSchema>) {
  if (a.demo) throw new HttpError(403, "В демо внешние проверки отключены");
  let url: string;
  try {
    url = assertSafeUrl(/^https?:\/\//i.test(i.url) ? i.url : `https://${i.url}`).toString();
  } catch (e) {
    throw new HttpError(400, e instanceof BlockedUrlError ? e.message : "Неверный адрес");
  }
  return tenant(a.orgId, async (tx) => {
    const [s] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.id, i.staffId), eq(staff.kind, "ai"), isNull(staff.archivedAt)));
    if (!s) throw new HttpError(400, "Выберите ИИ-сотрудника");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(monitors);
    if (n >= 50) throw new HttpError(409, "Не больше 50 сайтов");
    const [r] = await tx.insert(monitors).values({ ...i, url, orgId: a.orgId }).returning({ id: monitors.id });
    await logEvent(tx, { ...byUser(a), type: "monitor.created", subject: i.name, staffId: i.staffId });
    return r;
  });
}
export async function deleteMonitor(a: Auth, id: string) {
  const r = await tenant(a.orgId, (tx) => tx.delete(monitors).where(eq(monitors.id, id)).returning({ id: monitors.id }));
  if (!r.length) throw notFound("Сайт не найден");
}
