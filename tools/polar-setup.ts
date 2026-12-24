/**
 * Готовит оплату в Polar: npx tsx --env-file=.env.local tools/polar-setup.ts
 * Создаёт два товара (этажи на месяц и на год) с ценами из src/shared/plan.ts и вебхук на ваш сайт.
 * Нужны POLAR_ACCESS_TOKEN и APP_URL, для песочницы ещё POLAR_SERVER=sandbox. Остальные переменные скрипт сложит в .env.polar.
 */
import { writeFileSync } from "node:fs";
import { MAX_FLOORS, PRICE, type Interval } from "../src/shared/plan";

const token = process.env.POLAR_ACCESS_TOKEN, site = process.env.APP_URL?.replace(/\/$/, ""), sandbox = process.env.POLAR_SERVER === "sandbox";
if (!token || !site?.startsWith("https://")) {
  console.error("Задайте POLAR_ACCESS_TOKEN и APP_URL (https). Токен создаётся в Polar: Settings → Developers.");
  process.exit(1);
}
const base = sandbox ? "https://sandbox-api.polar.sh" : "https://api.polar.sh";
async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${base}/v1${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "polar-version": "2027-01" }, body: JSON.stringify(body) });
  if (!r.ok) { console.error(`Polar ответил ${r.status}: ${(await r.text()).slice(0, 600)}`); process.exit(1); }
  return (await r.json()) as T;
}
const floors = async (every: Interval) => (await post<{ id: string }>("/products/", {
  name: every === "year" ? "Shtat floors, yearly" : "Shtat floors, monthly", description: "An office for your AI employees. Each floor has nine desks.", recurring_interval: every,
  prices: [{ amount_type: "unit_based", price_currency: "usd", unit_label: { en: { "=1": "floor", other: "floors" } }, minimum_units: 1, tiers: { type: "graduated", tiers: [{ bound: 1, unit_amount: PRICE[every].first }, { bound: MAX_FLOORS, unit_amount: PRICE[every].next }] } }],
})).id;

const month = await floors("month"), year = await floors("year");
const hook = await post<{ secret: string }>("/webhooks/endpoints", { url: `${site}/api/hooks/polar`, format: "raw", api_version: "2027-01", events: ["subscription.created", "subscription.active", "subscription.updated", "subscription.canceled", "subscription.uncanceled", "subscription.past_due", "subscription.revoked"] });
writeFileSync(".env.polar", `POLAR_SERVER=${sandbox ? "sandbox" : "production"}\nPOLAR_PRODUCT_MONTH=${month}\nPOLAR_PRODUCT_YEAR=${year}\nPOLAR_WEBHOOK_SECRET=${hook.secret}\n`, { mode: 0o600 });
console.log("Готово. Перенесите четыре строки из .env.polar и POLAR_ACCESS_TOKEN на хостинг, потом удалите файл.\nВ Polar включите Settings → Subscriptions → Allow multiple subscriptions: у одного человека может быть несколько компаний.");
