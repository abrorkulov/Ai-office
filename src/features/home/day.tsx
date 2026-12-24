"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ChevronLeft, ChevronRight, ClipboardCopy } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { paintOf } from "@/shared/catalog";
import { clock, day, span, usd, weekday } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow, useSize } from "@/ui/hooks";
import { Button, IconButton, Loading } from "@/ui/kit";
import { Who } from "@/ui/person";
import { useDay, useSchedule, type DayData, type Overview, type ScheduleRow } from "../app/data";
import { verbOf } from "../tasks/events";

const HOUR = 36e5;
type Kind = "done" | "ask" | "bad" | "rest";
const LOOK: Record<Kind, { label: string; color: string }> = {
  done: { label: "Сделано", color: "var(--color-go)" },
  ask: { label: "Нужно решение", color: "var(--color-sun)" },
  bad: { label: "Сбои и возвраты", color: "var(--color-stop)" },
  rest: { label: "Остальное", color: "var(--color-ink-3)" },
};
const kindOf = (type: string): Kind =>
  /^task\.(ready|accept|done)$/.test(type) ? "done" : type === "signal.asked" ? "ask" : /^(run\.failed|task\.return|signal\.red|monitor\.down|down)$/.test(type) ? "bad" : "rest";

interface Row { id: string; at: number; type: string; kind: Kind; who: string; subject: string; staffId: string | null; taskId: string | null }
const rowsOf = (d: DayData): Row[] => [
  ...d.events.map((e) => ({ id: e.id, at: +new Date(e.at), type: e.type, kind: kindOf(e.type), who: e.who, subject: e.subject, staffId: e.staffId, taskId: e.taskId })),
  ...d.down.map((x) => ({ id: x.id, at: +new Date(x.at), type: "down", kind: "bad" as const, who: x.name, subject: x.error ?? "", staffId: null, taskId: null })),
].sort((a, b) => b.at - a.at);

const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
/** Точка на циферблате: полночь сверху, день идёт по часовой стрелке. */
const point = (c: number, r: number, k: number) => [c + r * Math.sin(k * 2 * Math.PI), c - r * Math.cos(k * 2 * Math.PI)] as const;
function arc(c: number, r: number, a: number, b: number) {
  const [x1, y1] = point(c, r, a), [x2, y2] = point(c, r, Math.min(b, a + 0.9999));
  return `M${x1},${y1} A${r},${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${x2},${y2}`;
}

/** День компании на круглом циферблате: события по краю, работа каждого ИИ внутри. */
export function CompanyDay({ o }: { o: Overview }) {
  const t = useT(), now = useNow(1000), today = iso(new Date(now)), tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [picked, setDate] = useState<string | null>(null), [hour, setHour] = useState<number | null>(null);
  const date = picked ?? today, live = date === today;
  const q = useDay(date, tz, live), recent = useDay(today, tz, true).data, plan = useSchedule().data ?? [];
  const go = (to: string) => { setHour(null); setDate(to >= today ? null : to); };
  const move = (n: number) => { const [y, m, d] = date.split("-").map(Number); go(iso(new Date(y, m - 1, d + n))); };
  const d = q.data;
  if (!d) return q.error ? <p className="rounded-lg bg-paper p-6 text-stop">{t(q.error.message)}</p> : <Loading rows={6} />;
  const rows = rowsOf(d).map((r) => (r.type === "down" ? { ...r, subject: t(r.subject) } : /^monitor\.(down|up)$/.test(r.type) ? { ...r, who: t(r.who) } : r)), from = +new Date(d.from), ahead = live ? plan.filter((p) => p.enabled && +new Date(p.nextAt) > now && +new Date(p.nextAt) < from + d.hours * HOUR).sort((a, b) => a.nextAt.localeCompare(b.nextAt)) : [];
  const shown = hour === null ? rows : rows.filter((r) => Math.floor((r.at - from) / HOUR) === hour);
  const title = live ? t("Сегодня") : `${weekday(from)}, ${day(new Date(from))}`;
  const copy = () => {
    const text = [title, ...sums(d).map((s) => `${t(s.label)}: ${s.text}`), "", ...[...rows].reverse().filter((r) => r.kind !== "rest").map((r) => `${clock(r.at)} ${r.who}: ${t(verbOf(r.type))}${r.subject && `: ${r.subject}`}`)].join("\n");
    navigator.clipboard.writeText(text).then(() => toast.success(t("Отчёт скопирован")), () => toast.error(t("Не удалось скопировать")));
  };
  return (
    <section>
      <header className="flex flex-wrap items-center gap-2 border-t border-line-2 pt-4">
        <h2 className="mr-auto text-[56px] first-letter:uppercase max-sm:w-full">{title}</h2>
        <IconButton label="Предыдущий день" onClick={() => move(-1)}><ChevronLeft size={20} /></IconButton>
        <input type="date" aria-label={t("Выбрать день")} max={today} value={date} onChange={(e) => e.target.value && go(e.target.value)} className="tnum h-10 rounded-md border border-line-2 bg-ground px-3 font-semibold" />
        <IconButton label="Следующий день" disabled={live} onClick={() => move(1)}><ChevronRight size={20} /></IconButton>
        <Button look="paper" onClick={copy}><ClipboardCopy size={17} /><span className="max-sm:sr-only">{t("Скопировать отчёт")}</span></Button>
      </header>
      <div className={clsx("grid transition-opacity lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]", q.isPlaceholderData && "opacity-50")}>
        <div className="min-w-0 py-4 lg:-ml-4 lg:pr-8">
          <Dial key={d.from} d={d} rows={rows} now={live ? now : null} ahead={ahead} hour={hour} onHour={setHour} title={title} />
          <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-1.5 text-sm text-ink-2">
            {(Object.keys(LOOK) as Kind[]).map((k) => <li key={k} className="flex items-center gap-2"><i className="h-3 w-1.5 rounded-[2px]" style={{ background: LOOK[k].color }} />{t(LOOK[k].label)}</li>)}
            {ahead.length > 0 && <li className="flex items-center gap-2"><i className="size-2.5 rounded-full border-2 border-ink-2" />{t("По расписанию")}</li>}
          </ul>
        </div>
        <div className="flex min-w-0 flex-col">
          <dl className="grid grid-cols-2 border-b border-line sm:grid-cols-3">
            {sums(d).map((s, i) => <div key={s.label} className={clsx("border-line py-4 pr-4", i >= 3 && "sm:border-t", i >= 2 && "max-sm:border-t")}><dt className="text-sm text-ink-3">{t(s.label)}</dt><dd className={clsx("head flex h-[clamp(46px,4.1vw,66px)] items-end pb-0.5 whitespace-nowrap", s.text.length > 6 ? "text-[clamp(30px,2.3vw,40px)]" : "text-[clamp(44px,3.9vw,64px)]")}>{s.text}</dd><dd className="tnum text-xs text-ink-3">{s.diff ? t("накануне {n}", { n: s.prev }) : t("как накануне")}</dd></div>)}
          </dl>
          <div className="flex items-center justify-between gap-3 pb-1 pt-5"><h3 className="text-[34px]">{hour === null ? t("Что произошло") : `${clock(from + hour * HOUR)}–${clock(from + (hour + 1) * HOUR)}`}</h3>{hour !== null && <Button look="ghost" size="sm" onClick={() => setHour(null)}>{t("Весь день")}</Button>}</div>
          <ol className="min-h-40 flex-1 overflow-y-auto pb-4 pr-2 lg:h-0">
            {hour === null && ahead.map((p) => <li key={p.id} className="flex gap-3.5 py-2 text-ink-3"><span className="tnum w-11 shrink-0 text-sm leading-6">{clock(p.nextAt)}</span><i className="mt-2 size-2 shrink-0 rounded-full border-2 border-ink-3" /><Link href="/app/tasks?view=plan" className="min-w-0 truncate hover:underline">{t("Начнётся по расписанию: {title}", { title: p.title })}</Link></li>)}
            {shown.map((r) => { const p = o.staff.find((s) => s.id === r.staffId); return (
              <li key={r.id} className="flex gap-3.5 py-2 motion-safe:animate-arrive">
                <span className="tnum w-11 shrink-0 text-sm leading-6 text-ink-3">{clock(r.at)}</span><i className="mt-2 size-2 shrink-0 rounded-full" style={{ background: LOOK[r.kind].color }} />
                <span className="min-w-0 [overflow-wrap:anywhere]">{p && <Who p={p} size={20} className="mr-1.5 !inline-grid align-[-4px]" />}<b>{r.who}</b> <span className="text-ink-2">{t(verbOf(r.type))}</span>{r.subject && <>{": "}{r.taskId ? <Link href={`/app/tasks/${r.taskId}`} className="underline decoration-line-2 underline-offset-3 hover:decoration-ink">{r.subject}</Link> : r.subject}</>}</span>
              </li>
            ); })}
            {!shown.length && <li className="py-6 text-ink-3">{t(hour === null ? "В этот день событий не было" : "В этот час событий не было")}</li>}
          </ol>
        </div>
      </div>
      {recent && <Strip d={recent} date={date} onPick={go} />}
    </section>
  );
}

function sums(d: DayData) {
  const n = (v: number) => String(v), of = (label: string, k: "ready" | "accepted" | "returned" | "decided" | "docs" | "seconds" | "cost", show: (v: number) => string = n) => { const a = d.now[k] ?? 0, b = d.prev[k] ?? 0; return { label, text: a ? show(a) : show === n ? "0" : k === "cost" ? usd(0) : "0", diff: a - b, prev: b ? show(b) : "0" }; };
  return [of("Работ сдано", "ready"), of("Принято", "accepted"), of("Возвращено", "returned"), of("Решений принято", "decided"), of("ИИ работали", "seconds", (v) => span(v * 1000)), d.now.cost === null ? of("Документов", "docs") : of("Потрачено", "cost", usd)];
}

function Dial({ d, rows, now, ahead, hour, onHour, title }: { d: DayData; rows: Row[]; now: number | null; ahead: ScheduleRow[]; hour: number | null; onHour: (h: number | null) => void; title: string }) {
  const t = useT(), calm = useReducedMotion(), [box, { w }] = useSize<HTMLDivElement>();
  const [over, setOver] = useState<number | null>(null), [run, setRun] = useState<DayData["runs"][number] | null>(null);
  const size = Math.min(w, 760), c = size / 2, from = +new Date(d.from), all = d.hours * HOUR, k = (x: number) => Math.min(1, Math.max(0, (x - from) / all));
  const bar = c * 0.17, base = c - 25 - bar, hole = c * 0.4;
  // событий может быть много: собираем их по четверти часа
  const bins = new Map<number, Record<Kind, number>>();
  for (const r of rows) { const i = Math.floor((r.at - from) / (HOUR / 4)), b = bins.get(i) ?? { done: 0, ask: 0, bad: 0, rest: 0 }; b[r.kind]++; bins.set(i, b); }
  const top = Math.max(2, ...[...bins.values()].map((b) => b.done + b.ask + b.bad + b.rest)), n = d.hours * 4;
  const crew = [...new Map(d.runs.map((r) => [r.staffId, r])).values()], pitch = Math.min(17, (base - 9 - hole) / Math.max(1, crew.length));
  const look = over ?? hour, seen = look === null ? null : rows.filter((r) => Math.floor((r.at - from) / HOUR) === look).length;
  const hourAt = (e: React.PointerEvent | React.MouseEvent) => { const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; if (Math.hypot(x, y) < hole * 0.8) return null; const a = Math.atan2(x, -y) / (2 * Math.PI); return Math.min(d.hours - 1, Math.floor((a < 0 ? a + 1 : a) * d.hours)); };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (e.key === "Escape") onHour(null);
    else if (step) { e.preventDefault(); onHour(((hour ?? (step > 0 ? -1 : d.hours)) + step + d.hours) % d.hours); }
  };
  return (
    <div ref={box} className="flex justify-center">
      {size > 0 && (
        <div className="relative" style={{ width: size, height: size }}>
          <svg
            width={size} height={size} role="slider" tabIndex={0} aria-label={t("Час дня")} aria-valuemin={0} aria-valuemax={d.hours - 1} aria-valuenow={hour ?? 0} aria-valuetext={hour === null ? t("Весь день") : clock(from + hour * HOUR)}
            className="cursor-pointer touch-manipulation rounded-full outline-offset-4" onKeyDown={key} onPointerMove={(e) => e.pointerType === "mouse" && setOver(hourAt(e))} onPointerLeave={() => setOver(null)} onClick={(e) => { const h = hourAt(e); onHour(h === hour ? null : h); }}
          >
            <circle cx={c} cy={c} r={base + bar} fill="var(--color-paper)" />
            {/* прошедшая часть дня светлее */}
            <motion.path d={arc(c, (base + hole) / 2, 0, now ? Math.max(0.001, k(now)) : 1)} fill="none" stroke="var(--color-ground-2)" strokeOpacity={0.55} strokeWidth={base - hole} initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.3, 0.7, 0.2, 1] }} />
            {look !== null && <path d={arc(c, (base + bar + hole) / 2, look / d.hours, (look + 1) / d.hours)} fill="none" stroke="var(--color-ink)" strokeOpacity={0.09} strokeWidth={base + bar - hole} />}
            {Array.from({ length: d.hours }, (_, i) => { const [x1, y1] = point(c, base + bar, i / d.hours), [x2, y2] = point(c, base + bar - (i % 6 ? 5 : 10), i / d.hours), [x, y] = point(c, c - 11, i / d.hours); return <g key={i}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-line-2)" strokeWidth={i % 6 ? 1 : 2} />{i % 3 === 0 && <text x={x} y={y} dy="0.36em" textAnchor="middle" className="tnum" fontSize={13} fontWeight={i % 6 ? 500 : 700} fill={i % 6 ? "var(--color-ink-3)" : "var(--color-ink-2)"}>{new Date(from + i * HOUR).getHours()}</text>}</g>; })}
            {crew.map((p, i) => { const r = base - 9 - pitch * (i + 0.5); return (
              <g key={p.staffId}>
                <circle cx={c} cy={c} r={r} fill="none" stroke="var(--color-line-2)" strokeOpacity={0.45} />
                {d.runs.filter((x) => x.staffId === p.staffId).map((x) => { const a = k(+new Date(x.startedAt!)), b = Math.max(a + 0.007, k(x.finishedAt ? +new Date(x.finishedAt) : now ?? from + all)); return <motion.path key={x.id} d={arc(c, r, a, b)} fill="none" stroke={paintOf(p.color)} strokeWidth={Math.max(3, pitch * 0.62)} strokeLinecap="round" strokeOpacity={x.status === "waiting" ? 0.4 : 1} initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, delay: 0.25 + a * 0.8 }} onPointerEnter={() => setRun(x)} onPointerLeave={() => setRun(null)} />; })}
              </g>
            ); })}
            {[...bins].map(([i, b]) => { let r = base; const a = i / n, pad = 0.00075; return <motion.g key={i} initial={calm ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 + a * 0.9, duration: 0.3 }}>{(["done", "ask", "bad", "rest"] as Kind[]).map((s) => { if (!b[s]) return null; const h = (b[s] / top) * (bar - 8), mid = r + h / 2; r += h + 1.5; return <path key={s} d={arc(c, mid, a + pad, a + 1 / n - pad)} fill="none" stroke={LOOK[s].color} strokeWidth={h} />; })}</motion.g>; })}
            {ahead.map((p) => { const [x, y] = point(c, base + 9, k(+new Date(p.nextAt))); return <circle key={p.id} cx={x} cy={y} r={5} fill="var(--color-ground)" stroke="var(--color-ink-2)" strokeWidth={2}><title>{`${clock(p.nextAt)} ${p.title}`}</title></circle>; })}
            {now && (() => { const [x1, y1] = point(c, hole, k(now)), [x2, y2] = point(c, base + bar + 3, k(now)); return <g><line x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-ink)" strokeWidth={3} /><circle cx={x2} cy={y2} r={6} fill="var(--color-ink)" />{!calm && <circle cx={x2} cy={y2} r={5} fill="none" stroke="var(--color-ink)"><animate attributeName="r" values="5;15" dur="2s" repeatCount="indefinite" /><animate attributeName="opacity" values=".8;0" dur="2s" repeatCount="indefinite" /></circle>}</g>; })()}
            <circle cx={c} cy={c} r={hole} fill="var(--color-ground)" />
          </svg>
          <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center" style={{ width: hole * 1.6 }}>
            {run ? <><Who p={run} size={size > 420 ? 52 : 34} className="!rounded-full" /><b className="mt-1.5 max-w-full truncate leading-tight">{run.name}</b><span className="line-clamp-2 text-xs text-ink-2">{run.title}</span><span className="tnum mt-0.5 text-xs text-ink-3">{clock(run.startedAt!)}, {span(+new Date(run.finishedAt ?? now ?? from + all) - +new Date(run.startedAt!))}</span></>
              : look !== null ? <><b className="head tnum text-[clamp(18px,2.2vw,26px)] leading-tight">{clock(from + look * HOUR)}</b><span className="mt-1 text-sm text-ink-2">{t("Событий: {n}", { n: seen ?? 0 })}</span></>
              : <><b className="head text-[clamp(48px,6.6vw,104px)] !leading-[0.85]">{now ? clock(now) : d.now.ready}</b><span className="mt-2 text-sm text-ink-2">{now ? t("Событий: {n}", { n: rows.length }) : t("работ сдано")}</span>{!now && <span className="text-xs text-ink-3">{title}</span>}</>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Последние три недели: высота столбика — сколько было событий, светлая часть — сданные работы. */
function Strip({ d, date, onPick }: { d: DayData; date: string; onPick: (date: string) => void }) {
  const t = useT(), max = Math.max(1, ...d.strip.map((s) => s.total));
  return (
    <div className="mt-2 pb-4 pt-3">
      <p className="mb-2 text-sm text-ink-3">{t("Три недели: выберите день. Зелёным отмечены сданные работы")}</p>
      <div className="no-bar flex gap-1 overflow-x-auto">
        {d.strip.map((s, i) => { const x = new Date(s.from), id = iso(x), on = id === date; return (
          <button key={id} type="button" aria-pressed={on} aria-label={t("{day}: событий {n}, работ сдано {m}", { day: day(x), n: s.total, m: s.ready })} onClick={() => onPick(id)} className={clsx("group min-w-9 flex-1 rounded-sm px-1 pb-1.5 pt-2 text-center transition-colors", on ? "bg-ground-2" : "hover:bg-ground-2/60")}>
            <span className="flex h-12 flex-col justify-end gap-0.5"><i className="block origin-bottom  bg-line-2 motion-safe:animate-[rise_.5s_var(--ease-out-soft)_both] group-hover:bg-ink-3" style={{ height: `${((s.total - s.ready) / max) * 100}%`, animationDelay: `${i * 18}ms` }} />{s.ready > 0 && <i className="block shrink-0 bg-go" style={{ height: `${(s.ready / max) * 100}%` }} />}</span>
            <span className={clsx("tnum mt-1.5 block text-sm leading-tight", on ? "font-bold" : "text-ink-2")}>{x.getDate()}</span><span className="block text-xs text-ink-3">{weekday(x)}</span>
          </button>
        ); })}
      </div>
    </div>
  );
}
