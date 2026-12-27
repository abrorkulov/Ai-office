"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Building2, Gauge, ScrollText, UsersRound } from "lucide-react";
import clsx from "clsx";
import { LangSwitch, useT } from "@/shared/i18n";
import { Mark } from "@/ui/logo";
import { ADMIN } from "@/ui/rooms";

export const PARTS = [
  { id: "stats", label: "Сервис", icon: Gauge },
  { id: "orgs", label: "Компании", icon: Building2 },
  { id: "users", label: "Аккаунты", icon: UsersRound },
  { id: "log", label: "Журнал", icon: ScrollText },
] as const;
export type Part = (typeof PARTS)[number]["id"];
export const usePart = (): Part => { const s = useSearchParams().get("s"); return PARTS.find((x) => x.id === s)?.id ?? "stats"; };

/** Управление сервисом: отдельное место, где не видно ни одной компании изнутри. */
export function AdminFrame({ name, email, children }: { name: string; email: string; children: React.ReactNode }) {
  const t = useT(), here = usePart();
  return (
    <div data-app data-room="settings" className="min-h-dvh bg-ground text-ink lg:pl-[232px]">
      <aside className="z-30 flex flex-col border-line bg-[#121213] max-lg:sticky max-lg:top-0 max-lg:border-b lg:fixed lg:inset-y-0 lg:left-0 lg:w-[232px] lg:border-r">
        <div className="flex h-14 shrink-0 items-center gap-3 px-4 lg:h-16 lg:px-5"><Mark size={26} /><b className="truncate text-sm">{t("Управление сервисом")}</b><Link href="/app" className="ml-auto text-sm font-semibold text-ink-2 hover:text-ink lg:hidden">{t("В офис")}</Link></div>
        <nav aria-label={t("Разделы")} className="no-bar flex gap-1 overflow-x-auto px-3 pb-2 lg:flex-1 lg:flex-col lg:gap-0.5 lg:pl-2.5 lg:pr-0 lg:pt-2">
          {PARTS.map(({ id, label, icon: Icon }) => <Link key={id} href={id === "stats" ? ADMIN : `${ADMIN}?s=${id}`} aria-current={id === here ? "page" : undefined} className={clsx("flex h-10 shrink-0 items-center gap-3 rounded-md px-3 text-[15px] font-semibold transition-colors outline-offset-[-2px] lg:rounded-r-none", id === here ? "bg-ground text-ink max-lg:bg-ground-2" : "text-ink-2 hover:bg-ink/7 hover:text-ink")}><Icon size={19} strokeWidth={1.8} className="shrink-0" />{t(label)}</Link>)}
        </nav>
        <div className="border-t border-line p-4 max-lg:hidden">
          <Link href="/app" className="mb-4 flex items-center gap-2 text-[15px] font-semibold text-ink-2 hover:text-ink"><ArrowLeft size={17} />{t("В офис")}</Link>
          <p className="truncate text-sm font-semibold">{name}</p><p className="mb-3 truncate text-sm text-ink-3">{email}</p>
          <LangSwitch />
        </div>
      </aside>
      <main className="mx-auto w-full max-w-[1500px] px-4 pb-12 pt-6 sm:px-6 lg:px-9 lg:pt-8">{children}</main>
    </div>
  );
}
