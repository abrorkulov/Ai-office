"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import clsx from "clsx";
import { useT } from "@/shared/i18n";
import { Sign } from "@/ui/kit";
import { useMe } from "../app/data";
import { Company, Journal, Me } from "./account";
import { Models, Telegram } from "./connect";
import { PlanTab } from "./plan";
import { PeopleTab } from "./people";
import { Sites } from "./sites";
import { Spending } from "./spending";

const TABS: { id: string; label: string; all?: boolean; body: () => ReactNode }[] = [
  { id: "plan", label: "Тариф", body: () => <PlanTab /> },
  { id: "models", label: "Модели ИИ", body: () => <Models /> },
  { id: "telegram", label: "Telegram", body: () => <Telegram /> },
  { id: "people", label: "Люди", all: true, body: () => <PeopleTab /> },
  { id: "sites", label: "Сайты", all: true, body: () => <Sites /> },
  { id: "money", label: "Расходы", body: () => <Spending /> },
  { id: "log", label: "Журнал", body: () => <Journal /> },
  { id: "me", label: "Мой аккаунт", all: true, body: () => <Me /> },
  { id: "company", label: "Компания", body: () => <Company /> },
];

export function SettingsPage() {
  const t = useT(), router = useRouter(), s = useSearchParams().get("s");
  const { data: me } = useMe(), on = useRef<HTMLButtonElement>(null);
  // на телефоне вкладки листаются вбок: открытая должна быть видна
  useEffect(() => { const el = on.current, bar = el?.parentElement; if (el && bar) bar.scrollLeft = el.offsetLeft - (bar.clientWidth - el.clientWidth) / 2; }, [s, me]);
  if (!me) return null;
  const tabs = TABS.filter((x) => x.all || me.role !== "member");
  const cur = tabs.find((x) => x.id === s) ?? tabs[0];
  return (
    <>
      <h1 className="sr-only">{t("Настройки")}</h1>
      <div className="grid items-start gap-x-6 gap-y-4 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav aria-label={t("Настройки")} className="no-bar -mx-4 flex gap-0.5 overflow-x-auto px-4 lg:sticky lg:top-9 lg:mx-0 lg:flex-col lg:px-0">
          {tabs.map((x) => (
            <button key={x.id} type="button" ref={x.id === cur.id ? on : undefined} aria-current={x.id === cur.id ? "page" : undefined} onClick={() => router.replace(`/app/settings?s=${x.id}`, { scroll: false })} className={clsx("head shrink-0 whitespace-nowrap px-2 py-1.5 text-left text-[30px] transition-opacity first:pl-0 lg:px-0", x.id !== cur.id && "opacity-65 hover:opacity-100")}>{t(x.label)}</button>
          ))}
        </nav>
        <div key={cur.id} className="min-w-0 max-w-6xl"><Sign as="h2" text={t(cur.label)} className="mb-5" /><div className="space-y-4 motion-safe:animate-arrive">{cur.body()}</div></div>
      </div>
    </>
  );
}
