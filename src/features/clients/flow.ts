import type { DealStage } from "@/shared/catalog";
import type { Deal } from "../app/data";

export const LINE = ["new", "qualified", "proposal", "negotiation", "won"] as const satisfies readonly DealStage[];
/** Обычная доля сделок, которые с этого этапа доходят до оплаты. Берём, пока у компании нет своей истории. */
const USUAL = [0.1, 0.25, 0.5, 0.75, 1];
export const ENOUGH = 5;

/** Самый дальний этап, до которого сделка дошла. Проигранная помнит, где остановилась. */
export function reached(d: Pick<Deal, "stage" | "path">) {
  const idx = (s: string) => LINE.indexOf(s as (typeof LINE)[number]);
  return d.stage === "lost" ? Math.max(0, ...d.path.map((p) => (p.stage === "won" ? 0 : idx(p.stage)))) : Math.max(0, idx(d.stage));
}
/** Когда сделка попала на нынешний этап. */
export const since = (d: Pick<Deal, "path" | "createdAt">) => d.path.at(-1)?.at ?? d.createdAt;

/** Вероятность оплаты по этапам: своя, если закрыто хотя бы пять сделок, иначе обычная. */
export function chances(list: Pick<Deal, "stage" | "path">[]) {
  const closed = list.filter((d) => d.stage === "won" || d.stage === "lost"), own = closed.length >= ENOUGH;
  return { own, closed: closed.length, by: USUAL.map((usual, i) => { const been = closed.filter((d) => reached(d) >= i); return own && been.length ? been.filter((d) => d.stage === "won").length / been.length : usual; }) };
}

export interface Strand { d: Deal; path: string; width: number; end: [number, number]; kind: "live" | "won" | "lost" }
/** Река денег: каждая полоса — сделка, толщина — её сумма, длина — докуда дошла. */
export function river(list: Deal[], w: number, h: number): Strand[] {
  const col = w / LINE.length, gap = 3, x = (i: number) => (i + 0.5) * col;
  // дальше всех дошедшие идут по верху, проигранные снизу: им удобнее уйти вниз
  const deals = list.map((d) => ({ d, to: reached(d), lost: d.stage === "lost" })).sort((a, b) => b.to - a.to || Number(a.lost) - Number(b.lost) || b.d.amount - a.d.amount);
  const total = Math.max(1, deals.reduce((s, x) => s + x.d.amount, 0)), room = h * 0.62 - gap * deals.length;
  const width = deals.map((x) => Math.max(3, (x.d.amount / total) * Math.max(40, room)));
  const at = LINE.map((_, i) => {
    const here = deals.map((x, k) => (x.to >= i ? k : -1)).filter((k) => k >= 0), sum = here.reduce((s, k) => s + width[k] + gap, -gap);
    let y = h * 0.42 - sum / 2;
    const m = new Map<number, number>();
    for (const k of here) { m.set(k, y + width[k] / 2); y += width[k] + gap; }
    return m;
  });
  return deals.map(({ d, to, lost }, k) => {
    let path = `M0,${at[0].get(k)} L${x(0)},${at[0].get(k)}`;
    for (let i = 1; i <= to; i++) { const a = at[i - 1].get(k)!, b = at[i].get(k)!, m = (x(i - 1) + x(i)) / 2; path += ` C${m},${a} ${m},${b} ${x(i)},${b}`; }
    let end: [number, number] = [x(to), at[to].get(k)!];
    if (lost) { const [ex, ey] = end, tx = ex + col * 0.42; path += ` C${ex + col * 0.3},${ey} ${tx},${ey + (h - ey) * 0.3} ${tx},${h}`; end = [tx, h]; }
    else if (to === LINE.length - 1) { path += ` L${w},${end[1]}`; end = [w, end[1]]; }
    return { d, path, width: width[k], end, kind: lost ? "lost" : to === LINE.length - 1 ? "won" : "live" };
  });
}

/** Прогноз по месяцам ожидаемой оплаты. Просроченная дата попадает в нынешний месяц. */
export function forecast(list: Deal[], by: number[], now: Date, months = 4) {
  const out = Array.from({ length: months }, (_, i) => ({ month: new Date(now.getFullYear(), now.getMonth() + i, 1), sum: 0, likely: 0, n: 0 }));
  const rest = { later: 0, none: 0 };
  for (const d of list) {
    if (d.stage === "won" || d.stage === "lost") continue;
    if (!d.expectedAt) { rest.none += d.amount; continue; }
    const e = new Date(d.expectedAt), i = Math.max(0, (e.getFullYear() - now.getFullYear()) * 12 + e.getMonth() - now.getMonth());
    if (i >= months) { rest.later += d.amount; continue; }
    out[i].sum += d.amount; out[i].likely += d.amount * by[reached(d)]; out[i].n++;
  }
  return { months: out, ...rest };
}
