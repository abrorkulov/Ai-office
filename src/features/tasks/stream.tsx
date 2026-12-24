"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Flag, Repeat } from "lucide-react";
import clsx from "clsx";
import { paintOf } from "@/shared/catalog";
import { clock, day, span, weekday } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow, useSize } from "@/ui/hooks";
import { IconButton, Seg } from "@/ui/kit";
import { Who } from "@/ui/person";
import type { Person, ScheduleRow, TaskRow } from "../app/data";
import { TASK } from "../team/status";

const H = 36e5, ROW = 46, LABEL = 220;
const SCALE = { hours: { past: 3 * H, next: 1.4 * H, tick: H / 2 }, day: { past: 16 * H, next: 8 * H, tick: 3 * H }, week: { past: 5 * 24 * H, next: 3 * 24 * H, tick: 24 * H } } as const;
type Scale = keyof typeof SCALE;

type Mark = { key: string; at: number; end: number; row: number; w: number; left: number } & ({ kind: "task"; x: TaskRow } | { kind: "plan"; s: ScheduleRow } | { kind: "due"; x: TaskRow });

/**
 * Лента работ. Время идёт справа налево мимо отметки «сейчас»: слева то, что уже сделано,
 * справа сроки и задачи по расписанию. Полоса задачи растёт, пока сотрудник работает.
 */
export function Stream({ tools, rows, plan, staff, asked }: { /** Поиск и отбор: стоят в одной строке с масштабом. */ tools?: ReactNode; rows: TaskRow[]; plan: ScheduleRow[]; staff: Person[]; asked: Set<string | null> }) {
  const t = useT(), now = useNow(), [box, { w }] = useSize<HTMLDivElement>();
  const [scale, setScale] = useState<Scale>("hours"), [shift, setShift] = useState(0), [over, setOver] = useState<string | null>(null);
  const grab = useRef<{ x: number; shift: number; moved: boolean } | null>(null);
  const { past, next, tick } = SCALE[scale], per = w / (past + next), from = now + shift - past, till = now + shift + next;
  const X = (at: number) => (at - from) * per;

  const lanes = staff.map((p) => {
    const marks: Mark[] = [];
    for (const x of rows) {
      if (x.staffId !== p.id) continue;
      const at = +new Date(x.createdAt), end = x.status === "running" ? now : x.status === "todo" ? at : +new Date(x.completedAt ?? x.updatedAt);
      if (end >= from && at <= till) marks.push({ key: x.id, kind: "task", x, at, end, row: 0, w: 0, left: 0 });
      const due = x.dueAt ? +new Date(x.dueAt) : 0;
      if (due && ["todo", "running"].includes(x.status) && due >= from && due <= till) marks.push({ key: `${x.id}-due`, kind: "due", x, at: due, end: due, row: 0, w: 0, left: 0 });
    }
    for (const s of plan) if (s.staffId === p.id && s.enabled) for (const at of runsOf(s, now, till)) if (at >= from) marks.push({ key: `${s.id}-${at}`, kind: "plan", s, at, end: at, row: 0, w: 0, left: 0 });
    // подпись тоже занимает место: полосы, которые она накрыла бы, уходят в следующий ряд
    const free: number[] = [];
    const placed = marks.sort((a, b) => a.at - b.at).map((m) => {
      const start = Math.max(0, X(m.at)), wide = Math.max(X(m.end) - start, m.kind === "task" && m.x.status === "running" ? 24 : 10);
      // короткая идущая работа растёт влево: её правый край всегда на отметке «сейчас»
      const left = m.kind === "task" && m.x.status === "running" ? Math.max(0, X(m.end) - wide) : start, full = left + (wide > LABEL ? wide : wide + LABEL);
      let row = free.findIndex((f) => f <= left);
      if (row < 0) row = free.length;
      free[row] = full + 12;
      return { ...m, row, left, w: wide };
    });
    return { p, marks: placed, rows: Math.max(1, free.length) };
  }).filter((l) => l.marks.length).sort((a, b) => busy(b.p, rows) - busy(a.p, rows));

  const ticks: number[] = [], zone = new Date().getTimezoneOffset() * 60_000;
  for (let x = Math.ceil((from - zone) / tick) * tick + zone; x < till; x += tick) ticks.push(x);
  const every = Math.max(1, Math.ceil((scale === "week" ? 84 : 62) / (tick * per || 1)));
  const go = (k: number) => setShift((s) => s + k * (past + next) * 0.5);

  return (
    <section className="flex flex-1 flex-col lg:-mr-10">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3 pb-4 lg:pr-10">
        {tools}
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
        <Seg label="Масштаб" value={scale} onChange={(s) => { setScale(s); setShift(0); }} items={[{ id: "hours", label: "Часы" }, { id: "day", label: "Сутки" }, { id: "week", label: "Неделя" }]} />
        <div className="flex items-center gap-1"><IconButton label="Раньше" onClick={() => go(-1)}><ChevronLeft size={20} /></IconButton><button type="button" disabled={!shift} onClick={() => setShift(0)} className="h-9 rounded-sm px-3 font-semibold text-ink-2 enabled:text-ink enabled:hover:bg-ground-2 disabled:opacity-50">{t("Сейчас")}</button><IconButton label="Позже" onClick={() => go(1)}><ChevronRight size={20} /></IconButton></div>
        </div>
      </header>
      <div className="relative grid flex-1 border-t border-line-2 grid-cols-[56px_minmax(0,1fr)] md:grid-cols-[210px_minmax(0,1fr)]">
        <ul className="relative z-10 pt-24">
          {lanes.map((l) => (
            <li key={l.p.id} className="border-t border-line last:border-b" style={{ height: l.rows * ROW + 14 }}>
              <Link href={`/app/team/${l.p.id}`} className="flex h-full max-h-[60px] items-center gap-3 pr-3"><Who p={l.p} size={36} /><span className="min-w-0 max-md:hidden"><b className="block truncate leading-tight">{l.p.name}</b><span className="block truncate text-sm text-ink-3">{t(l.p.title)}</span></span></Link>
            </li>
          ))}
        </ul>
        <div
          ref={box} className="relative cursor-grab touch-pan-y select-none overflow-hidden pt-24 active:cursor-grabbing"
          onPointerDown={(e) => { if (e.button === 0) grab.current = { x: e.clientX, shift, moved: false }; }}
          onPointerMove={(e) => { const g = grab.current; if (!g) return; const d = e.clientX - g.x; if (!g.moved && Math.abs(d) < 6) return; if (!g.moved) e.currentTarget.setPointerCapture(e.pointerId); g.moved = true; setShift(g.shift - d / per); }}
          onPointerUp={() => { const g = grab.current; if (g && !g.moved) grab.current = null; else setTimeout(() => (grab.current = null)); }}
          onPointerCancel={() => (grab.current = null)}
          onClickCapture={(e) => { if (grab.current?.moved) { e.preventDefault(); e.stopPropagation(); } }}
        >
          {w > 0 && (
            <>
              {/* будущее чуть темнее прошлого: видно, где ещё ничего не случилось */}
              <div className="absolute inset-y-0 right-0 bg-paper" style={{ left: Math.max(0, X(now)) }} />
              {ticks.filter((x) => Math.round((x - zone) / tick) % every === 0).map((x) => <div key={x} className="absolute inset-y-0 border-l border-line/70" style={{ left: X(x) }}><span className="tnum absolute left-2 top-[74px] whitespace-nowrap text-xs text-ink-3">{scale === "week" || new Date(x).getHours() + new Date(x).getMinutes() === 0 ? `${weekday(x)}, ${day(new Date(x))}` : clock(x)}</span></div>)}
              {X(now) > 0 && X(now) < w && <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink" style={{ left: X(now) }}><span className={clsx("sign absolute top-1.5 [font-variant-numeric:tabular-nums] whitespace-nowrap leading-none", w < 420 ? "text-[46px]" : "text-[72px]", X(now) > w * 0.6 ? "right-3" : "left-3")}>{clock(now, true)}</span></div>}
              {lanes.map((l) => (
                <div key={l.p.id} className="relative border-t border-line last:border-b" style={{ height: l.rows * ROW + 14 }}>
                  {l.marks.map((m) => m.kind === "task"
                    ? <Strip key={m.key} m={m} left={m.left} X={X} color={paintOf(l.p.color)} ask={asked.has(m.x.id)} open={over === m.key} onOver={setOver} now={now} edge={w} />
                    : <Flagged key={m.key} m={m} left={m.left} late={m.at < now} />)}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      {!lanes.length && <p className="px-5 pb-16 pt-6 text-center text-ink-2">{t("В это время ничего не было. Отпустите назад или смените масштаб")}</p>}
      <footer className="flex flex-wrap gap-x-6 gap-y-2 py-4 text-sm text-ink-2">
        <span className="flex items-center gap-2"><i className="h-3 w-7 rounded-[1px] bg-ink/70" />{t("Сделанный шаг")}</span>
        <span className="flex items-center gap-2"><i className="h-3 w-7 rounded-[1px] bg-sun" />{t("Ждёт вас")}</span>
        <span className="flex items-center gap-2"><i className="h-3 w-7 rounded-[1px] border border-dashed border-ink-3" />{t("Ещё впереди")}</span>
        <span className="flex items-center gap-2"><Repeat size={14} />{t("По расписанию")}</span>
        <span className="flex items-center gap-2"><Flag size={14} />{t("Срок")}</span>
      </footer>
    </section>
  );
}

const busy = (p: Person, rows: TaskRow[]) => rows.reduce((n, x) => (x.staffId !== p.id ? n : Math.max(n, x.status === "running" ? 3 : x.status === "review" ? 2 : 1)), 0) + (p.lead ? 0.5 : 0);

/** Запуски расписания от следующего до края ленты. */
function runsOf(s: ScheduleRow, now: number, till: number) {
  const first = +new Date(s.nextAt), out: number[] = [];
  for (let i = 0; i < 40 && out.length < 12; i++) {
    const at = first + i * 24 * H;
    if (at > till) break;
    if (at >= now && (i === 0 || s.days.includes(new Date(at).getDay() || 7))) out.push(at);
  }
  return out;
}

function Strip({ m, left, X, color, ask, open, onOver, now, edge }: { m: Extract<Mark, { kind: "task" }>; left: number; X: (at: number) => number; color: string; ask: boolean; open: boolean; onOver: (k: string | null) => void; now: number; edge: number }) {
  const t = useT(), { x } = m, run = x.status === "running", hot = ask || x.status === "review", bad = !!x.trouble;
  const inside = m.w > LABEL, step = x.plan.find((s) => s.state === "now"), rest = run ? x.plan.filter((s) => s.state !== "done").length : 0;
  // границы шагов там, где их действительно закончили
  const cuts = x.plan.flatMap((s) => (s.at && +new Date(s.at) > m.at && +new Date(s.at) < m.end ? [X(+new Date(s.at)) - left] : [])).filter((c) => c > 3 && c < m.w - 3);
  const fill = bad ? "var(--color-stop)" : hot ? "var(--color-sun)" : color;
  const flip = left > edge * 0.55;
  return (
    <Link
      href={`/app/tasks/${x.id}`} draggable={false} aria-label={`${x.title}. ${t(ask ? "Ждёт вас" : TASK[x.status])}`}
      onMouseEnter={() => onOver(m.key)} onMouseLeave={() => onOver(null)} onFocus={() => onOver(m.key)} onBlur={() => onOver(null)}
      className={clsx("group absolute flex h-8 items-center", open ? "z-30" : "z-10")} style={{ left, top: m.row * ROW + 14 }}
    >
      <span className={clsx("relative block h-8 shrink-0 overflow-hidden rounded-sm transition-[filter] group-hover:brightness-115", x.status === "cancelled" && "opacity-40", x.status === "todo" && !bad && "border-2")} style={{ width: m.w, background: x.status === "todo" && !bad ? "transparent" : `color-mix(in oklab, ${fill} ${hot || bad || run ? 100 : 40}%, var(--color-ground))`, borderColor: color }}>
        {cuts.map((c) => <i key={c} className="absolute inset-y-0 w-0.5 bg-ground" style={{ left: c }} />)}
        {run && !ask && <i className="absolute inset-y-0 right-0 w-1/4 max-w-24 motion-safe:animate-[beacon_1.8s_ease-in-out_infinite]" style={{ background: `linear-gradient(90deg, transparent, var(--color-ink))` }} />}
        {inside && <span className={clsx("absolute inset-0 flex items-center truncate px-3 text-sm font-semibold", hot || bad || run ? "text-[#12100c]" : "text-ink")}><span className="truncate">{x.title}</span></span>}
      </span>
      {rest > 0 && !ask && <span aria-hidden className="ml-1 flex shrink-0 gap-1">{Array.from({ length: Math.min(rest, 6) }, (_, i) => <i key={i} className="h-8 w-5 rounded-sm border border-dashed" style={{ borderColor: `color-mix(in oklab, ${color} 60%, transparent)` }} />)}</span>}
      {!inside && <span className="ml-2 max-w-[200px] truncate text-sm font-medium text-ink-2 group-hover:text-ink">{x.title}</span>}
      {open && (
        <span className={clsx("pointer-events-none absolute top-10 z-40 block w-[280px] rounded-md bg-ink p-4 text-ground [--color-ink-2:var(--color-ground)] [--color-ink-3:var(--color-ground)] [--color-stop:#98220f] motion-safe:animate-[arrive_.22s_var(--ease-out-soft)]", flip ? "right-0" : "left-0")}>
          <b className="block leading-snug">{x.title}</b>
          <span className="mt-1 block text-sm text-ink-3">{clock(m.at)}{run ? ` · ${t("идёт {time}", { time: span(now - m.at) })}` : x.status !== "todo" ? ` · ${span(m.end - m.at)}` : ""} · {t(ask ? "Ждёт вас" : TASK[x.status])}</span>
          {x.trouble ? <span className="mt-2 block text-sm font-medium text-stop">{t(x.trouble)}</span> : x.plan.length > 0 && <span className="mt-3 block space-y-1.5">{x.plan.map((s, i) => <span key={i} className={clsx("flex items-center gap-2 text-sm", s.state === "todo" && "opacity-65")}><i className={clsx("size-2 shrink-0 rounded-full", s.state === "done" ? "bg-ground" : s.state === "now" ? "bg-ground motion-safe:animate-[beacon_1.4s_ease-in-out_infinite]" : "border border-ground")} /><span className="truncate">{s.title}</span></span>)}</span>}
          {run && !x.plan.length && !step && <span className="mt-2 block text-sm text-ink-2">{t("Составляет план")}</span>}
        </span>
      )}
    </Link>
  );
}

function Flagged({ m, left, late }: { m: Exclude<Mark, { kind: "task" }>; left: number; late: boolean }) {
  const t = useT(), due = m.kind === "due", title = due ? m.x.title : m.s.title;
  const body = <>{due ? <Flag size={14} fill={late ? "currentColor" : "none"} className="shrink-0" /> : <Repeat size={14} className="shrink-0" />}<span className="tnum shrink-0 font-semibold">{clock(m.at)}</span><span className="truncate">{title}</span></>;
  const cls = clsx("absolute z-10 flex h-8 max-w-[190px] items-center gap-2 rounded-sm border border-dashed px-2.5 text-sm transition-colors", late ? "border-stop text-stop" : "border-line-2 text-ink-2 hover:border-ink-3 hover:text-ink"), at = { left, top: m.row * ROW + 14 };
  return <Link draggable={false} className={cls} style={at} title={due ? t(late ? "Срок прошёл" : "Срок") : t("По расписанию")} href={due ? `/app/tasks/${m.x.id}` : "/app/tasks?view=plan"}>{body}</Link>;
}
