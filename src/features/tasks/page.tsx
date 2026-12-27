"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { motion } from "motion/react";
import { CalendarDays, Flag, ListChecks, Plus, Search } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { day, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow } from "@/ui/hooks";
import { Who } from "@/ui/person";
import { Button, Empty, Input, PageHead, Ready, Seg, Tag } from "@/ui/kit";
import { useAct, useBoss, useMe, useOverview, useSchedule, useTasks, type TaskRow } from "../app/data";
import { TASK, progress } from "../team/status";
import { Stream } from "./stream";
import { useComposer } from "./composer";
import { Week } from "./week";

type View = "live" | "board" | "plan" | "done";
const OPEN = ["todo", "running", "review"];
const VIEWS: View[] = ["live", "board", "plan", "done"];
type Pick = "all" | "mine" | "hot" | "late";

export function TasksPage() {
  const t = useT(), router = useRouter(), compose = useComposer(), now = useNow(30_000);
  const v = useSearchParams().get("view") as View | null, view: View = v && VIEWS.includes(v) ? v : "live";
  const q = useTasks(), plan = useSchedule(), team = useOverview().data;
  const [add, setAdd] = useState(false), me = useMe().data, boss = useBoss();
  const [who, setWho] = useState<string | null>(null), [text, setText] = useState(""), [pick, setPick] = useState<Pick>("all");
  const own = team?.staff.find((p) => p.me)?.id, asked = new Set(team?.approvals.map((a) => a.taskId));
  const late = (x: TaskRow) => !!x.dueAt && ["todo", "running"].includes(x.status) && +new Date(x.dueAt) < now;
  const fits: Record<Pick, (x: TaskRow) => boolean> = { all: () => true, mine: (x) => x.staffId === own || x.createdBy === me?.userName, hot: (x) => x.priority === "high", late };
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const base = q.data ?? [], roots = base.filter((x) => !x.parentId);
  const match = (x: TaskRow) => (!who || x.staffId === who) && fits[pick](x) && words.every((w) => `${x.title} ${x.staff} ${x.number}`.toLowerCase().includes(w));
  const all = roots.filter(match), live = all.filter((x) => OPEN.includes(x.status));
  const busy = (team?.staff ?? []).filter((p) => roots.some((x) => x.staffId === p.id));
  const filtered = !!who || !!words.length || pick !== "all";
  const picks = (["mine", "hot", "late"] as const).map((id) => ({ id, label: { mine: "Мои", hot: "Срочные", late: "Просрочены" }[id], n: roots.filter((x) => OPEN.includes(x.status) && fits[id](x)).length }));
  const tools = (
    <>
      <label className="relative w-full sm:w-64"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!pl-11" aria-label={t("Искать задачу")} placeholder={t("Искать задачу")} value={text} onChange={(e) => setText(e.target.value)} /></label>
      <div role="group" aria-label={t("Отбор")} className="flex gap-1.5">{picks.map((p) => <button key={p.id} type="button" aria-pressed={pick === p.id} onClick={() => setPick(pick === p.id ? "all" : p.id)} className={clsx("flex h-9 items-center gap-2 rounded-sm border px-3.5 text-sm font-semibold transition-colors", pick === p.id ? "border-ink bg-ink text-ground" : "border-line-2 text-ink-2 hover:text-ink")}>{t(p.label)}{p.n > 0 && <span className={clsx("tnum", p.id === "late" && pick !== "late" && "text-stop")}>{p.n}</span>}</button>)}</div>
    </>
  );
  return (
    <div className="flex flex-1 flex-col">
      <PageHead title="Задачи">
        <Seg label="Что показать" value={view} onChange={(id) => router.replace(id === "live" ? "/app/tasks" : `/app/tasks?view=${id}`, { scroll: false })} items={[{ id: "live", label: "Лента" }, { id: "board", label: "Доска", count: live.length }, { id: "plan", label: "Расписание", count: plan.data?.length }, { id: "done", label: "Архив" }]} />
        {view === "plan" ? boss && <Button onClick={() => setAdd(true)}><Plus size={19} />{t("Добавить в расписание")}</Button> : <Button className="max-sm:hidden lg:hidden" onClick={() => compose()}><Plus size={19} />{t("Новая задача")}</Button>}
      </PageHead>
      {view !== "plan" && view !== "live" && roots.length > 0 && (
        <div className="mb-4 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3">
          {tools}
          {busy.length > 1 && <div role="group" aria-label={t("Показать задачи сотрудника")} className="no-bar flex gap-0.5 overflow-x-auto sm:ml-auto">{busy.map((p) => <button key={p.id} type="button" title={p.name} aria-label={p.name} aria-pressed={who === p.id} onClick={() => setWho(who === p.id ? null : p.id)} className={clsx("shrink-0 rounded-md p-1 transition-[opacity,background-color]", who === p.id ? "bg-ink" : who ? "opacity-45 hover:opacity-100" : "hover:bg-ground-2")}><Who p={p} size={34} /></button>)}</div>}
        </div>
      )}
      {view === "plan" ? <Week add={add} onAdd={setAdd} /> : (
        <Ready q={q}>
          {() => !roots.length ? <Empty icon={ListChecks} title="Задач пока нет" text="Напишите, что нужно сделать, и выберите, кто этим займётся" action={<Button onClick={() => compose()}>{t("Дать первую задачу")}</Button>} />
            : filtered && !all.length ? <Empty icon={Search} title="Ничего не нашлось" action={<Button look="paper" onClick={() => { setText(""); setPick("all"); setWho(null); }}>{t("Показать все")}</Button>} />
              : view === "live" ? <Stream tools={tools} rows={base.filter((x) => (x.parentId ? !filtered || match(x) : match(x)))} plan={filtered ? (plan.data ?? []).filter((s) => !words.length && pick === "all" && s.staffId === who) : (plan.data ?? [])} staff={team?.staff ?? []} asked={asked} />
                : view === "board" ? <Board rows={all} asked={asked} late={late} />
                  : <Archive rows={all.filter((x) => !OPEN.includes(x.status))} />}
        </Ready>
      )}
    </div>
  );
}

type Col = "todo" | "running" | "wait" | "done";
/** Что значит перенос карточки: пустые места здесь — недопустимые переходы. */
const MOVES: Partial<Record<`${TaskRow["status"]}>${Col}`, string>> = { "todo>running": "start", "review>done": "accept", "review>todo": "return", "done>todo": "reopen", "running>done": "done", "todo>done": "done" };
const moveOf = (x: TaskRow, to: Col) => (MOVES[`${x.status}>${to}`] === "done" && x.kind === "ai" ? undefined : MOVES[`${x.status}>${to}`]);

/** Доска. Карточка сама переезжает, когда меняется состояние работы, и переносится рукой. */
function Board({ rows, asked, late }: { rows: TaskRow[]; asked: Set<string | null>; late: (x: TaskRow) => boolean }) {
  const t = useT(), [held, setHeld] = useState<TaskRow | null>(null), [over, setOver] = useState<Col | null>(null);
  const act = useAct((m: { id: string; action: string }) => api.post(`/tasks/${m.id}/action`, { action: m.action }));
  const needs = (x: TaskRow) => x.status === "review" || (x.status === "running" && asked.has(x.id));
  const cols: { id: Col; title: string; list: TaskRow[]; cap?: number }[] = [
    { id: "todo", title: "Не начаты", list: rows.filter((x) => x.status === "todo") },
    { id: "running", title: "В работе", list: rows.filter((x) => x.status === "running" && !needs(x)) },
    { id: "wait", title: "Ждут вас", list: rows.filter(needs) },
    { id: "done", title: "Приняты", list: rows.filter((x) => x.status === "done"), cap: 6 },
  ];
  return (
    <div className="grid flex-1 items-stretch gap-3 md:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
      {cols.map((c) => {
        const can = !!held && !!moveOf(held, c.id);
        return (
          <section
            key={c.id} aria-label={t(c.title)} onDragOver={(e) => { if (can) { e.preventDefault(); setOver(c.id); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={() => { const action = held && moveOf(held, c.id); if (held && action) act.mutate({ id: held.id, action }); setHeld(null); setOver(null); }}
            className={clsx("rounded-lg border p-2 transition-[background-color,border-color,opacity] duration-200 xl:min-h-[60vh]", over === c.id ? "border-ink bg-ground-2" : can ? "border-dashed border-ink-3 bg-paper" : c.id === "wait" && c.list.length ? "lit border-transparent" : "border-transparent bg-paper", held && !can && "opacity-55")}
          >
            <h2 className="flex items-center gap-2 px-2.5 pb-2.5 pt-1.5 text-[32px]">{t(c.title)}<span className="tnum text-ink-3">{c.list.length || ""}</span></h2>
            <ul className="space-y-2">{c.list.slice(0, c.cap ?? 40).map((x) => <Card key={x.id} x={x} ask={asked.has(x.id)} late={late(x)} onHold={setHeld} />)}</ul>
            {c.cap && c.list.length > c.cap && <Link href="/app/tasks?view=done" className="mt-1 block rounded-sm px-2.5 py-2 text-sm font-semibold text-ink-2 hover:text-ink">{t("Показать все")}</Link>}
            {!c.list.length && <p className="px-2.5 pb-4 pt-1 text-sm text-ink-3">{t("Пусто")}</p>}
          </section>
        );
      })}
    </div>
  );
}

function Card({ x, ask, late, onHold }: { x: TaskRow; ask: boolean; late: boolean; onHold: (x: TaskRow | null) => void }) {
  const t = useT(), step = x.plan.find((s) => s.state === "now"), run = x.status === "running";
  return (
    <motion.li layoutId={`card-${x.id}`} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
      <Link href={`/app/tasks/${x.id}`} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onHold(x); }} onDragEnd={() => onHold(null)} className={clsx("block rounded-md bg-ground p-3.5 transition-transform duration-200 hover:-translate-y-0.5", x.status === "done" && "opacity-80")}>
        <p className="font-semibold leading-snug [overflow-wrap:anywhere]">{x.title}</p>
        {x.trouble ? <p className="mt-1.5 line-clamp-2 text-sm font-medium text-stop">{t(x.trouble)}</p> : run && <p className="mt-1 truncate text-sm text-ink-3">{ask ? t("Нужно ваше решение") : (step?.title ?? t("Составляет план"))}</p>}
        {run && x.plan.length > 0 && <div className="mt-2.5 flex gap-1" aria-hidden>{x.plan.map((s, i) => <span key={i} className={clsx("h-1.5 flex-1 rounded-full", s.state === "done" ? "bg-ink" : s.state === "now" ? "bg-ink/40 motion-safe:animate-[shimmer_1.6s_ease-in-out_infinite]" : "bg-ground-2")} />)}</div>}
        <div className="mt-3 flex items-center gap-2 text-sm text-ink-2">
          <Who p={{ ...x, name: x.staff}} size={26} />
          <span className="truncate font-medium">{x.staff}</span>
          <span className="ml-auto flex shrink-0 items-center gap-2.5 text-xs">{x.priority === "high" && x.status !== "done" && <span className="flex items-center gap-1 font-bold text-stop"><Flag size={13} fill="currentColor" />{t("Срочно")}</span>}{x.dueAt && <span className={clsx("flex items-center gap-1", late && "font-bold text-stop")}><CalendarDays size={13} />{day(x.dueAt)}</span>}</span>
        </div>
      </Link>
    </motion.li>
  );
}

function Archive({ rows }: { rows: TaskRow[] }) {
  const t = useT();
  const [n, more] = useState(25);
  if (!rows.length) return <Empty icon={ListChecks} title="Архив пуст" text="Здесь останутся принятые и отменённые задачи" />;
  return (
    <div>
      <ul className="still">{rows.slice(0, n).map((x) => <li key={x.id}><TaskLine x={x} /></li>)}</ul>
      {rows.length > n && <Button look="ghost" className="mt-1" onClick={() => more(n + 50)}>{t("Показать ещё")}</Button>}
    </div>
  );
}

const TONE = { todo: "plain", running: "ink", review: "wait", done: "go", cancelled: "plain" } as const;
/** Строка задачи: архив и страница сотрудника. */
export function TaskLine({ x, own }: { x: TaskRow; own?: boolean }) {
  const t = useT(), part = progress(x.plan, x.status);
  return (
    <Link href={`/app/tasks/${x.id}`} className="flex items-center gap-3.5 rounded-md px-3 py-2.5 transition-colors hover:bg-ground-2/60">
      {!own && <Who p={{ ...x, name: x.staff }} size={36} />}
      <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{x.title}</b><span className="block truncate text-sm text-ink-3">{own ? when(x.updatedAt) : `${x.staff}, ${when(x.updatedAt)}`}{x.status === "running" && x.plan.length > 0 && ` · ${Math.round(part * 100)}%`}</span></span>
      <Tag tone={x.trouble ? "stop" : TONE[x.status]}>{t(x.trouble ? "Остановилась" : TASK[x.status])}</Tag>
    </Link>
  );
}
