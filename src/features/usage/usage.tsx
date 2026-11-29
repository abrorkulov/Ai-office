"use client";

import { T, useT } from "@/shared/i18n";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { eachDayOfInterval, format, subDays } from "date-fns";
import clsx from "clsx";
import { api, type Json } from "@/shared/api";
import { compact, day, num } from "@/shared/format";
import type { usage } from "@/server/modules/insights";
import { Button, Empty, Failed, Loading, PageHead, Portrait } from "@/ui/kit";
import { useAction, useMe } from "../app/data";

type Data = Json<Awaited<ReturnType<typeof usage>>>;
const usd = (micros: number) => (micros / 1e6).toLocaleString("ru-RU", { style: "currency", currency: "USD", minimumFractionDigits: micros < 1e7 ? 2 : 0, maximumFractionDigits: 2 });

export function UsagePage() {
  const me = useMe().data;
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["usage", days], queryFn: () => api.get<Data>(`/usage?days=${days}`), placeholderData: (p) => p });
  const d = q.data;
  const total = d?.byStaff.reduce((s, x) => s + x.cost, 0) ?? 0, tokens = d?.byStaff.reduce((s, x) => s + x.tokensIn + x.tokensOut, 0) ?? 0;
  const runs = d?.byStaff.reduce((s, x) => s + x.runs, 0) ?? 0, failed = d?.byStaff.reduce((s, x) => s + x.failed, 0) ?? 0;
  const showCost = !!d && (d.priced || !!me?.demo);
  return (
    <>
      <PageHead title="Расходы ИИ">
        <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Период">
          {[7, 30, 90].map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} className={clsx("tnum h-7 rounded px-2.5 text-[12.5px]", days === n ? "bg-ink text-white" : "text-ink-2 hover:bg-sunk")}>{n} дней</button>)}
        </div>
      </PageHead>
      <Budget />
      {d && !d.priced && !me?.demo && (
        <p className="mb-5 rounded-md border border-line bg-page px-3.5 py-2.5 text-[13px] text-ink-2">
          <>Цены моделей не указаны, поэтому показаны только токены. <Link href="/app/settings?tab=models" className="font-medium text-ink underline underline-offset-2"><T>Указать цены</T></Link></>
        </p>
      )}
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => void q.refetch()} /> : !d!.byStaff.length ? <Empty title="За этот период ИИ не работал" /> : (
        <>
          <dl className="mb-7 grid grid-cols-2 divide-line rounded-lg border border-line lg:grid-cols-4 lg:divide-x [&>div:nth-child(-n+2)]:border-b [&>div:nth-child(-n+2)]:border-line lg:[&>div:nth-child(-n+2)]:border-b-0">
            <Stat label="Потрачено" value={showCost ? usd(total) : "—"} note={showCost ? `≈ ${usd(total / days)} в день` : "нет цен"} />
            <Stat label="Токены" value={compact(tokens)} note={`${compact(d!.byStaff.reduce((s, x) => s + x.tokensIn, 0))} вход · ${compact(d!.byStaff.reduce((s, x) => s + x.tokensOut, 0))} выход`} />
            <Stat label="Работ" value={num(runs)} note={`${d!.byStaff.length} сотрудников`} />
            <Stat label="Не получилось" value={runs ? `${((failed / runs) * 100).toFixed(1)}%` : "0%"} note={`${failed} из ${runs}`} bad={failed / Math.max(1, runs) > 0.1} />
          </dl>
          <section className="mb-8">
            <h2 className="mb-3 text-[13.5px] font-semibold">{showCost ? "Расход по дням" : "Токены по дням"}</h2>
            <Daily data={d!.byDay} days={days} cost={showCost} />
          </section>
          <section className="mb-8">
            <h2 className="mb-3 text-[13.5px] font-semibold"><T>По сотрудникам</T></h2>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[760px] text-[13px]">
                <thead className="border-b border-line bg-page text-left text-[12px] text-ink-3">
                  <tr><Th><T>Сотрудник</T></Th><Th><T>Модель</T></Th><Th right><T>Работ</T></Th><Th right><T>Ошибок</T></Th><Th right><T>Токены</T></Th><Th right><T>Расход</T></Th><Th><T>Доля</T></Th></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {d!.byStaff.map((s) => {
                    const share = showCost ? s.cost / Math.max(1, total) : (s.tokensIn + s.tokensOut) / Math.max(1, tokens);
                    return (
                      <tr key={s.staffId} className="hover:bg-page">
                        <td className="px-3 py-2"><Link href={`/app/team/${s.staffId}`} className="flex items-center gap-2.5"><Portrait avatar={s.avatar} name={s.name} size={24} /><span><span className="block font-medium leading-tight">{s.name}</span><span className="text-[11.5px] text-ink-3">{s.title}</span></span></Link></td>
                        <td className="px-3 py-2 font-mono text-[12px] text-ink-2">{s.model}</td>
                        <td className="tnum px-3 py-2 text-right">{num(s.runs)}</td>
                        <td className={clsx("tnum px-3 py-2 text-right", s.failed ? "text-bad" : "text-ink-3")}>{s.failed}</td>
                        <td className="tnum px-3 py-2 text-right">{compact(s.tokensIn + s.tokensOut)}</td>
                        <td className="tnum px-3 py-2 text-right font-medium">{showCost ? usd(s.cost) : "—"}</td>
                        <td className="w-40 px-3 py-2"><div className="flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-sunk"><div className="h-full rounded-full bg-ink" style={{ width: `${share * 100}%` }} /></div><span className="tnum w-9 text-right text-[11.5px] text-ink-3">{Math.round(share * 100)}%</span></div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          {d!.byModel.length > 0 && (
            <section>
              <h2 className="mb-3 text-[13.5px] font-semibold"><T>По моделям</T></h2>
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[520px] text-[13px]">
                  <thead className="border-b border-line bg-page text-left text-[12px] text-ink-3"><tr><Th><T>Модель</T></Th><Th right><T>Работ</T></Th><Th right><T>Вход</T></Th><Th right><T>Выход</T></Th><Th right><T>Расход</T></Th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {d!.byModel.map((m) => <tr key={m.model}><td className="px-3 py-2 font-mono text-[12px]">{m.model}</td><td className="tnum px-3 py-2 text-right">{num(m.runs)}</td><td className="tnum px-3 py-2 text-right">{compact(m.tokensIn)}</td><td className="tnum px-3 py-2 text-right">{compact(m.tokensOut)}</td><td className="tnum px-3 py-2 text-right font-medium">{showCost ? usd(m.cost) : "—"}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

const Th = ({ children, right }: { children: React.ReactNode; right?: boolean }) => <th className={clsx("px-3 py-2 font-medium", right && "text-right")}>{children}</th>;
const Stat = ({ label, value, note, bad }: { label: string; value: string; note: string; bad?: boolean }) => (
  <div className="p-4">
    <dt className="text-[12.5px] text-ink-3">{label}</dt>
    <dd className={clsx("tnum mt-1 text-[24px] font-semibold tracking-[-0.02em]", bad && "text-bad")}>{value}</dd>
    <dd className="mt-0.5 text-[12px] text-ink-3">{note}</dd>
  </div>
);

/** Столбики по дням: пустые дни показаны, а не пропущены. Значение — по наведению. */
function Daily({ data, days, cost }: { data: Data["byDay"]; days: number; cost: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const map = new Map(data.map((x) => [x.day, x]));
  const list = eachDayOfInterval({ start: subDays(new Date(), days - 1), end: new Date() }).map((dt) => {
    const k = format(dt, "yyyy-MM-dd"), x = map.get(k);
    return { k, v: x ? (cost ? x.cost : x.tokens) : 0, runs: x?.runs ?? 0 };
  });
  const max = Math.max(1, ...list.map((x) => x.v));
  const h = at === null ? null : list[at];
  return (
    <div className="relative rounded-lg border border-line p-4" onMouseLeave={() => setAt(null)}>
      <div className="flex h-36 items-end gap-[2px]">
        {list.map((x, i) => (
          <div key={x.k} onMouseEnter={() => setAt(i)} className="group flex h-full flex-1 items-end">
            <div className={clsx("w-full rounded-t-[2px] transition-colors", at === i ? "bg-[#ec4899]" : "bg-gradient-to-t from-brand to-[#8b8bf0]")} style={{ height: `${Math.max(x.v ? 2 : 0, (x.v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11px] text-ink-3"><span>{day(list[0].k)}</span><span>{day(list.at(-1)!.k)}</span></div>
      {h && <div className="pointer-events-none absolute right-4 top-3 rounded-md bg-ink px-2.5 py-1.5 text-[12px] text-white">{day(h.k)} · {cost ? usd(h.v) : `${compact(h.v)} токенов`} · {h.runs} работ</div>}
    </div>
  );
}

/** Месячный бюджет на ИИ: полоса расхода и поле лимита. При исчерпании новые работы не начинаются. */
function Budget() {
  const t = useT();
  const q = useQuery({ queryKey: ["budget"], queryFn: () => api.get<{ capMicros: number | null; spentMicros: number }>("/org/budget") });
  const [edit, setEdit] = useState<string | null>(null);
  const save = useAction((usd: number | null) => api.put("/org/budget", { usd }), { done: () => setEdit(null), refresh: ["budget"] });
  if (!q.data) return null;
  const { capMicros: cap, spentMicros: spent } = q.data;
  const share = cap ? Math.min(1, spent / cap) : 0;
  return (
    <section className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-line bg-panel px-4 py-3.5">
      <div className="min-w-48 flex-1">
        <p className="flex items-baseline justify-between text-[13px]"><span className="font-medium">{t("Бюджет на месяц")}</span><span className="tnum text-ink-3">{usd(spent)}{cap ? ` / ${usd(cap)}` : ""}</span></p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunk">{cap ? <div className={clsx("h-full rounded-full transition-[width] duration-700", share >= 1 ? "bg-bad" : share > 0.8 ? "bg-warn" : "bg-ink")} style={{ width: `${share * 100}%` }} /> : null}</div>
        <p className="mt-1.5 text-[12px] text-ink-3">{cap ? (share >= 1 ? t("Бюджет исчерпан: новые работы ИИ не начнутся до следующего месяца") : t("Когда бюджет кончится, ИИ-сотрудники перестанут брать новую работу")) : t("Без ограничения. Задайте лимит, чтобы не потратить лишнего")}</p>
      </div>
      {edit === null ? (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setEdit(cap ? String(cap / 1e6) : "")}>{t(cap ? "Изменить" : "Задать лимит")}</Button>
          {cap !== null && <Button size="sm" look="ghost" onClick={() => save.mutate(null)}>{t("Снять")}</Button>}
        </div>
      ) : (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const v = Number(edit.replace(",", ".")); if (v >= 1) save.mutate(v); }}>
          <span className="text-[13px] text-ink-3">$</span>
          <input autoFocus inputMode="decimal" value={edit} onChange={(e) => setEdit(e.target.value.replace(/[^\d.,]/g, ""))} aria-label={t("Бюджет на месяц")} className="h-7 w-24 rounded-md border border-line-2 bg-panel px-2 text-[13px] focus:border-ink/50 focus:outline-none" />
          <Button size="sm" look="primary" type="submit" busy={save.isPending}>{t("Сохранить")}</Button>
          <Button size="sm" look="ghost" onClick={() => setEdit(null)}>{t("Отмена")}</Button>
        </form>
      )}
    </section>
  );
}
