"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Pause, Play, Send } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { paintOf } from "@/shared/catalog";
import { day, span } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useSize } from "@/ui/hooks";
import { Button, buttonClass } from "@/ui/kit";
import { Still, Who } from "@/ui/person";
import { useAct, useBoss, type Overview, type Person, type TeamLoad } from "../app/data";
import { useComposer } from "../tasks/composer";
import { DOT, LIVE, jobOf } from "./status";

type Load = TeamLoad["people"][number];
const NODE = 84, TIER = 236;

interface Spot { p: Person; x: number; y: number }
/** Работа идёт сверху вниз: люди дают задачи, руководитель делит их, исполнители делают. */
function layout(staff: Person[], w: number) {
  const per = Math.max(3, Math.floor((w - 24) / 118)), spots: Spot[] = [];
  let y = 96;
  for (const list of [staff.filter((p) => p.kind === "human"), staff.filter((p) => p.lead), staff.filter((p) => p.kind === "ai" && !p.lead)]) {
    // ряды поровну: семеро встают четыре и три, а не шесть и один
    const rows = Math.ceil(list.length / per), size = Math.ceil(list.length / Math.max(1, rows));
    for (let r = 0; r < rows; r++) {
      const row = list.slice(r * size, r * size + size), gap = Math.min(158, (w - 24) / row.length);
      // широкий ряд слегка выгнут дугой, как места в зале
      row.forEach((p, i) => { const k = i - (row.length - 1) / 2; spots.push({ p, x: w / 2 + k * gap, y: y + (rows === 1 && row.length > 4 ? (1 - (k / (row.length / 2)) ** 2) * 30 : 0) }); });
      y += r === rows - 1 ? TIER : 172;
    }
  }
  return { spots, h: y - TIER + 128 };
}

export function TeamMap({ d, load }: { d: Overview; load?: TeamLoad }) {
  const t = useT(), [box, { w }] = useSize<HTMLDivElement>(), calm = useReducedMotion();
  const [pick, setPick] = useState<string | null>(null), [over, setOver] = useState<string | null>(null);
  const { spots, h } = layout(d.staff, w), at = (id: string) => spots.find((s) => s.p.id === id);
  const links = (load?.links ?? []).filter((l) => at(l.from) && at(l.to)), max = Math.max(1, ...links.map((l) => l.n));
  const first = d.staff.find((p) => p.kind === "ai" && d.approvals.some((a) => a.staffId === p.id)) ?? d.staff.find((p) => p.status === "working") ?? d.staff.find((p) => p.kind === "ai") ?? d.staff[0];
  const cur = d.staff.find((p) => p.id === pick) ?? first, focus = over ?? pick;
  return (
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_348px]">
      <section className="relative flex flex-col justify-between overflow-hidden">
        <div ref={box} className="relative" style={{ height: h }}>
          {w > 0 && (
            <>
              <svg aria-hidden width={w} height={h} className="absolute inset-0">
                {links.map((l) => {
                  const a = at(l.from)!, b = at(l.to)!, down = b.y > a.y + 40, y1 = a.y + (down ? NODE / 2 + 52 : 0), y2 = b.y - NODE / 2 - 6, mid = (y1 + y2) / 2;
                  const path = down ? `M${a.x},${y1} C${a.x},${mid} ${b.x},${mid} ${b.x},${y2}` : `M${a.x},${a.y - NODE / 2} C${a.x},${a.y - 84} ${b.x},${b.y - 84} ${b.x},${b.y - NODE / 2}`;
                  const on = focus ? l.from === focus || l.to === focus : l.live > 0, tint = l.live ? paintOf(b.p.color) : "var(--color-ink-3)";
                  return (
                    <g key={`${l.from}${l.to}`} className="transition-opacity duration-300" opacity={on ? 1 : focus ? 0.12 : 0.38}>
                      <motion.path d={path} fill="none" stroke={tint} strokeWidth={1.5 + (l.n / max) * 4} strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.2, 0.75, 0.2, 1] }} />
                      {l.live > 0 && !calm && [0, 0.5].map((s) => <circle key={s} r={4.5} fill="var(--color-ink)"><animateMotion dur="2.6s" begin={`${-s * 2.6}s`} repeatCount="indefinite" path={path} /></circle>)}
                    </g>
                  );
                })}
              </svg>
              {spots.map((s, i) => <Node key={s.p.id} s={s} i={i} d={d} load={load?.people.find((x) => x.id === s.p.id)} on={cur?.id === s.p.id} faint={!!focus && focus !== s.p.id && !links.some((l) => (l.from === focus && l.to === s.p.id) || (l.to === focus && l.from === s.p.id))} onPick={() => setPick(s.p.id)} onOver={setOver} />)}
            </>
          )}
        </div>
        <p className="px-2 pb-2 text-sm text-ink-3">{t("Линия — кто кому давал работу за месяц: толще — чаще. По светлым точкам видно, что делается сейчас.")}</p>
      </section>
      {cur && <Side key={cur.id} p={cur} d={d} load={load} onPick={setPick} />}
    </div>
  );
}

function Node({ s, i, d, load, on, faint, onPick, onOver }: { s: Spot; i: number; d: Overview; load?: Load; on: boolean; faint: boolean; onPick: () => void; onOver: (id: string | null) => void }) {
  const t = useT(), { p } = s, ask = d.approvals.some((a) => a.staffId === p.id) || !!load?.review, R = NODE / 2 + 7, C = 2 * Math.PI * R;
  const part = load?.limit ? Math.min(1, (load.today ?? 0) / load.limit) : 0, open = (load?.todo ?? 0) + (load?.running ?? 0) + (load?.review ?? 0);
  return (
    <motion.button
      type="button" aria-pressed={on} onClick={onPick} onMouseEnter={() => onOver(p.id)} onMouseLeave={() => onOver(null)} onFocus={() => onOver(p.id)} onBlur={() => onOver(null)}
      initial={{ opacity: 0, y: 18 }} animate={{ opacity: faint ? 0.35 : 1, y: 0 }} transition={{ duration: 0.45, delay: faint ? 0 : i * 0.03, ease: [0.2, 0.75, 0.2, 1] }}
      className="absolute flex w-[116px] flex-col items-center text-center" style={{ left: s.x - 58, top: s.y - NODE / 2 }}
    >
      <span className={clsx("relative rounded-full p-1.5 transition-colors", on && "bg-ink")}>
        {p.kind === "ai" && <svg aria-hidden className="absolute -inset-1.5" width={NODE + 24} height={NODE + 24} viewBox={`0 0 ${2 * R + 10} ${2 * R + 10}`}><circle cx={R + 5} cy={R + 5} r={R} fill="none" stroke="var(--color-line-2)" strokeWidth={3} /><motion.circle cx={R + 5} cy={R + 5} r={R} fill="none" stroke={paintOf(p.color)} strokeWidth={3} strokeLinecap="round" transform={`rotate(-90 ${R + 5} ${R + 5})`} strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - (load ? Math.max(part, load.today ? 0.03 : 0) : 0)) }} transition={{ duration: 0.9 }} /></svg>}
        <span className="block overflow-hidden rounded-full"><Who p={p} size={NODE} className="!rounded-full" /></span>
        {open > 0 && <span className={clsx("tnum absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full border-2 border-ground px-1 text-xs font-bold", ask ? "bg-sun text-ground" : "bg-ink text-ground")}>{open}</span>}
      </span>
      <span className="mt-1.5 max-w-full truncate head rounded-sm bg-ground px-1.5 text-[25px]">{p.name}</span>
      <span className="flex items-center gap-1.5 rounded-sm bg-ground px-1.5 text-xs text-ink-3"><i className={clsx("size-1.5 rounded-full", DOT[ask ? "waiting" : p.status])} />{t(ask ? "Ждёт вас" : LIVE[p.status])}</span>
    </motion.button>
  );
}

/** Выбранный сотрудник: чем занят, сколько успевает и от кого получает работу. */
function Side({ p, d, load, onPick }: { p: Person; d: Overview; load?: TeamLoad; onPick: (id: string) => void }) {
  const t = useT(), compose = useComposer(), boss = useBoss(), me = load?.people.find((x) => x.id === p.id), { task, step } = jobOf(p, d.tasks);
  const toggle = useAct(() => api.patch(`/staff/${p.id}`, { enabled: p.status === "paused" }));
  const max = Math.max(1, ...(me?.days ?? []));
  const near = (load?.links ?? []).filter((l) => l.to === p.id || l.from === p.id).sort((a, b) => b.n - a.n).slice(0, 3);
  return (
    <aside className="flex flex-col overflow-hidden bg-paper motion-safe:animate-arrive">
      {p.kind === "ai" ? <div className="relative h-[210px] shrink-0 overflow-hidden"><Still near avatar={p.avatar} className="size-full" /></div> : <div className="px-5 pt-5"><Who p={p} size={64} /></div>}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate text-[52px] !leading-[0.9]">{p.name}</h2><p className="truncate text-ink-3">{t(p.title)}</p></div><Link href={`/app/team/${p.id}`} aria-label={t("Открыть страницу сотрудника")} className={buttonClass("soft", "sm", "!px-3")}><ArrowRight size={18} /></Link></div>
        <AnimatePresence mode="wait"><motion.p key={task?.id ?? "free"} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-ink-2">{task ? <Link href={`/app/tasks/${task.id}`} className="hover:underline"><b className="font-semibold text-ink">{task.title}</b>{step && `: ${step.title}`}</Link> : t("Задач нет")}</motion.p></AnimatePresence>
        {me && (
          <>
            <dl className="mt-4 grid grid-cols-3 gap-2 border-y border-line py-3.5">{([["Не начаты", me.todo], ["В работе", me.running], ["Ждут вас", me.review]] as const).map(([k, v]) => <div key={k}><dd className="head tnum text-[34px]">{v}</dd><dt className="text-xs text-ink-3">{t(k)}</dt></div>)}</dl>
            <div className="mt-4"><p className="text-sm text-ink-3">{t("Готово за две недели: {n}", { n: me.days.reduce((a, b) => a + b, 0) })}</p><Bars days={me.days} max={max} color={p.kind === "ai" ? paintOf(p.color) : "var(--color-ink-2)"} /></div>
            <ul className="mt-4 space-y-1.5 text-sm">
              {me.limit !== null && <li className="flex justify-between gap-3"><span className="text-ink-3">{t("Запусков за сутки")}</span><span className="tnum font-semibold">{t("{a} из {b}", { a: me.today ?? 0, b: me.limit })}</span></li>}
              {me.medianSec !== null && <li className="flex justify-between gap-3"><span className="text-ink-3">{t("Обычно задача занимает")}</span><span className="tnum font-semibold">{span(me.medianSec * 1000)}</span></li>}
              {p.kind === "ai" && <li className="flex justify-between gap-3"><span className="text-ink-3">{t("Возвратов за месяц")}</span><span className="tnum font-semibold">{me.returned}</span></li>}
            </ul>
          </>
        )}
        {near.length > 0 && <ul className="mt-4 flex flex-wrap gap-1.5">{near.map((l) => { const out = l.from === p.id, x = d.staff.find((s) => s.id === (out ? l.to : l.from)); return x && <li key={l.from + l.to}><button type="button" onClick={() => onPick(x.id)} className="flex h-9 items-center gap-2 rounded-full bg-ground-2 pl-1 pr-3 text-sm hover:bg-ground-2"><Who p={x} size={26} className="!rounded-full" />{t(out ? "даёт работу: {name}" : "работа от: {name}", { name: x.name })}</button></li>; })}</ul>}
        <div className="mt-auto flex gap-2 pt-5"><Button className="flex-1" onClick={() => compose({ staffId: p.id })}><Send size={17} />{t("Дать задачу")}</Button>{boss && p.kind === "ai" && <Button look="paper" busy={toggle.isPending} onClick={() => toggle.mutate()} aria-label={t(p.status === "paused" ? "Вернуть к работе" : "Поставить на паузу")} title={t(p.status === "paused" ? "Вернуть к работе" : "Поставить на паузу")}>{p.status === "paused" ? <Play size={18} /> : <Pause size={18} />}</Button>}</div>
      </div>
    </aside>
  );
}

function Bars({ days, max, color }: { days: number[]; max: number; color: string }) {
  const [today] = useState(() => Date.now());
  return <div className="mt-2 flex h-14 items-end gap-0.5 border-b border-line-2">{days.map((n, i) => <span key={i} title={`${day(new Date(today - (days.length - 1 - i) * 864e5))}: ${n}`} className="flex h-full flex-1 items-end"><i className="block w-full origin-bottom  motion-safe:animate-[rise_.6s_var(--ease-out-soft)_both]" style={{ height: n ? `${Math.max(12, (n / max) * 100)}%` : 0, background: color, animationDelay: `${i * 25}ms` }} /></span>)}</div>;
}

/** Нагрузка всех за две недели: одна строка на сотрудника, ярче клетка — больше сделано. */
export function Heat({ d, load }: { d: Overview; load: TeamLoad }) {
  const t = useT(), [today] = useState(() => Date.now());
  const rows = load.people.map((l) => ({ l, p: d.staff.find((s) => s.id === l.id), sum: l.days.reduce((a, b) => a + b, 0) })).filter((r) => r.p).sort((a, b) => b.sum - a.sum);
  const max = Math.max(1, ...rows.flatMap((r) => r.l.days)), n = rows[0]?.l.days.length ?? 14;
  return (
    <section className="overflow-x-auto pt-6">
      <h2 className="mb-4 text-[44px]">{t("Сделано за две недели")}</h2>
      <table className="w-full min-w-[620px] border-separate border-spacing-1 text-sm">
        <thead><tr><th className="w-40 text-left font-medium text-ink-3">{t("Сотрудник")}</th>{Array.from({ length: n }, (_, i) => <th key={i} className="tnum text-center text-xs font-medium text-ink-3">{new Date(today - (n - 1 - i) * 864e5).getDate()}</th>)}<th className="w-14 text-right font-medium text-ink-3">{t("Всего")}</th></tr></thead>
        <tbody>{rows.map(({ p, l, sum }) => <tr key={l.id}><th className="py-0.5 text-left font-semibold"><Link href={`/app/team/${l.id}`} className="flex items-center gap-2.5 hover:underline"><Who p={p!} size={26} />{p!.name}</Link></th>{l.days.map((x, i) => <td key={i} className="tnum h-8 rounded-sm text-center font-semibold" style={{ background: x ? `color-mix(in oklab, var(--color-ink) ${18 + (x / max) * 74}%, var(--color-ground))` : "var(--color-paper)", color: 18 + (x / max) * 74 > 50 ? "var(--color-ground)" : "var(--color-ink)" }}>{x || ""}</td>)}<td className="head tnum text-right text-[24px]">{sum}</td></tr>)}</tbody>
      </table>
    </section>
  );
}
