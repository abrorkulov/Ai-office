"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, Check, ChevronRight, Maximize2, Minimize2, Plus, UserPlus, UsersRound, X } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { useT } from "@/shared/i18n";
import { Button, buttonClass, IconButton, Ready } from "@/ui/kit";
import { Who } from "@/ui/person";
import { useAct, useApprovals, useConnections, useMe, useOverview, type Overview, type Person } from "../app/data";
import { FloorsDialog } from "../billing/floors";
import { floorsOf, type Floor } from "../office/crew";
import { LiveOffice } from "../office/live";
import { MAX_FLOORS } from "@/shared/plan";
import type { View } from "../office/scene";
import type { Desk } from "../office/screens";
import { ApprovalPanel } from "../tasks/approval";
import { suggest, useComposer } from "../tasks/composer";
import { HireDialog } from "../team/hire";
import { DOT, LIVE, jobOf } from "../team/status";

export function HomePage() {
  const q = useOverview();
  return q.data ? <Office d={q.data} /> : <div className="p-6"><Ready q={q} rows={4}>{() => null}</Ready></div>;
}

/** Главная: сам офис. Панели лежат поверх и показывают то же, что видно в зале. */
function Office({ d }: { d: Overview }) {
  const t = useT(), me = useMe().data, boss = !!me && me.role !== "member";
  const [floorId, setFloor] = useState("ai1"), [pick, setPick] = useState<string | null>(null), [big, setBig] = useState(false);
  const [hire, setHire] = useState(false);
  const floors = useMemo(() => floorsOf(d.staff, me?.floors), [d.staff, me?.floors]);
  const [grow, setGrow] = useState(false), lift = useLift();
  const floor = floors.find((f) => f.people.some((p) => p.id === pick)) ?? floors.find((f) => f.id === floorId) ?? floors[0];
  const seat = floor.people.findIndex((p) => p.id === pick), person = floor.people[seat];
  const view = useMemo<View>(() => (seat < 0 ? { mode: "hall" } : { mode: big ? "screen" : "desk", seat }), [seat, big]);
  const show = useCallback((id: string | null) => { setPick(id); setBig(false); }, []);
  const people = floor.people;
  // нанятый садится на первое свободное место, поэтому «Нанять» есть только на том этаже, где оно
  const next = boss && floor.kind === "ai" && floor.id === floors.find((f) => f.kind === "ai" && f.people.length < 9)?.id;
  const onPick = useCallback((i: number) => { const p = people[i]; if (p) show(p.id); else if (next) setHire(true); }, [people, next, show]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[role=dialog]")) show(null); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [show]);
  const label = useCallback((k: Desk, i: number) => {
    const p = k.person, ask = k.mode === "ask";
    if (!p) return next && i === people.length ? <button type="button" onClick={() => setHire(true)} className="pointer-events-auto inline-flex h-7 items-center gap-1.5 rounded-sm border border-line-2 bg-ground px-2.5 text-xs font-semibold whitespace-nowrap text-ink-2 hover:text-ink"><UserPlus size={14} />{t("Нанять")}</button> : null;
    return (
      <button type="button" onClick={() => show(p.id)} className={clsx("pointer-events-auto inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-xs font-semibold whitespace-nowrap transition-colors", ask ? "bg-sun text-ground" : "border border-line-2 bg-ground text-ink hover:bg-ground-2")}>
        {!ask && <i className={clsx("size-1.5 rounded-full", DOT[p.status])} />}{ask ? t("{name} ждёт вас", { name: p.name }) : p.name}
      </button>
    );
  }, [next, people.length, show, t]);

  const ai = d.staff.filter((p) => p.kind === "ai"), busy = ai.filter((p) => p.status === "working").length;
  return (
    <div className="flex flex-col lg:relative lg:h-dvh lg:overflow-hidden">
      <div className="relative h-[56dvh] min-h-[330px] shrink-0 overflow-hidden lg:absolute lg:inset-0 lg:h-auto">
        <LiveOffice people={people} data={d} company={me?.orgName ?? ""} view={view} panel={392} onPick={onPick} label={label} />
        {lift.view}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4 lg:p-6">
          {/* у стола название уступает место экрану сотрудника */}
          <div inert={!!person} className={clsx("transition-opacity duration-500", person && "opacity-0")}>
            <h1 className={clsx("sign max-w-[11em] [overflow-wrap:anywhere]", (me?.orgName.length ?? 0) > 22 ? "text-[clamp(34px,3.4vw,60px)]" : "text-[clamp(44px,5.6vw,104px)]")}>{me?.orgName}</h1>
            <p className="mt-3.5 text-sm text-ink-2 sm:text-base">{!ai.length ? t("Наймите первого ИИ-сотрудника") : [t("Работают: {n}", { n: busy }), t("свободны: {n}", { n: ai.filter((p) => p.status === "idle").length }), d.readyToday ? t("готово за сутки: {n}", { n: d.readyToday }) : ""].filter(Boolean).join(", ")}</p>
            <Elevator floors={floors} at={floor} go={(f) => { if (f.id === floor.id) return; lift.ride(floors.indexOf(f) > floors.indexOf(floor), () => { setFloor(f.id); show(null); }); }} grow={me?.role === "owner" && me.floors < MAX_FLOORS ? () => setGrow(true) : undefined} />
          </div>
        </div>
      </div>
      <aside className="relative z-10 flex min-h-0 flex-col gap-3 p-3 lg:absolute lg:bottom-4 lg:right-4 lg:top-4 lg:w-[360px] lg:p-0">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={person?.id ?? "all"} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.22, ease: [0.2, 0.75, 0.2, 1] }} className="flex min-h-0 flex-col gap-3 lg:max-h-full">
            {person ? <Close p={person} d={d} big={big} setBig={setBig} close={() => show(null)} /> : <>{boss && !me.demo && <FirstSteps d={d} hire={() => setHire(true)} />}{(d.started || !boss) && <Live d={d} pick={show} />}</>}
          </motion.div>
        </AnimatePresence>
      </aside>
      {!person && <div className="z-10 px-3 pb-3 max-lg:order-first max-lg:pt-3 lg:absolute lg:bottom-5 lg:left-6 lg:right-[400px] lg:p-0"><Ask staff={d.staff} /></div>}
      <HireDialog open={hire} onClose={() => setHire(false)} />
      <FloorsDialog open={grow} start={(me?.floors ?? 1) + 1} onClose={() => setGrow(false)} />
    </div>
  );
}

/** Кнопки лифта: этажи снизу вверх, люди компании отдельно, плюс — новый этаж. */
function Elevator({ floors, at, go, grow }: { floors: Floor[]; at: Floor; go: (f: Floor) => void; grow?: () => void }) {
  const t = useT(), key = "grid size-11 place-items-center rounded-full border transition-colors duration-200";
  if (floors.length < 2 && !grow) return null;
  return (
    <div role="group" aria-label={t("Этажи")} className="pointer-events-auto mt-4 flex w-fit gap-2 lg:mt-6 lg:flex-col-reverse">
      {floors.map((f) => { const on = f.id === at.id, name = f.kind === "ai" ? t("Этаж {n}", { n: f.n }) : t("Люди"); return <button key={f.id} type="button" title={name} aria-label={name} aria-pressed={on} onClick={() => go(f)} className={clsx(key, on ? "border-sun bg-sun text-ground shadow-[0_0_26px_-4px_var(--color-sun)]" : "border-line-2 bg-ground/70 text-ink hover:border-ink")}>{f.kind === "ai" ? <b className="head tnum text-[26px]">{f.n}</b> : <UsersRound size={19} />}</button>; })}
      {grow && <button type="button" title={t("Добавить этаж")} aria-label={t("Добавить этаж")} onClick={grow} className={clsx(key, "border-dashed border-line-2 bg-ground/70 text-ink-2 hover:border-sun hover:text-sun")}><Plus size={20} /></button>}
    </div>
  );
}

/** Поездка между этажами: перекрытие проходит перед глазами, и за ним меняется зал. */
function useLift() {
  const calm = useReducedMotion(), [trip, set] = useState<{ up: boolean; n: number } | null>(null), swap = useRef<(() => void) | null>(null);
  const done = () => { swap.current?.(); swap.current = null; };
  const ride = (up: boolean, change: () => void) => {
    if (calm) return change();
    done(); // нажали ещё раз на ходу
    swap.current = change;
    set((x) => ({ up, n: (x?.n ?? 0) + 1 }));
  };
  const from = trip?.up ? "-130%" : "130%", to = trip?.up ? "130%" : "-130%";
  const view = trip && (
    <motion.div key={trip.n} aria-hidden initial={{ y: from }} animate={{ y: [from, "0%", "0%", to] }} transition={{ duration: 1.05, times: [0, 0.42, 0.56, 1], ease: ["easeIn", "linear", "easeOut"] }} onUpdate={({ y }) => { if (swap.current && Math.abs(parseFloat(String(y))) < 1) done(); }} onAnimationComplete={() => { done(); set(null); }} className="pointer-events-none absolute -inset-y-[14%] inset-x-0 z-[1] bg-[linear-gradient(#0000,#0d0806_9%,#0d0806_16%,#1c130e_17%,#120b08_50%,#1c130e_83%,#0d0806_84%,#0d0806_91%,#0000)]">
      <i className="absolute inset-x-0 top-[16.4%] h-0.5 bg-sun shadow-[0_0_30px_4px_var(--color-sun)]" /><i className="absolute inset-x-0 bottom-[16.4%] h-0.5 bg-sun shadow-[0_0_30px_4px_var(--color-sun)]" />
    </motion.div>
  );
  return { ride, view };
}

/** Одна строка, чтобы дать задачу: исполнителя подскажем сами. */
function Ask({ staff, to, autoFocus }: { staff: Person[]; to?: Person; autoFocus?: boolean }) {
  const t = useT(), compose = useComposer();
  const [text, set] = useState("");
  const who = to ?? suggest(staff);
  const send = useAct(() => api.post("/tasks", { title: text.trim(), brief: "", assigneeId: who!.id, reviewPlan: false, priority: "normal", dueAt: null, sourceId: null, plan: [] }), () => set(""));
  if (!who) return null;
  return (
    <form className="mx-auto flex max-w-[640px] items-center gap-1.5 rounded-lg border border-line-2 bg-paper p-1.5 focus-within:border-ink-3" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}>
      {!to && <button type="button" title={t("Выбрать исполнителя")} aria-label={t("Выбрать исполнителя")} onClick={() => compose({ title: text })} className="flex shrink-0 items-center gap-2 rounded-sm pr-2 hover:bg-ground-2"><Who p={who} size={40} /><span className="text-sm font-semibold max-sm:hidden">{who.name}</span></button>}
      <input aria-label={t("Новая задача")} autoFocus={autoFocus} maxLength={200} value={text} onChange={(e) => set(e.target.value)} placeholder={t("Что нужно сделать?")} className="h-10 min-w-0 flex-1 bg-transparent px-2 text-base placeholder:text-ink-3 focus:outline-none" />
      <Button type="submit" size="sm" busy={send.isPending} disabled={!text.trim()} aria-label={t("Поручить")} className="!h-10"><span className={clsx(to ? "hidden" : "max-sm:hidden")}>{t("Поручить")}</span><ArrowUp size={18} strokeWidth={2.4} /></Button>
    </form>
  );
}

/** Новая компания: четыре шага до первой сделанной работы. Исчезают, когда всё нужное сделано. */
function FirstSteps({ d, hire }: { d: Overview; hire: () => void }) {
  const t = useT(), compose = useComposer(), { data: models } = useConnections();
  if (!models) return null;
  const ai = d.staff.some((p) => p.kind === "ai"), people = d.staff.filter((p) => p.kind === "human").length > 1;
  const steps = [
    { done: models.length > 0, name: "Подключить модель", why: "Свой ключ Claude, OpenAI или другого сервиса", href: "/app/settings?s=models" },
    { done: ai, name: "Нанять сотрудника", why: "Выберите роль, она уже умеет своё дело", act: hire },
    { done: d.started, name: "Дать первую задачу", why: "Одной фразой, план ИИ составит сам", act: () => compose() },
    { done: people, name: "Позвать коллегу", why: "По желанию", href: "/app/settings?s=people" },
  ];
  if (steps.slice(0, 3).every((s) => s.done)) return null;
  const now = steps.findIndex((s) => !s.done);
  return (
    <section className={clsx(box, "lit")}>
      <h2 className="flex items-end justify-between gap-3 px-4 pb-3 pt-4 text-[38px]">{t("Откройте офис")}<span className="sign tnum text-[64px]">{steps.slice(0, 3).filter((s) => s.done).length}/3</span></h2>
      <ol className="px-1.5 pb-1.5">
        {steps.map((s, i) => {
          const body = <><span className={clsx("head grid size-9 shrink-0 place-items-center rounded-full border-2 text-[22px]", s.done ? "border-ink bg-ink text-ground" : i === now ? "border-ink" : "border-line-2 text-ink-3")}>{s.done ? <Check size={18} strokeWidth={3} /> : i + 1}</span><span className="min-w-0 flex-1"><b className={clsx("block font-semibold", s.done && "line-through decoration-1 opacity-60")}>{t(s.name)}</b>{!s.done && <span className="block text-sm text-ink-2">{t(s.why)}</span>}</span>{!s.done && <ChevronRight size={18} className="shrink-0" />}</>;
          return <li key={s.name}>{s.done ? <div className="flex items-center gap-3 px-2.5 py-2">{body}</div> : s.href ? <Link href={s.href} className={row}>{body}</Link> : <button type="button" className={row} onClick={s.act}>{body}</button>}</li>;
        })}
      </ol>
    </section>
  );
}

const box = "flex min-h-0 flex-col rounded-lg bg-paper";
const row = "flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-ground-2";

/** Справа от зала: кто ждёт решения и кто над чем работает. Нажатие ведёт камеру к столу. */
function Live({ d, pick }: { d: Overview; pick: (id: string) => void }) {
  const t = useT(), who = (id: string | null) => d.staff.find((p) => p.id === id);
  const done = d.tasks.filter((x) => x.status === "review" && !x.parentId), asked = new Set(d.approvals.map((a) => a.staffId));
  const work = d.tasks.filter((x) => x.status === "running" && !asked.has(x.staffId));
  const wait = d.approvals.length + done.length;
  return (
    <>
      <section className={clsx(box, wait > 0 && "lit lg:max-h-[58%]")}>
        <h2 className={clsx("flex shrink-0 items-end justify-between gap-3 px-4", wait > 0 ? "pb-3 pt-4 text-[38px]" : "h-12 items-center text-[26px]")}>{t("Ждут вас")}{wait > 0 && <span className="sign tnum text-[64px]">{wait}</span>}</h2>
        {!wait ? <p className="px-4 pb-4 text-sm text-ink-3">{t("Сейчас решать нечего")}</p> : (
          <ul className="min-h-0 overflow-y-auto px-1.5 pb-1.5">
            {d.approvals.map((a) => { const p = who(a.staffId); return <li key={a.id}><button type="button" className={row} onClick={() => p && pick(p.id)}>{p && <Who p={p} size={38} />}<span className="min-w-0 flex-1"><b className="line-clamp-2 text-sm font-semibold">{a.summary}</b><span className="block truncate text-xs text-ink-3">{p?.name}</span></span><ChevronRight size={18} className="shrink-0 text-sun" /></button></li>; })}
            {done.map((x) => { const p = who(x.staffId); return <li key={x.id}><Link href={`/app/tasks/${x.id}`} className={row}>{p && <Who p={p} size={38} />}<span className="min-w-0 flex-1"><b className="line-clamp-2 text-sm font-semibold">{x.title}</b><span className="block truncate text-xs text-go">{t("Готово, проверьте")}</span></span><ChevronRight size={18} className="shrink-0 text-ink-3" /></Link></li>; })}
          </ul>
        )}
      </section>
      <section className={box}>
        <h2 className="flex shrink-0 items-end justify-between gap-3 px-4 pb-3 pt-4 text-[30px]">{t("Сейчас в работе")}<span className="sign tnum text-[44px]">{work.length || ""}</span></h2>
        {!work.length ? <p className="px-4 pb-4 text-sm text-ink-3">{t("Никто не занят. Дайте задачу")}</p> : (
          <ul className="min-h-0 overflow-y-auto px-1.5 pb-1.5">
            {work.map((x) => {
              const p = who(x.staffId), n = x.plan.length, k = x.plan.filter((s) => s.state === "done").length;
              return (
                <li key={x.id}><button type="button" className={row} onClick={() => p && pick(p.id)}>
                  {p && <Who p={p} size={38} />}
                  <span className="min-w-0 flex-1"><b className="block truncate text-sm font-semibold">{x.title}</b><span className="flex justify-between gap-3 text-xs text-ink-3"><span className="truncate">{x.plan.find((s) => s.state === "now")?.title ?? t("Составляет план")}</span>{n > 0 && <span className="tnum shrink-0">{k}/{n}</span>}</span>
                    <span className="mt-1.5 block h-0.5 overflow-hidden rounded-full bg-line-2"><span className="block h-full origin-left bg-ink transition-transform duration-700" style={{ transform: `scaleX(${n ? (k + 0.35) / n : 0.04})` }} /></span></span>
                </button></li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/** Панель у стола: что делает сотрудник, его решение для вас и новая задача. */
function Close({ p, d, big, setBig, close }: { p: Person; d: Overview; big: boolean; setBig: (v: boolean) => void; close: () => void }) {
  const t = useT(), { task } = jobOf(p, d.tasks);
  const ask = (useApprovals().data ?? []).find((a) => a.status === "pending" && a.staffId === p.id);
  return (
    <section className={box}>
      <header className="flex items-start gap-3 border-b border-line p-3.5">
        <Who p={p} size={52} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-[38px]">{p.name}</h2><p className="truncate text-sm text-ink-2">{t(p.title)}</p><p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-3"><i className={clsx("size-1.5 shrink-0 rounded-full", DOT[p.status])} />{t(LIVE[p.status])}{p.model && <span className="truncate">· {p.model}</span>}</p></div>
        <IconButton label="Вернуться в зал" onClick={close} className="-mr-1.5 -mt-1.5"><X size={20} /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {ask ? <ApprovalPanel key={ask.id} ask={ask} bare /> : task ? (
          <div className="p-4">
            <Link href={`/app/tasks/${task.id}`} className="font-semibold hover:underline">{task.title}</Link>
            {task.trouble && task.status === "todo" && <p className="mt-2 rounded-md bg-stop-soft px-3 py-2 text-sm text-stop">{t(task.trouble)}</p>}
            {task.plan.length ? <ol className="mt-3.5 space-y-2.5">{task.plan.map((s, i) => <li key={i} className={clsx("flex gap-3 text-sm", s.state === "todo" && "text-ink-3")}><span className={clsx("mt-[7px] size-1.5 shrink-0 rounded-full", s.state === "done" || task.status === "review" ? "bg-go" : s.state === "now" ? "bg-ink motion-safe:animate-[beacon_1.4s_ease-in-out_infinite]" : "bg-line-2")} /><span className="min-w-0"><span className={clsx(s.state === "now" && "font-semibold")}>{s.title}</span>{s.note && <span className="block text-ink-3">{s.note}</span>}</span></li>)}</ol> : task.status === "running" && <p className="mt-3 text-sm text-ink-3">{t("Составляет план")}</p>}
            {task.status === "review" && <Link href={`/app/tasks/${task.id}`} className={buttonClass("ink", "md", "mt-4 w-full")}>{t("Проверить работу")}</Link>}
          </div>
        ) : p.status === "setup" ? (
          <div className="p-4"><p className="text-sm text-ink-2">{t("Сотрудник начнёт работать, когда вы подключите модель ИИ своим ключом")}</p><Link href="/app/settings?s=models" className={buttonClass("ink", "md", "mt-4 w-full")}>{t("Подключить модель")}</Link></div>
        ) : <p className="p-4 text-sm text-ink-3">{t(p.kind === "ai" ? "Задач нет. Напишите, что сделать" : "Задач нет")}</p>}
      </div>
      <footer className="space-y-2.5 border-t border-line p-3">
        {p.kind === "ai" && !ask && p.status !== "setup" && <Ask key={p.id} staff={d.staff} to={p} />}
        <div className="flex gap-2"><Button look="soft" size="sm" className="flex-1 max-lg:hidden" onClick={() => setBig(!big)}>{big ? <Minimize2 size={16} /> : <Maximize2 size={16} />}{t(big ? "К столу" : "Экран крупно")}</Button><Link href={`/app/team/${p.id}`} className={buttonClass("soft", "sm", "flex-1")}>{t("Профиль и чат")}</Link></div>
      </footer>
    </section>
  );
}
