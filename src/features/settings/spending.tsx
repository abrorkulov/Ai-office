"use client";

import { useState } from "react";
import { api } from "@/shared/api";
import { paintOf } from "@/shared/catalog";
import { compact, day, num, usd } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Who } from "@/ui/person";
import { Button, Field, Input, Ready, Seg } from "@/ui/kit";
import { useAct, useBudget, useUsage, type Budget, type Usage } from "../app/data";

export function Spending() {
  const [days, setDays] = useState("30");
  const u = useUsage(Number(days)), b = useBudget();
  return (
    <div className="space-y-4">
      <Ready q={b} rows={1}>{(x) => <BudgetBox key={String(x.capMicros)} b={x} />}</Ready>
      <Seg label="Период" value={days} onChange={setDays} items={[{ id: "7", label: "7 дней" }, { id: "30", label: "30 дней" }, { id: "90", label: "90 дней" }]} />
      <Ready q={u}>{(x) => <Report u={x} days={Number(days)} />}</Ready>
    </div>
  );
}

function BudgetBox({ b }: { b: Budget }) {
  const t = useT();
  const [v, set] = useState(b.capMicros ? String(b.capMicros / 1e6) : "");
  const save = useAct((x: number | null) => api.put("/org/budget", { usd: x }), "Сохранено");
  const part = b.capMicros ? Math.min(1, b.spentMicros / b.capMicros) : 0;
  return (
    <section className="rounded-lg bg-paper p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div><p className="text-ink-2">{t("Потрачено в этом месяце")}</p><p className="head tnum mt-1 text-[62px]">{usd(b.spentMicros)}</p></div>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(v === "" ? null : Number(v)); }}><Field label="Предел на месяц, $" className="w-44">{(p) => <Input {...p} type="number" min={1} max={1000000} step="any" placeholder={t("Без предела")} value={v} onChange={(e) => set(e.target.value)} />}</Field><Button type="submit" busy={save.isPending}>{t("Сохранить")}</Button></form>
      </div>
      {b.capMicros ? <><div role="meter" aria-label={t("Потрачено в этом месяце")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} className="mt-5 h-3 overflow-hidden rounded-[1px] bg-ground-2"><div className="h-full  transition-[width] duration-700" style={{ width: `${part * 100}%`, background: part >= 1 ? "var(--color-stop)" : "var(--color-ink)" }} /></div><p className="mt-2 text-sm text-ink-2">{part >= 1 ? t("Предел исчерпан: ИИ остановлен до следующего месяца") : t("{p}% от предела. Когда он закончится, ИИ остановится", { p: Math.round(part * 100) })}</p></> : <p className="mt-2 text-sm text-ink-3">{t("С пределом ИИ остановится сам, когда деньги закончатся.")}</p>}
    </section>
  );
}

function Report({ u, days }: { u: Usage; days: number }) {
  const t = useT();
  const [hover, setHover] = useState<number | null>(null);
  if (!u.byStaff.length) return <p className="rounded-lg bg-paper px-5 py-8 text-center text-ink-3">{t("За это время ИИ не работал")}</p>;
  const val = (x: { cost: number; tokensIn?: number; tokensOut?: number; tokens?: number }) => (u.priced ? x.cost : (x.tokens ?? (x.tokensIn ?? 0) + (x.tokensOut ?? 0)));
  const show = (n: number) => (u.priced ? usd(n) : compact(n));
  const max = Math.max(...u.byStaff.map(val), 1);
  // дни без работы тоже стоят на оси
  const end = new Date(), series = Array.from({ length: days }, (_, i) => { const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate() - days + 1 + i)).toISOString().slice(0, 10), r = u.byDay.find((x) => x.day === d); return { day: d, runs: r?.runs ?? 0, v: r ? val(r) : 0 }; });
  const top = Math.max(...series.map((s) => s.v), 1), cur = hover === null ? null : series[hover];
  return (
    <>
      <section className="rounded-lg bg-paper p-5 sm:p-6">
        <h2 className="mb-5 text-[27px]">{t(u.priced ? "Деньги по сотрудникам" : "Токены по сотрудникам")}</h2>
        <ul className="space-y-3">{[...u.byStaff].sort((a, b) => val(b) - val(a)).map((s) => (
          <li key={s.staffId} className="grid grid-cols-[minmax(110px,170px)_minmax(0,1fr)] items-center gap-4" title={t("Запусков: {n}. Токенов: {k}", { n: s.runs, k: num(s.tokensIn + s.tokensOut) })}>
            <span className="flex min-w-0 items-center gap-2.5"><Who p={{ avatar: s.avatar, name: s.name }} size={28} /><span className="truncate font-semibold">{s.name}</span></span>
            <span className="flex items-center gap-3"><span className="h-5  transition-[width] duration-700" style={{ width: `calc((100% - 88px) * ${val(s) / max})`, minWidth: 3, background: paintOf(s.color) }} /><span className="tnum shrink-0 font-semibold">{show(val(s))}</span></span>
          </li>
        ))}</ul>
      </section>
      <section className="rounded-lg bg-paper p-5 sm:p-6">
        <div className="mb-3 flex items-baseline justify-between gap-4"><h2 className="text-[27px]">{t("По дням")}</h2><p className="tnum h-6 text-ink-2" aria-live="polite">{cur && <><b className="text-ink">{show(cur.v)}</b> {day(cur.day)}, {t("запусков: {n}", { n: cur.runs })}</>}</p></div>
        <p className="tnum border-t border-dashed border-line pt-0.5 text-right text-sm text-ink-3">{show(top)}</p>
        <div className="flex h-44 items-end border-b border-ink-3" onMouseLeave={() => setHover(null)}>
          {series.map((s, i) => <button key={s.day} type="button" aria-label={`${day(s.day)}: ${show(s.v)}`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} className="flex h-full min-w-0 flex-1 items-end justify-center px-px focus-visible:outline-offset-[-3px]"><span className="block w-full max-w-6  transition-colors" style={{ height: s.v ? `max(3px, ${(s.v / top) * 100}%)` : 0, background: hover === i ? "var(--color-ink)" : "var(--color-ink-3)" }} /></button>)}
        </div>
        <div className="mt-1.5 flex justify-between text-sm text-ink-3"><span>{day(series[0].day)}</span><span>{day(series[series.length - 1].day)}</span></div>
      </section>
      {u.byModel.length > 0 && (
        <section className="overflow-x-auto rounded-lg bg-paper p-5 sm:p-6"><h2 className="mb-3 text-[27px]">{t("По моделям")}</h2>
          <table className="w-full min-w-[520px] text-left"><thead><tr className="border-b border-line-2">{["Модель", "Запусков", "Токены на вход", "на выход", "Деньги"].map((h, i) => <th key={h} className={i ? "py-2 text-right" : "py-2"}>{t(h)}</th>)}</tr></thead><tbody>{u.byModel.map((m) => <tr key={m.model} className="border-b border-line last:border-0"><td className="py-2.5 font-semibold">{m.model}</td>{[num(m.runs), num(m.tokensIn), num(m.tokensOut), m.cost ? usd(m.cost) : "–"].map((x, i) => <td key={i} className="tnum text-right">{x}</td>)}</tr>)}</tbody></table>
        </section>
      )}
    </>
  );
}
