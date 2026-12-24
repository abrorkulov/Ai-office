import "server-only";
import { desc } from "drizzle-orm";
import { schema, tenant, type Tx } from "../db/client";
import type { Auth } from "../security/session";

type NewEvent = Omit<typeof schema.events.$inferInsert, "id" | "createdAt">;

export async function logEvent(tx: Tx, e: NewEvent) {
  await tx.insert(schema.events).values({ ...e, subject: e.subject.slice(0, 300) });
}

export const byUser = (a: Auth) => ({ orgId: a.orgId, actorType: "user" as const, actorId: a.userId, actorName: a.userName });

export async function auditLog(a: Auth) {
  const { events } = schema;
  return tenant(a.orgId, (tx) => tx.select({ id: events.id, actorName: events.actorName, type: events.type, subject: events.subject, taskId: events.taskId, at: events.createdAt }).from(events).orderBy(desc(events.createdAt)).limit(200));
}
