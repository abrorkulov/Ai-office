import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { FLOORS, MAX_FLOORS, type Floor } from "@/shared/catalog";
import { schema, tenant, type Tx } from "../db/client";
import { HttpError } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { floors, staff } = schema;

// Этажи компании. Первые два есть всегда: 1 — кабинеты ИИ, 2 — открытое пространство разработки.
// Дополнительные — копии одной из двух планировок (layout), их добавляет администратор.

export type FloorInfo = { n: number; layout: Floor };
type Q = Pick<Tx, "select">;

export async function orgFloors(tx: Q, orgId: string): Promise<FloorInfo[]> {
  const extra = await tx.select({ n: floors.n, layout: floors.layout }).from(floors).where(eq(floors.orgId, orgId)).orderBy(floors.n);
  return [{ n: 1, layout: 1 }, { n: 2, layout: 2 }, ...extra.map((r) => ({ n: r.n, layout: r.layout as Floor }))];
}

export async function layoutOfFloor(tx: Q, orgId: string, n: number): Promise<Floor | null> {
  return (await orgFloors(tx, orgId)).find((f) => f.n === n)?.layout ?? null;
}

/** Первое свободное место на конкретном этаже. Вызывать под блокировкой seatLock. */
export async function freeSeat(tx: Q, orgId: string, floor: number, layout: Floor): Promise<number | null> {
  const taken = await tx.select({ seat: staff.seat }).from(staff).where(and(eq(staff.orgId, orgId), eq(staff.floor, floor), isNull(staff.archivedAt)));
  const set = new Set(taken.map((t) => t.seat));
  for (let i = 0; i < FLOORS[layout].seats; i++) if (!set.has(i)) return i;
  return null;
}

/** Первое свободное место на любом этаже нужной планировки, снизу вверх. */
export async function freePlace(tx: Q, orgId: string, layout: Floor): Promise<{ floor: number; seat: number } | null> {
  for (const f of await orgFloors(tx, orgId)) {
    if (f.layout !== layout) continue;
    const seat = await freeSeat(tx, orgId, f.n, layout);
    if (seat !== null) return { floor: f.n, seat };
  }
  return null;
}

export async function listFloors(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const list = await orgFloors(tx, a.orgId);
    const counts = await tx.select({ floor: staff.floor, n: sql<number>`count(*)::int` }).from(staff).where(and(isNull(staff.archivedAt), sql`${staff.seat} is not null`)).groupBy(staff.floor);
    const by = new Map(counts.map((c) => [c.floor, c.n]));
    return list.map((f) => ({ ...f, seats: FLOORS[f.layout].seats, taken: by.get(f.n) ?? 0 }));
  });
}

export const addFloorSchema = z.object({ layout: z.union([z.literal(1), z.literal(2)]) });

/** Новый этаж сверху. Не больше MAX_FLOORS. */
export async function addFloor(a: Auth, layout: Floor) {
  return tenant(a.orgId, async (tx) => {
    // два одновременных добавления не получат один номер: первичный ключ (org, n) + блокировка
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`floors:${a.orgId}`}))`);
    const list = await orgFloors(tx, a.orgId);
    if (list.length >= MAX_FLOORS) throw new HttpError(409, `В здании уже ${MAX_FLOORS} этажей`);
    const n = Math.max(...list.map((f) => f.n)) + 1;
    await tx.insert(floors).values({ orgId: a.orgId, n, layout });
    await logEvent(tx, { ...byUser(a), type: "floor.added", subject: `${n} этаж — ${FLOORS[layout].title}` });
    return { n, layout };
  });
}

/** Убрать можно только верхний пустой дополнительный этаж: нумерация остаётся сплошной. */
export async function removeFloor(a: Auth, n: number) {
  await tenant(a.orgId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`floors:${a.orgId}`}))`);
    const list = await orgFloors(tx, a.orgId);
    const top = list[list.length - 1];
    if (n <= 2 || top.n !== n) throw new HttpError(409, "Убрать можно только верхний дополнительный этаж");
    const [busy] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.floor, n), isNull(staff.archivedAt))).limit(1);
    if (busy) throw new HttpError(409, "На этаже есть сотрудники: сначала переведите их");
    await tx.delete(floors).where(eq(floors.n, n));
    await logEvent(tx, { ...byUser(a), type: "floor.removed", subject: `${n} этаж` });
  });
}
