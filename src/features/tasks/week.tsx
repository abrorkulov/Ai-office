"use client";

import { useState } from "react";
import { CalendarDays, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { when } from "@/shared/format";
import { useI18n, useT } from "@/shared/i18n";
import { Who } from "@/ui/person";
import { Button, Confirm, Empty, Field, IconButton, Input, Modal, Ready, Select, Textarea, Toggle } from "@/ui/kit";
import { useAct, useMe, useOverview, useSchedule, type ScheduleRow } from "../app/data";

const WEEK = [1, 2, 3, 4, 5, 6, 7];
/** Имена дней на языке интерфейса; 5 января 2026 — понедельник. */
const useDays = (weekday: "short" | "long") => {
  const { lang } = useI18n();
  return WEEK.map((d) => new Intl.DateTimeFormat({ ru: "ru-RU", uz: "uz-UZ", en: "en-GB" }[lang], { weekday, timeZone: "UTC" }).format(Date.UTC(2026, 0, 4 + d)));
};
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Неделя: задачи, которые ставятся сами, стоят в своих днях. */
export function Week({ add, onAdd }: { add: boolean; onAdd: (v: boolean) => void }) {
  const t = useT(), q = useSchedule(), days = useDays("long");
  const boss = useMe().data?.role !== "member";
  const [open, setOpen] = useState<string | null>(null);
  const shut = () => { setOpen(null); onAdd(false); };
  const [today] = useState(() => new Date().getDay() || 7);
  const cur = q.data?.find((x) => x.id === open);
  return (
    <>
      <Ready q={q}>
        {(list) => list.length ? (
            <div className="grid gap-2 lg:grid-cols-7 [&>*]:min-w-0">
              {WEEK.map((d) => {
                const own = list.filter((x) => x.days.includes(d));
                return (
                  <section key={d} className={clsx("rounded-lg p-2 lg:min-h-[340px]", d === today ? "bg-paper" : "bg-ground-2/80", !own.length && "max-lg:hidden")}>
                    <h2 className="px-2 pb-2.5 pt-1.5 text-[21px] first-letter:uppercase">{days[d - 1]}</h2>
                    <ul className="still space-y-2">
                      {own.map((x) => (
                        <li key={x.id}>
                          <button type="button" onClick={() => setOpen(x.id)} className={clsx("w-full rounded-md border border-line bg-ground p-3 text-left transition-colors hover:border-line-2 hover:bg-ground-2", !x.enabled && "opacity-55")}>
                            <span className="head tnum block text-[28px]">{clock(x.minute)}</span>
                            <span className="mt-1 block font-semibold leading-snug [overflow-wrap:anywhere]">{x.title}</span>
                            <span className="mt-2.5 flex items-center gap-2 text-sm font-medium"><Who p={x} size={24} /><span className="truncate">{x.enabled ? x.staff : t("На паузе")}</span></span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
        ) : <Empty icon={CalendarDays} title="Расписание пустое" text="Поставьте то, что нужно каждую неделю: сводку, проверку сайта, список забытых сделок" action={boss && <Button onClick={() => onAdd(true)}>{t("Добавить в расписание")}</Button>} />}
      </Ready>
      <Modal open={add || !!cur} onClose={shut} title={cur ? "Задача по расписанию" : "Новая задача по расписанию"}>{(cur || add) && <Form key={cur?.id ?? "new"} row={cur} boss={boss} close={shut} />}</Modal>
    </>
  );
}

function Form({ row, boss, close }: { row?: ScheduleRow; boss: boolean; close: () => void }) {
  const t = useT(), days = useDays("short");
  const staff = (useOverview().data?.staff ?? []).filter((c) => c.kind === "ai");
  const [v, set] = useState({ staffId: row?.staffId ?? "", title: row?.title ?? "", brief: row?.brief ?? "", days: row?.days ?? [1], time: row ? clock(row.minute) : "09:00", enabled: row?.enabled ?? true });
  const tz = row?.tz ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const save = useAct(() => {
    const [h, m] = v.time.split(":").map(Number);
    const body = { staffId: v.staffId || staff[0]?.id, title: v.title, brief: v.brief, days: v.days, minute: h * 60 + m, tz };
    return row ? api.patch(`/schedule/${row.id}`, { ...body, enabled: v.enabled }) : api.post("/schedule", body);
  }, () => close());
  const del = useAct(() => api.del(`/schedule/${row!.id}`), () => close());
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <fieldset disabled={!boss} className="space-y-4">
        {row?.lastError && <p className="rounded-md bg-stop-soft px-4 py-2.5 font-medium">{t(row.lastError)}</p>}
        <Field label="Что делать">{(p) => <Input {...p} required autoFocus={!row} maxLength={200} value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} placeholder={t("Сводка по сделкам за неделю")} />}</Field>
        <Field label="Подробности">{(p) => <Textarea {...p} rows={3} maxLength={6000} value={v.brief} onChange={(e) => set({ ...v, brief: e.target.value })} />}</Field>
        <Field label="Исполнитель">{(p) => <Select {...p} value={v.staffId || staff[0]?.id} onChange={(e) => set({ ...v, staffId: e.target.value })}>{staff.map((c) => <option key={c.id} value={c.id}>{c.name}, {t(c.title)}</option>)}</Select>}</Field>
        <div role="group" aria-label={t("Дни")}><p className="mb-1.5 text-sm font-semibold">{t("Дни")}</p><div className="flex gap-1">{WEEK.map((d) => { const on = v.days.includes(d); return <button key={d} type="button" aria-pressed={on} onClick={() => set({ ...v, days: on ? v.days.filter((x) => x !== d) : [...v.days, d] })} className={clsx("h-11 min-w-0 flex-1 rounded-sm text-sm font-semibold", on ? "bg-ink text-ground" : "bg-ground-2 hover:bg-line-2")}>{days[d - 1]}</button>; })}</div></div>
        <Field label="Время" hint={t("Часовой пояс: {tz}", { tz })}>{(p) => <Input {...p} type="time" required className="!w-36" value={v.time} onChange={(e) => set({ ...v, time: e.target.value })} />}</Field>
        {row && <Toggle checked={v.enabled} onChange={(enabled) => set({ ...v, enabled })} label="Включена" hint={row.enabled && row.nextAt ? t("Следующий запуск: {when}", { when: when(row.nextAt) }) : undefined} />}
      </fieldset>
      {boss && <div className="mt-6 flex items-center justify-between gap-2">{row ? <Confirm title="Убрать из расписания?" text="Уже сделанные задачи останутся." action="Убрать" onYes={() => del.mutateAsync().catch(() => {})}>{(ask) => <IconButton label="Убрать из расписания" onClick={ask}><Trash2 size={19} /></IconButton>}</Confirm> : <span />}<Button type="submit" busy={save.isPending} disabled={!v.days.length || !staff.length}>{t(row ? "Сохранить" : "Добавить")}</Button></div>}
    </form>
  );
}
