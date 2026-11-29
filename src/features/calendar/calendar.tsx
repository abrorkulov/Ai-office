"use client";

import { useMemo, useState } from "react";
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { useT } from "@/shared/i18n";
import { Button, IconButton, Modal, PageHead, Portrait } from "@/ui/kit";
import { useSprints, useTasks, type Task } from "../app/data";
import { TaskDetail } from "../tasks/tasks";

const PRIORITY: Record<string, string> = { high: "#f43f5e", normal: "#5b5bd6", low: "#94a3b8" };
const WEEK = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

/** Календарь сроков: задачи по дням, полосы спринтов, просроченное подсвечено. */
export function CalendarPage() {
  const t = useT();
  const tasks = useTasks().data ?? [], sprints = useSprints().data ?? [];
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [today] = useState(() => new Date());
  const [open, setOpen] = useState<Task | null>(null), [only, setOnly] = useState<"all" | "open">("open");
  const days = useMemo(() => {
    const out: Date[] = [];
    for (let d = startOfWeek(month, { weekStartsOn: 1 }); d <= endOfWeek(endOfMonth(month), { weekStartsOn: 1 }); d = addDays(d, 1)) out.push(d);
    return out;
  }, [month]);
  const dated = tasks.filter((x) => x.dueAt && (only === "all" || !["done", "cancelled"].includes(x.status)));
  const overdue = dated.filter((x) => new Date(x.dueAt!) < today && !["done", "cancelled"].includes(x.status)).length;
  const monthName = t(["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"][month.getMonth()]);

  return (
    <>
      <PageHead title="Календарь" text={overdue ? t("Просрочено задач: {n}", { n: overdue }) : undefined}>
        <div role="group" className="flex rounded-md border border-line-2 bg-panel p-0.5">
          {(["open", "all"] as const).map((k) => <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(k)} className={clsx("h-7 rounded px-2.5 text-[13px]", only === k ? "bg-ink text-white" : "text-ink-2 hover:bg-sunk")}>{t(k === "open" ? "Открытые" : "Все")}</button>)}
        </div>
        <div className="flex items-center gap-1 rounded-md border border-line-2 bg-panel p-0.5">
          <IconButton label="Предыдущий месяц" onClick={() => setMonth((m) => addMonths(m, -1))}><ChevronLeft size={16} /></IconButton>
          <span className="tnum min-w-36 text-center text-[13.5px] font-medium">{monthName} {month.getFullYear()}</span>
          <IconButton label="Следующий месяц" onClick={() => setMonth((m) => addMonths(m, 1))}><ChevronRight size={16} /></IconButton>
        </div>
        <Button onClick={() => setMonth(startOfMonth(new Date()))}>{t("Сегодня")}</Button>
      </PageHead>

      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <div className="grid min-w-[760px] grid-cols-7 border-b border-line bg-page">
          {WEEK.map((d, i) => <div key={d} className={clsx("px-3 py-2 text-[12px] font-medium", i > 4 ? "text-ink-3" : "text-ink-2")}>{t(d)}</div>)}
        </div>
        <div className="grid min-w-[760px] grid-cols-7">
          {days.map((d, i) => {
            const here = dated.filter((x) => isSameDay(new Date(x.dueAt!), d));
            const sprint = sprints.find((s) => s.status !== "planned" && new Date(s.startsAt) <= d && d <= new Date(s.endsAt));
            const isToday = isSameDay(d, today);
            return (
              <div key={i} className={clsx("min-h-[118px] border-line p-1.5", i % 7 !== 6 && "border-r", i < days.length - 7 && "border-b", !isSameMonth(d, month) && "bg-page/60")}>
                <div className="flex items-center justify-between px-1">
                  <span className={clsx("tnum grid size-6 place-items-center rounded-full text-[12px]", isToday ? "bg-brand font-semibold text-white" : isSameMonth(d, month) ? "text-ink-2" : "text-ink-3/60")}>{format(d, "d")}</span>
                  {sprint && <span className="h-1 w-8 rounded-full" style={{ background: sprint.status === "active" ? "#5b5bd6" : "#cfd2e6" }} title={sprint.name} />}
                </div>
                <ul className="mt-1 space-y-1">
                  {here.slice(0, 3).map((x) => {
                    const late = new Date(x.dueAt!) < today && !["done", "cancelled"].includes(x.status);
                    return (
                      <li key={x.id}>
                        <button type="button" onClick={() => setOpen(x)} className={clsx("flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-[11.5px] leading-tight transition-colors", late ? "bg-bad-soft text-bad hover:bg-bad-soft/70" : x.status === "done" ? "text-ink-3 line-through hover:bg-sunk" : "bg-sunk hover:bg-brand-soft")}>
                          <i className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: late ? "#f43f5e" : PRIORITY[x.priority] }} />
                          <span className="min-w-0 flex-1 truncate">{x.title}</span>
                          <Portrait avatar={x.avatar} name={x.assignee} size={14} />
                        </button>
                      </li>
                    );
                  })}
                  {here.length > 3 && <li className="px-1.5 text-[11px] text-ink-3">{t("ещё {n}", { n: here.length - 3 })}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-3 flex flex-wrap gap-4 text-[12px] text-ink-3">
        <span className="flex items-center gap-1.5"><i className="h-3 w-[3px] rounded-full bg-[#f43f5e]" />{t("срочно или просрочено")}</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-[3px] rounded-full bg-brand" />{t("обычная")}</span>
        <span className="flex items-center gap-1.5"><i className="h-1 w-6 rounded-full bg-brand" />{t("идёт спринт")}</span>
      </p>
      {open && <Modal open onClose={() => setOpen(null)} title={open.title} wide><TaskDetail t={open} onDone={() => setOpen(null)} /></Modal>}
    </>
  );
}
