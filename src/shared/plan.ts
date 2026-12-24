/**
 * Цена офиса. Платят за этажи: первый открывает компанию, следующие добавляют по девять мест для ИИ.
 * По этим же числам tools/polar-setup.mjs создаёт товары в Polar: меняете цену здесь — запустите его снова.
 */
export const DESKS = 9;
export const MAX_FLOORS = 6;
export type Interval = "month" | "year";
/** В центах. Год стоит как десять месяцев. */
export const PRICE: Record<Interval, { first: number; next: number }> = {
  month: { first: 4900, next: 2900 },
  year: { first: 49000, next: 29000 },
};
export const priceOf = (floors: number, every: Interval) => PRICE[every].first + PRICE[every].next * (floors - 1);

/** Сколько стоит добавить этажи сегодня: доля цены за остаток оплаченного срока. */
export function restOf(floors: number, every: Interval, end: string | Date, now = Date.now()) {
  const to = +new Date(end), from = new Date(to);
  if (every === "year") from.setFullYear(from.getFullYear() - 1);
  else from.setMonth(from.getMonth() - 1);
  return Math.round(PRICE[every].next * floors * Math.min(1, Math.max(0, (to - now) / (to - +from))));
}
