import { format, formatDistanceToNowStrict, isToday, isYesterday } from "date-fns";
import { enUS, ru, uz } from "date-fns/locale";

/** Язык интерфейса для дат: тот же выбор, что и у переводов (на сервере — русский). */
function lang(): "ru" | "uz" | "en" {
  try {
    const v = typeof localStorage === "undefined" ? null : localStorage.getItem("shtat-lang");
    return v === "uz" || v === "en" ? v : "ru";
  } catch {
    return "ru";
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
export const longDay = (d: Date) => format(d, "EEEE, d MMMM", { locale: loc() });
export const num = (n: number) => n.toLocaleString("ru-RU");
export const compact = (n: number) => new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Сумма хранится в копейках или центах. */
export const money = (minor: number, currency = "RUB") => new Intl.NumberFormat("ru-RU", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}
export const minutes = (m: number) => (m % 1440 === 0 ? `${m / 1440} ${plural(m / 1440, "день", "дня", "дней")}` : m % 60 === 0 ? `${m / 60} ч` : `${m} мин`);
