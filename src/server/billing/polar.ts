import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Interval } from "@/shared/plan";
import { env } from "../env";
import { safeEqual } from "../security/crypto";

/** Клиент Polar: только то, что нужно подписке. Версия API закреплена, чтобы формат ответов не менялся сам. */
const VERSION = "2027-01";
export const billingEnabled = () => !!env().POLAR_ACCESS_TOKEN;

/** Пока Polar три недели повторяет неудачный платёж (past_due), офис открыт. */
export const LIVE = ["active", "trialing", "past_due"];
export const isLive = (status: string | null | undefined) => !!status && LIVE.includes(status);

export class PolarError extends Error {
  constructor(public status: number, detail: string) { super(`Polar ${status}: ${detail}`); }
}

async function polar(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<unknown> {
  const host = env().POLAR_SERVER === "sandbox" ? "https://sandbox-api.polar.sh" : "https://api.polar.sh";
  let res: Response;
  try {
    res = await fetch(`${host}/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${env().POLAR_ACCESS_TOKEN}`, "polar-version": VERSION, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new PolarError(0, e instanceof Error ? e.message : "no reply");
  }
  const text = await res.text();
  if (!res.ok) throw new PolarError(res.status, text.slice(0, 300));
  try { return JSON.parse(text); } catch { throw new PolarError(res.status, "not JSON"); }
}

const date = z.iso.datetime({ offset: true }).transform((x) => new Date(x));
const subscription = z.object({
  id: z.string().min(1).max(100),
  status: z.string().max(40),
  amount: z.number().int(),
  recurring_interval: z.string(),
  units: z.number().int().positive().nullish(),
  started_at: date.nullish(),
  created_at: date,
  current_period_end: date,
  cancel_at_period_end: z.boolean(),
  customer_id: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  pending_update: z.object({ units: z.number().int().positive().nullish() }).nullish(),
});
export type PolarSubscription = z.infer<typeof subscription>;

const id = (s: string) => encodeURIComponent(s);
export const getSubscription = async (s: string) => subscription.parse(await polar("GET", `/subscriptions/${id(s)}`));
/** Больше этажей — доплата за остаток срока сразу. Меньше — со следующего срока, без возврата. */
export const changeUnits = async (s: string, units: number, now: boolean) => subscription.parse(await polar("PATCH", `/subscriptions/${id(s)}`, { units, proration_behavior: now ? "invoice" : "next_period" }));
/** Отменить уменьшение этажей, пока оно не наступило. */
export const keepUnits = async (s: string) => subscription.parse(await polar("PATCH", `/subscriptions/${id(s)}`, { pending_update: null }));
export const setEnding = async (s: string, ending: boolean) => subscription.parse(await polar("PATCH", `/subscriptions/${id(s)}`, { cancel_at_period_end: ending }));
/** Прекратить сейчас. Уже прекращённая или исчезнувшая подписка — не ошибка: цель достигнута. */
export async function revoke(s: string) {
  try { await polar("DELETE", `/subscriptions/${id(s)}`); }
  catch (e) { if (!(e instanceof PolarError && (e.status === 403 || e.status === 404))) throw e; }
}

const product = (every: Interval) => (every === "year" ? env().POLAR_PRODUCT_YEAR! : env().POLAR_PRODUCT_MONTH!);
const site = () => env().APP_URL!.replace(/\/$/, "");
export async function openCheckout(i: { orgId: string; userId: string; name: string; email: string; floors: number; every: Interval; min: number; max: number }) {
  const r = await polar("POST", "/checkouts/", {
    products: [product(i.every)], units: i.floors, min_units: i.min, max_units: i.max,
    external_customer_id: i.userId, customer_name: i.name, customer_email: i.email,
    metadata: { org_id: i.orgId, user_id: i.userId },
    success_url: `${site()}/app?paid={CHECKOUT_ID}`, return_url: `${site()}/app`,
  });
  return z.object({ url: z.url({ protocol: /^https$/ }) }).parse(r).url;
}
export const getCheckout = async (s: string) => z.object({ status: z.string(), metadata: z.record(z.string(), z.unknown()), subscription_id: z.string().nullish() }).parse(await polar("GET", `/checkouts/${id(s)}`));
export const openPortal = async (customerId: string) => z.object({ customer_portal_url: z.url({ protocol: /^https$/ }) }).parse(await polar("POST", "/customer-sessions/", { customer_id: customerId, return_url: `${site()}/app/settings?s=plan` })).customer_portal_url;

/**
 * Подпись по Standard Webhooks: «id.время.тело». Старые секреты Polar подписывал байтами самой строки,
 * новые — ключом внутри неё, поэтому подходит любой из двух.
 */
export function signed(raw: string, h: Headers, now = Date.now()) {
  const mid = h.get("webhook-id"), at = h.get("webhook-timestamp"), secret = env().POLAR_WEBHOOK_SECRET;
  if (!secret || !mid || !at || !/^\d{1,12}$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const keys = [Buffer.from(secret.replace(/^whsec_/, ""), "base64"), Buffer.from(secret, "utf8")].filter((k) => k.length > 0);
  const want = keys.map((k) => createHmac("sha256", k).update(`${mid}.${at}.${raw}`).digest("base64"));
  return (h.get("webhook-signature") ?? "").split(" ").some((x) => x.startsWith("v1,") && want.some((w) => safeEqual(x.slice(3), w)));
}
