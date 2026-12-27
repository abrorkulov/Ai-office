"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { api } from "@/shared/api";
import { day, money } from "@/shared/format";
import { useI18n } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { DESKS } from "@/shared/plan";
import { Button, Confirm, Ready } from "@/ui/kit";
import { Tower } from "@/ui/tower";
import { useAct, usePlan, type Plan } from "../app/data";
import { FloorsDialog } from "../billing/floors";

export function PlanTab() {
  return <Ready q={usePlan()} rows={6}>{(d) => <Building d={d} />}</Ready>;
}

/** Здание компании и счёт за него. */
function Building({ d }: { d: Plan }) {
  const { t, lang } = useI18n(), p = d.plan, [start, open] = useState<number | null>(null);
  const portal = useAct(() => api.post<{ url: string }>("/billing/portal"), (r) => openFresh(r.url));
  const end = useAct((ending: boolean) => api.put("/billing/ending", { ending }));
  const boss = d.owner && !d.demo, late = p?.status === "past_due";
  const rows: [string, string][] = [["Мест для ИИ занято", t("{n} из {all}", { n: d.used, all: d.floors * DESKS })]];
  if (p) rows.push([p.ending ? "Офис закроется" : "Следующий платёж", day(p.periodEnd)]);
  if (p?.nextFloors) rows.push(["Этажей со следующего срока", String(p.nextFloors)]);
  if (p?.payer) rows.push(["Платит", p.payer]);
  return (
    <div className="grid items-stretch gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
      <Tower floors={d.floors} lit={Math.ceil(d.used / DESKS)} onPick={boss && !d.gift ? open : undefined} pickLabel={(x) => t("Взять этажей: {n}", { n: x })} className="h-[104vw] sm:h-[clamp(320px,66dvh,720px)]" />
      <div className="flex flex-col justify-center">
        <p className="sign text-[clamp(56px,5.6vw,88px)]">{p ? money(p.amount, "USD", lang) : t(d.demo ? "Демо" : "Бесплатно")}</p>
        <p className="head mt-3 text-[30px]">{p ? t(p.every === "year" ? "в год" : "в месяц") : t(d.demo ? "Пробная компания, без оплаты" : d.gift ? "Офис открыт сервисом без оплаты" : "Оплата на этом сервере не подключена")}</p>
        <dl className="mt-7">{rows.map(([a, b]) => <div key={a} className="flex items-baseline justify-between gap-4 border-t border-line py-3"><dt className="text-ink-2">{t(a)}</dt><dd className="tnum text-right font-semibold">{b}</dd></div>)}</dl>
        {late && <p className="mt-3 bg-stop-soft p-4 font-medium text-stop">{t("Последний платёж не прошёл. Обновите карту, иначе офис закроется.")}</p>}
        {boss && !d.gift && (!p || p.mine) && (
          <div className="mt-6 flex flex-wrap gap-2">
            <Button size="lg" onClick={() => open(Math.min(6, d.floors + 1))}>{t("Изменить этажи")}</Button>
            {p && <Button size="lg" look="paper" busy={portal.isPending} onClick={() => portal.mutate()}><CreditCard size={19} />{t("Счета и карта")}</Button>}
          </div>
        )}
        {boss && p && !p.mine && <p className="mt-6 text-ink-2">{t("Оплаченный срок прежнего владельца закончится {day}. Чтобы офис не закрылся, оформите тариф на свою карту.", { day: day(p.periodEnd) })}</p>}
        {boss && p && !p.mine && <Own floors={d.floors} every={p.every} />}
        {p?.mine && p.live && (p.ending ? <Button look="go" className="mt-4 w-fit" busy={end.isPending} onClick={() => end.mutate(false)}>{t("Возобновить тариф")}</Button> : (
          <Confirm title="Отменить тариф" text={t("Офис проработает до {day}, потом закроется. Данные останутся, вернуться можно в любой день.", { day: day(p.periodEnd) })} action="Отменить тариф" onYes={() => end.mutateAsync(true)}>{(ask) => <button type="button" onClick={ask} className="mt-5 w-fit font-semibold text-ink-2 underline underline-offset-4 hover:text-ink">{t("Отменить тариф")}</button>}</Confirm>
        ))}
      </div>
      <FloorsDialog open={start !== null} start={start ?? undefined} onClose={() => open(null)} />
    </div>
  );
}
function Own({ floors, every }: { floors: number; every: "month" | "year" }) {
  const { t } = useI18n(), pay = useAct(() => api.post<{ url: string }>("/billing/checkout", { floors, every }), (r) => openFresh(r.url));
  return <Button size="lg" className="mt-4 w-fit" busy={pay.isPending} onClick={() => pay.mutate()}>{t("Оплатить своей картой")}</Button>;
}
