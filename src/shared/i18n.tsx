"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import clsx from "clsx";
import { lang as read, type Lang } from "./format";
import { EN, RU, UZ } from "./i18n-dict";

/**
 * Три языка интерфейса: английский (основной), русский и узбекский (латиница).
 * Ключ перевода — исходный русский текст; надписи, которые хранятся в базе по-английски (должности, сводки), переводятся обратно. Пока человек не выбрал язык сам, интерфейс английский.
 */
export type { Lang };
export const LANGS: { id: Lang; short: string; name: string }[] = [
  { id: "en", short: "EN", name: "English" },
  { id: "ru", short: "RU", name: "Русский" },
  { id: "uz", short: "UZ", name: "O‘zbekcha" },
];
const DICT: Record<Lang, Record<string, string>> = { ru: RU, uz: UZ, en: EN };
const KEY = "shtat-lang";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  const storage = (e: StorageEvent) => e.key === KEY && fn();
  addEventListener("storage", storage);
  return () => {
    listeners.delete(fn);
    removeEventListener("storage", storage);
  };
};

/** Подстановка {name} в переведённую строку. */
function fill(s: string, vars?: Record<string, string | number>) {
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}
export function translate(lang: Lang, ru: string, vars?: Record<string, string | number>) {
  const known = DICT[lang][ru];
  if (known) return fill(known, vars);
  // сообщения сервера с числом, названием или доменом внутри: «В компании уже 50 …» → «В компании уже {0} …»
  const found: string[] = [];
  const pattern = DICT[lang][ru.replace(/«[^»]*»|@[\w.-]+|\d+/g, (x) => `{${found.push(x) - 1}}`)];
  return pattern && found.length ? fill(pattern, Object.fromEntries(found.map((x, i) => [i, x]))) : fill(ru, vars);
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (ru: string, vars?: Record<string, string | number>) => string };
const I18n = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (s, v) => translate("en", s, v) });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore(subscribe, read, () => "en" as Lang);
  const setLang = useCallback((l: Lang) => {
    try {
      localStorage.setItem(KEY, l);
    } catch {}
    listeners.forEach((fn) => fn());
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<Ctx>(() => ({ lang, setLang, t: (ru, vars) => translate(lang, ru, vars) }), [lang, setLang]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);
export const useT = () => useContext(I18n).t;

/** Переключатель RU / UZ / EN. */
export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <div role="group" aria-label="Language" className={clsx("flex rounded-md border border-line bg-paper p-1", className)}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" title={l.name} aria-pressed={lang === l.id} onClick={() => setLang(l.id)} className={clsx("h-8 rounded-sm px-2.5 text-sm font-semibold transition-colors", lang === l.id ? "bg-ground-2 text-ink" : "text-ink-2 hover:text-ink")}>
          {l.short}
        </button>
      ))}
    </div>
  );
}

/** Перевод текста прямо в разметке: <T>Войти</T>. */
export function T({ children, vars }: { children: string; vars?: Record<string, string | number> }) {
  return <>{useT()(children, vars)}</>;
}
