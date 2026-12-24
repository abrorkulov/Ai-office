import { format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns";
import { enUS, ru, uz } from "date-fns/locale";

export type Lang = "ru" | "uz" | "en";
/** Язык интерфейса: выбор человека, а пока его нет — английский. */
export function lang(): Lang {
  try {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem("shtat-lang");
    return v === "uz" || v === "ru" ? v : "en";
  } catch {
    return "en";
  }
}
const LOC = { ru, uz, en: enUS };
const loc = () => LOC[lang()];

export const ago = (d: string | Date) => formatDistanceToNowStrict(new Date(d), { locale: loc(), addSuffix: true });
export function when(d: string | Date) {
  const x = new Date(d);
  if (isToday(x)) return format(x, "HH:mm");
  if (isYesterday(x)) return `${{ ru: "вчера", uz: "kecha", en: "yesterday" }[lang()]}, ${format(x, "HH:mm")}`;
  return format(x, "d MMM, HH:mm", { locale: loc() });
}
export const day = (d: string | Date) => format(new Date(d), "d MMM", { locale: loc() });
const tag = (l = lang()) => ({ ru: "ru-RU", uz: "uz-UZ", en: "en-US" })[l];
export const num = (n: number) => n.toLocaleString(tag());
export const compact = (n: number) => new Intl.NumberFormat(tag(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Сумма хранится в копейках или центах. Страницы, готовые заранее на сервере, передают язык сами. */
export const money = (minor: number, currency = "USD", l?: Lang) => new Intl.NumberFormat(tag(l), { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(minor / 100);
/** Короткая сумма для подписей: «$2.3M». */
export const moneyShort = (minor: number, currency = "USD") => new Intl.NumberFormat(tag(), { style: "currency", currency, currencyDisplay: "narrowSymbol", notation: "compact", maximumFractionDigits: 1 }).format(minor / 100);
/** Расходы на модели считаются в миллионных долях доллара. */
export const usd = (micros: number) => new Intl.NumberFormat(tag(), { style: "currency", currency: "USD", currencyDisplay: "narrowSymbol", maximumFractionDigits: micros < 10e6 ? 2 : 0 }).format(micros / 1e6);
export function minutes(m: number) {
  const [n, unit] = m % 1440 === 0 ? [m / 1440, "day" as const] : m % 60 === 0 ? [m / 60, "hour" as const] : [m, "minute" as const];
  return new Intl.NumberFormat(tag(), { style: "unit", unit, unitDisplay: "short" }).format(n);
}
export const clock = (d: string | number | Date, sec = false) => format(new Date(d), sec ? "HH:mm:ss" : "HH:mm");
export const monthName = (d: Date) => format(d, "LLLL", { locale: loc() });
export const weekday = (d: string | number | Date) => format(new Date(d), "EEEEEE", { locale: loc() });
/** Длительность словами: «2 ч 15 мин». */
export function span(ms: number) {
  const m = Math.max(1, Math.round(ms / 60_000)), u = { ru: ["дн", "ч", "мин"], uz: ["kun", "soat", "daq"], en: ["d", "h", "min"] }[lang()];
  if (m >= 2880) return `${Math.round(m / 1440)} ${u[0]}`;
  const h = Math.floor(m / 60);
  return h ? `${h} ${u[1]}${m % 60 && h < 10 ? ` ${m % 60} ${u[2]}` : ""}` : `${m} ${u[2]}`;
}
