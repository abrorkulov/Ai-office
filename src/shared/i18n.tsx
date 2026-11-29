"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import clsx from "clsx";
import { EN, UZ } from "./i18n-dict";

/**
 * Три языка интерфейса: русский (исходный текст), узбекский (латиница) и английский.
 * Ключ перевода — сам русский текст: без перевода показывается он, ничего не ломается.
 * Выбор хранится в браузере; при первом визите — язык браузера.
 */
export type Lang = "ru" | "uz" | "en";
export const LANGS: { id: Lang; short: string; name: string }[] = [
  { id: "uz", short: "UZ", name: "Oʻzbekcha" },
  { id: "ru", short: "RU", name: "Русский" },
  { id: "en", short: "EN", name: "English" },
];
const DICT: Record<Lang, Record<string, string>> = { ru: {}, uz: UZ, en: EN };
const KEY = "shtat-lang";

function read(): Lang {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "ru" || v === "uz" || v === "en") return v;
    const nav = navigator.language.slice(0, 2);
    return nav === "uz" ? "uz" : nav === "ru" ? "ru" : nav === "en" ? "en" : "ru";
  } catch {
    return "ru";
  }
}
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
export const translate = (lang: Lang, ru: string, vars?: Record<string, string | number>) => fill(DICT[lang][ru] ?? ru, vars);

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (ru: string, vars?: Record<string, string | number>) => string };
const I18n = createContext<Ctx>({ lang: "ru", setLang: () => {}, t: (s, v) => fill(s, v) });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore(subscribe, read, () => "ru" as Lang);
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
export function LangSwitch({ className, dark }: { className?: string; dark?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div role="group" aria-label="Language" className={clsx("flex rounded-md p-0.5 text-[11.5px] font-medium", dark ? "bg-white/8 ring-1 ring-white/12" : "bg-sunk ring-1 ring-line", className)}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" title={l.name} aria-pressed={lang === l.id} onClick={() => setLang(l.id)} className={clsx("h-6 rounded px-2 transition-colors", lang === l.id ? (dark ? "bg-white text-night" : "bg-panel text-ink shadow-sm") : dark ? "text-white/60 hover:text-white" : "text-ink-3 hover:text-ink")}>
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
