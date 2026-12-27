import "server-only";
import { and, eq, inArray, isNull, lt, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { z } from "zod";
import { DESKS, MAX_FLOORS } from "@/shared/plan";
import { schema, systemDb, tenant, type Tx } from "../db/client";
import { HttpError } from "../http/route";
import { logError } from "../log";
import { byUser, logEvent } from "../modules/events";
import type { Auth } from "../security/session";
import { billingEnabled, changeUnits, getCheckout, getSubscription, isLive, keepUnits, LIVE, openCheckout, openPortal, PolarError, revoke, setEnding, type PolarSubscription } from "./polar";

const { subscriptions, organizations, memberships, users, staff } = schema;

/** Условие для фоновых задач: у компании открыт офис. */
export const officeOpen = (orgId: AnyColumn | SQL) =>
  billingEnabled()
    ? sql`exists (select 1 from organizations office where office.id = ${orgId} and office.blocked_at is null and (office.gift or office.demo_expires_at is not null or exists (select 1 from subscriptions paid where paid.org_id = office.id and paid.status in ('active', 'trialing', 'past_due'))))`
    : sql`exists (select 1 from organizations office where office.id = ${orgId} and office.blocked_at is null)`;

/** Ошибку платёжного сервиса человек видит понятной фразой, подробности остаются в журнале сервера. */
async function ask<T>(job: Promise<T>): Promise<T> {
  try { return await job; } catch (e) {
    if (!(e instanceof PolarError)) throw e;
    if (e.status === 402) throw new HttpError(409, "Банк не принял платёж. Проверьте карту в разделе счетов");
    logError("billing", e);
    if (e.status === 409) throw new HttpError(409, "Прошлое изменение ещё проводится. Попробуйте через минуту");
    throw new HttpError(502, "Платёжный сервис не ответил. Попробуйте ещё раз");
  }
}

/**
 * Записать состояние подписки. События приходят не по порядку и повторяются, поэтому сюда попадает
 * только свежий ответ Polar, а не тело вебхука. Действующая подписка у компании одна: лишние
 * и те, за которыми уже нет компании, прекращаются, чтобы никто не платил зря.
 */
export async function apply(s: PolarSubscription) {
  const orgId = z.uuid().safeParse(s.metadata.org_id).data, userId = z.uuid().safeParse(s.metadata.user_id).data;
  if (!orgId) return; // подписка не наша
  const db = await systemDb(), live = isLive(s.status), startedAt = s.started_at ?? s.created_at;
  const extra: string[] = [];
  let quit = false;
  await db.transaction(async (tx) => {
    const [org] = await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, orgId)).for("update");
    if (!org) { if (live) extra.push(s.id); return; }
    const [cur] = await tx.select().from(subscriptions).where(eq(subscriptions.orgId, orgId));
    if (cur && cur.id !== s.id) {
      const wins = live && (!isLive(cur.status) || startedAt > cur.startedAt);
      if (!wins) { if (live) extra.push(s.id); return; }
      if (isLive(cur.status)) extra.push(cur.id);
    }
    const [payer] = userId ? await tx.select({ id: users.id, role: memberships.role }).from(users).leftJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.orgId, orgId))).where(eq(users.id, userId)) : [];
    const floors = Math.min(MAX_FLOORS, s.units ?? 1), row = {
      id: s.id, customerId: s.customer_id, payerId: payer?.id ?? null, status: s.status, every: s.recurring_interval === "year" ? ("year" as const) : ("month" as const),
      floors, nextFloors: s.pending_update?.units ?? null, amount: s.amount, periodEnd: s.current_period_end, ending: s.cancel_at_period_end, startedAt, checkedAt: new Date(),
    };
    await tx.insert(subscriptions).values({ orgId, ...row }).onConflictDoUpdate({ target: subscriptions.orgId, set: row });
    if (live) await tx.update(organizations).set({ floors }).where(eq(organizations.id, orgId));
    const was = isLive(cur?.status);
    if (was !== live) await logEvent(tx as Tx, { orgId, actorType: "system", actorName: "Billing", type: live ? "plan.started" : "plan.ended", subject: "", audit: true });
    // компанию передали: прежний владелец больше за неё не платит
    quit = live && !s.cancel_at_period_end && payer?.role !== "owner";
  });
  for (const x of extra) await revoke(x);
  if (quit) await apply({ ...(await setEnding(s.id, true)), cancel_at_period_end: true });
}
export async function refresh(id: string) {
  try { await apply(await getSubscription(id)); }
  catch (e) { if (!(e instanceof PolarError && e.status === 404)) throw e; }
}

/** Страховка от потерянных вебхуков: раз в сутки каждая подписка, а после конца срока — раз в час. */
export async function reconcile(now = Date.now()) {
  if (!billingEnabled()) return;
  const db = await systemDb();
  const due = await db.transaction(async (tx) => {
    const rows = await tx.select({ id: subscriptions.id }).from(subscriptions)
      .where(and(inArray(subscriptions.status, [...LIVE, "paused", "unpaid", "incomplete"]), or(lt(subscriptions.checkedAt, new Date(now - 864e5)), and(lt(subscriptions.periodEnd, new Date(now)), lt(subscriptions.checkedAt, new Date(now - 3600_000))))))
      .limit(10).for("update", { skipLocked: true });
    // отметка до запроса: недоступный сервис не получит запрос на каждом проходе
    for (const r of rows) await tx.update(subscriptions).set({ checkedAt: new Date(now) }).where(eq(subscriptions.id, r.id));
    return rows;
  });
  for (const r of due) await refresh(r.id).catch((e) => logError("billing", e, { subscription: r.id }));
}

const current = async (orgId: string) => (await (await systemDb()).select().from(subscriptions).where(eq(subscriptions.orgId, orgId)))[0];
export const crew = (orgId: string) => tenant(orgId, async (tx) => (await tx.select({ n: sql<number>`count(*)::int` }).from(staff).where(and(eq(staff.kind, "ai"), isNull(staff.archivedAt))))[0].n);
/** Меньше этажей, чем нужно нынешним ИИ, взять нельзя. */
export const least = (n: number) => Math.max(1, Math.ceil(n / DESKS));

export async function planOf(a: Auth) {
  const [s, used] = await Promise.all([current(a.orgId), crew(a.orgId)]);
  const [payer] = s?.payerId ? await (await systemDb()).select({ name: users.name }).from(users).where(eq(users.id, s.payerId)) : [];
  return {
    enabled: billingEnabled(), demo: a.demo, gift: a.open && !a.demo && billingEnabled() && !isLive(s?.status), owner: a.role === "owner", open: a.open, floors: a.floors, used, least: least(used),
    plan: s && a.role !== "member" ? { status: s.status, live: isLive(s.status), every: s.every, amount: s.amount, periodEnd: s.periodEnd, ending: s.ending, nextFloors: s.nextFloors, mine: s.payerId === a.userId, payer: payer?.name ?? null } : null,
  };
}

const floorsField = z.number().int().min(1).max(MAX_FLOORS);
export const checkoutSchema = z.object({ floors: floorsField, every: z.enum(["month", "year"]) }).strict();
export const floorsSchema = z.object({ floors: floorsField }).strict();
export const endingSchema = z.object({ ending: z.boolean() }).strict();
export const syncSchema = z.object({ checkout: z.string().regex(/^[\w-]{8,80}$/) }).strict();

const real = (a: Auth) => { if (a.demo) throw new HttpError(403, "Это пробная компания. Создайте свою, чтобы выбрать тариф"); };
const paidOnly = () => { if (!billingEnabled()) throw new HttpError(404, "Оплата не подключена"); };
/** Подписка, которой человек вправе управлять: чужую карту трогать нельзя. */
async function mine(a: Auth) {
  paidOnly();
  const s = await current(a.orgId);
  if (!s || s.payerId !== a.userId) throw new HttpError(403, "Тарифом управляет тот, кто за него платит");
  return s;
}

export async function checkout(a: Auth, i: z.infer<typeof checkoutSchema>) {
  real(a); paidOnly();
  if (a.blocked) throw new HttpError(423, "Компания закрыта. Напишите в поддержку сервиса");
  const s = await current(a.orgId), min = least(await crew(a.orgId));
  if (s && isLive(s.status) && s.payerId === a.userId) throw new HttpError(409, "Тариф уже оплачен");
  if (i.floors < min) throw new HttpError(409, `Для ваших ИИ-сотрудников нужно этажей: ${min}`);
  return { url: await ask(openCheckout({ orgId: a.orgId, userId: a.userId, name: a.userName, email: a.email, ...i, min, max: MAX_FLOORS })) };
}

/** Возврат со страницы оплаты: вебхук мог ещё не дойти, поэтому спрашиваем сами. */
export async function sync(a: Auth, id: string) {
  paidOnly();
  const c = await ask(getCheckout(id));
  if (c.metadata.org_id !== a.orgId) throw new HttpError(404, "Платёж не найден");
  if (c.status === "succeeded" && c.subscription_id) { await ask(refresh(c.subscription_id)); return { state: "done" as const }; }
  return { state: c.status === "failed" || c.status === "expired" ? ("failed" as const) : ("wait" as const) };
}

export async function setFloors(a: Auth, floors: number) {
  real(a);
  const min = least(await crew(a.orgId)), log = (n: number) => tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: "plan.floors", subject: `${a.floors} → ${n}`, audit: true }));
  if (floors < min) throw new HttpError(409, `Для ваших ИИ-сотрудников нужно этажей: ${min}`);
  if (!billingEnabled()) {
    await (await systemDb()).update(organizations).set({ floors }).where(eq(organizations.id, a.orgId));
    return log(floors);
  }
  if (a.open && !isLive((await current(a.orgId))?.status)) throw new HttpError(409, "Число этажей меняет поддержка сервиса: офис открыт без оплаты");
  const s = await mine(a);
  if (!isLive(s.status)) throw new HttpError(409, "Сначала оплатите тариф");
  if (s.status === "past_due") throw new HttpError(409, "Последний платёж не прошёл. Сначала обновите карту");
  if (s.ending) throw new HttpError(409, "Тариф отменён. Сначала возобновите его");
  if (floors === s.floors) { if (s.nextFloors) await apply(await ask(keepUnits(s.id))); return; }
  await apply(await ask(changeUnits(s.id, floors, floors > s.floors)));
  await log(floors);
}

export async function end(a: Auth, ending: boolean) {
  const s = await mine(a);
  if (!isLive(s.status)) throw new HttpError(409, "Тариф уже закончился");
  if (s.ending !== ending) await apply(await ask(setEnding(s.id, ending)));
  await tenant(a.orgId, (tx) => logEvent(tx, { ...byUser(a), type: ending ? "plan.cancelled" : "plan.resumed", subject: "", audit: true }));
}
export const portal = async (a: Auth) => ({ url: await ask(openPortal((await mine(a)).customerId)) });

/** Перед удалением компании подписка прекращается. Не вышло — компания остаётся: иначе деньги списывались бы за пустоту. */
export async function closePlan(orgId: string) {
  const s = await current(orgId);
  if (billingEnabled() && s && !["canceled", "incomplete_expired"].includes(s.status)) await ask(revoke(s.id));
}
/** После передачи компании: прежний плательщик доживает оплаченный срок и больше не платит. */
export async function afterTransfer(orgId: string) {
  const s = billingEnabled() ? await current(orgId) : undefined;
  if (s) await refresh(s.id).catch((e) => logError("billing", e));
}
