"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import clsx from "clsx";
import { ago, compact, day, money, num, usd, when } from "@/shared/format";
import { useI18n, useT } from "@/shared/i18n";
import { buttonClass, Empty, PageHead, Panel, Ready, Seg } from "@/ui/kit";
import { useJournal, useStats, type Stats } from "./data";
import { PARTS, usePart } from "./frame";
import { Orgs } from "./orgs";
import { Users } from "./users";

export function AdminPage() {
  const here = usePart();
  return (
    <div key={here} className="motion-safe:animate-arrive">
      <PageHead title={PARTS.find((x) => x.id === here)!.label} />
      {here === "stats" ? <Service /> : here === "orgs" ? <Orgs /> : here === "users" ? <Users /> : <Journal />}
    </div>
  );
}

function Service() {
  const { t, lang } = useI18n(), q = useStats();
  return (
    <Ready q={q} rows={6}>
      {(d) => {
        const main: [string, string, string][] = [
          ["Компаний", num(d.orgs), t("новых за неделю: {n}", { n: d.fresh })],
          ["Аккаунтов", num(d.people), t("заходили за сутки: {n}", { n: d.today })],
          ["ИИ-сотрудников", num(d.ai), t("задач за 30 дней: {n}", { n: num(d.tasks) })],
          ["Работ ИИ за 30 дней", compact(d.runs), t("со сбоем: {n}", { n: num(d.failed) })],
          d.service.billing ? ["Доход в месяц", money(Math.round(d.monthly), "USD", lang), t("платят компаний: {n}", { n: d.paid })] : ["Расходы компаний на ИИ", usd(d.cost), t("за 30 дней, по их ключам")],
        ];
        const stuck = d.queued > 0 && (d.oldest ?? 0) > 900;
        const state: [string, string, boolean | null][] = [
          ["Очередь работ ИИ", d.queued ? t(stuck ? "ждут дольше 15 минут: {n}" : "ждут: {n}", { n: d.queued }) : t("пусто"), !stuck],
          ["Фоновые задачи", t(d.service.cron ? "включены" : "не настроены"), d.service.cron],
          ["Письма", t(d.service.mail ? "включены" : "не настроены"), d.service.mail || null],
          ["Оплата", t(d.service.billing ? "включена" : "не подключена, офисы бесплатны"), d.service.billing || null],
          ["Пробные офисы", d.service.demo ? t("открыто сейчас: {n}", { n: d.demos }) : t("выключены"), d.service.demo || null],
          ["Закрытые компании", String(d.shut), null],
          ["Версия", d.service.version, null],
        ];
        return (
          <div className="space-y-6">
            {!d.guarded && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg bg-sun-soft px-5 py-4">
                <ShieldAlert size={24} className="shrink-0 text-sun" /><p className="min-w-0 flex-1 basis-72"><b>{t("Включите вход по коду.")}</b> {t("Этот аккаунт управляет всеми компаниями, одного пароля для него мало.")}</p>
                <Link href="/app/settings?s=me" className={buttonClass("ink", "sm")}>{t("Включить")}</Link>
              </div>
            )}
            <dl className="grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 md:grid-cols-3 xl:grid-cols-5">
              {main.map(([k, v, sub]) => <div key={k} className="flex min-w-0 flex-col"><dt className="text-sm text-ink-2">{t(k)}</dt><dd className="head tnum mt-1 text-[44px]">{v}</dd><dd className="mt-1.5 text-sm text-ink-3">{sub}</dd></div>)}
            </dl>
            <Days d={d} />
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel title="Сбои ИИ за неделю">
                {d.faults.length ? <ul>{d.faults.map((f) => <li key={f.error} className="flex items-baseline gap-4 border-t border-line py-3 first:border-t-0"><b className="tnum w-10 shrink-0 text-right">{f.n}</b><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t(f.error)}<span className="block text-sm text-ink-3">{t("компаний: {n}", { n: f.orgs })}, {ago(f.last)}</span></span></li>)}</ul> : <p className="py-3 text-ink-2">{t("Сбоев не было")}</p>}
              </Panel>
              <Panel title="Состояние">
                <dl>{state.map(([k, v, ok]) => <div key={k} className="flex items-center justify-between gap-4 border-t border-line py-2.5 first:border-t-0"><dt className="text-ink-2">{t(k)}</dt><dd className="flex items-center gap-2 text-right font-semibold">{ok !== null && <i aria-hidden className={clsx("size-2 shrink-0 rounded-full", ok ? "bg-go" : "bg-stop")} />}{v}</dd></div>)}</dl>
              </Panel>
            </div>
          </div>
        );
      }}
    </Ready>
  );
}

const METRIC = { runs: { label: "Работы ИИ", show: num }, orgs: { label: "Новые компании", show: num }, cost: { label: "Расходы на ИИ", show: usd } } as const;
/** Тридцать дней столбиками: один показатель за раз, у каждого своя шкала. */
function Days({ d }: { d: Stats }) {
  const t = useT(), [by, set] = useState<keyof typeof METRIC>("runs"), [at, hover] = useState<number | null>(null);
  const { show, label } = METRIC[by], max = Math.max(...d.days.map((x) => x[by]), by === "cost" ? 1e6 : 4), on = at === null ? null : d.days[at], sum = d.days.reduce((n, x) => n + x[by], 0);
  // дата без времени: в другом часовом поясе она не должна сдвинуться на день
  const date = (s: string) => day(`${s}T12:00:00`);
  return (
    <section className="rounded-lg bg-paper p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <Seg label="Показатель" value={by} onChange={set} items={(Object.keys(METRIC) as (keyof typeof METRIC)[]).map((id) => ({ id, label: METRIC[id].label }))} />
        <p className="tnum text-ink-2"><b className="text-ink">{show(on ? on[by] : sum)}</b> {on ? date(on.day) : t("за 30 дней")}</p>
      </div>
      <div role="img" aria-label={`${t(label)}: ${show(sum)}, ${t("за 30 дней")}`} className="flex h-44 items-stretch gap-0.5 border-b border-line-2 sm:gap-1" onPointerLeave={() => hover(null)}>
        {d.days.map((x, i) => <span key={x.day} className="flex flex-1 items-end" onPointerEnter={() => hover(i)} onPointerDown={() => hover(i)}><span className={clsx("w-full rounded-t-[3px] transition-[height,opacity] duration-300", at !== null && at !== i && "opacity-45")} style={{ height: `${(x[by] / max) * 100}%`, minHeight: x[by] ? 3 : 0, background: "#8fb4ff" }} /></span>)}
      </div>
      <p className="tnum mt-2 flex justify-between text-sm text-ink-3"><span>{date(d.days[0].day)}</span><span>{date(d.days[14].day)}</span><span>{date(d.days[29].day)}</span></p>
    </section>
  );
}

const DID: Record<string, string> = {
  "org.blocked": "закрывает компанию", "org.unblocked": "снова открывает компанию", "org.gift": "открывает офис без оплаты", "org.ungift": "возвращает обычный тариф", "org.floors": "меняет число этажей", "org.deleted": "удаляет компанию",
  "user.blocked": "закрывает аккаунт", "user.unblocked": "снова открывает аккаунт", "user.promoted": "даёт права управляющего", "user.demoted": "снимает права управляющего", "user.reset": "выдаёт ссылку для пароля", "user.signout": "завершает сеансы", "user.2fa": "выключает вход по коду",
};
function Journal() {
  const t = useT();
  return (
    <Ready q={useJournal()} rows={6}>
      {(list) => list.length ? (
        <ol className="border-t border-line">{list.map((x) => <li key={x.id} className="flex flex-wrap items-baseline gap-x-3 border-b border-line py-3"><span className="tnum w-36 shrink-0 text-sm text-ink-3">{when(x.at)}</span><span className="min-w-0 flex-1 basis-60 [overflow-wrap:anywhere]"><b>{x.actorName}</b> {t(DID[x.action] ?? "отмечает")}{x.subject && <>: {x.subject}</>}</span></li>)}</ol>
      ) : <Empty title="Записей пока нет" text="Здесь появится всё, что управляющие меняют в сервисе" />}
    </Ready>
  );
}
