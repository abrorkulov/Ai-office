import "server-only";
import { and, desc, eq, gte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { schema, tenant } from "../db/client";
import { notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { runs, staff, connections } = schema;

// ───── Расходы ИИ ─────

export const budgetSchema = z.object({ usd: z.number().min(1).max(1_000_000).nullable() });

/** Бюджет и сколько потрачено с начала месяца. */
export async function budget(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const [b] = await tx.select({ cap: schema.orgSettings.monthlyBudgetMicros }).from(schema.orgSettings);
    const [{ spent }] = await tx.select({ spent: sql<number>`coalesce(sum(${runs.costMicros}), 0)::bigint`.mapWith(Number) }).from(runs).where(gte(runs.createdAt, sql`date_trunc('month', now())`));
    return { capMicros: b?.cap ?? null, spentMicros: spent };
  });
}

export async function setBudget(a: Auth, usd: number | null) {
  await tenant(a.orgId, async (tx) => {
    const cap = usd === null ? null : Math.round(usd * 1e6);
    await tx.insert(schema.orgSettings).values({ orgId: a.orgId, monthlyBudgetMicros: cap }).onConflictDoUpdate({ target: schema.orgSettings.orgId, set: { monthlyBudgetMicros: cap, updatedAt: new Date() } });
    await logEvent(tx, { ...byUser(a), type: "budget.set", subject: usd === null ? "∞" : `$${usd}`, audit: true });
  });
}

export const usageQuery = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d)).default(30) });

export async function usage(a: Auth, days: number) {
  return tenant(a.orgId, async (tx) => {
    const from = new Date(Date.now() - days * 864e5);
    const n = sql<number>`count(*)::int`;
    const tin = sql<number>`coalesce(sum(${runs.tokensIn}), 0)::bigint`.mapWith(Number);
    const tout = sql<number>`coalesce(sum(${runs.tokensOut}), 0)::bigint`.mapWith(Number);
    const cost = sql<number>`coalesce(sum(${runs.costMicros}), 0)::bigint`.mapWith(Number);
    const byStaff = await tx
      .select({ staffId: runs.staffId, name: staff.name, title: staff.title, color: staff.color, avatar: staff.avatar, model: staff.model, runs: n, failed: sql<number>`(count(*) filter (where ${runs.status} = 'failed'))::int`, tokensIn: tin, tokensOut: tout, cost, limit: staff.dailyRunLimit })
      .from(runs).innerJoin(staff, eq(staff.id, runs.staffId))
      .where(gte(runs.createdAt, from)).groupBy(runs.staffId, staff.name, staff.title, staff.color, staff.avatar, staff.model, staff.dailyRunLimit)
      .orderBy(desc(cost), desc(n));
    const byDay = await tx
      .select({ day: sql<string>`to_char(date_trunc('day', ${runs.createdAt}), 'YYYY-MM-DD')`, runs: n, tokens: sql<number>`coalesce(sum(${runs.tokensIn} + ${runs.tokensOut}), 0)::bigint`.mapWith(Number), cost })
      .from(runs).where(gte(runs.createdAt, from)).groupBy(sql`1`).orderBy(sql`1`);
    const byModel = await tx
      .select({ model: runs.model, runs: n, tokensIn: tin, tokensOut: tout, cost })
      .from(runs).where(and(gte(runs.createdAt, from), ne(runs.model, ""))).groupBy(runs.model).orderBy(desc(cost));
    const [priced] = await tx.select({ n }).from(connections).where(sql`${connections.priceIn} is not null and ${connections.priceOut} is not null`);
    return { days, byStaff, byDay, byModel, priced: priced.n > 0 };
  });
}

export const priceSchema = z.object({ priceIn: z.number().min(0).max(10_000).nullable(), priceOut: z.number().min(0).max(10_000).nullable() });
export async function setPrices(a: Auth, id: string, p: z.infer<typeof priceSchema>) {
  await tenant(a.orgId, async (tx) => {
    const [c] = await tx.update(connections).set(p).where(eq(connections.id, id)).returning({ label: connections.label });
    if (!c) throw notFound("Подключение не найдено");
    await logEvent(tx, { ...byUser(a), type: "connection.prices", subject: c.label, audit: true });
  });
}
