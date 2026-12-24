"use client";

import Link from "next/link";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CalendarClock, Contact, Download, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { CURRENCIES, DEAL_STAGES, type DealStage } from "@/shared/catalog";
import { day, money, moneyShort, monthName, span } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow, useSize } from "@/ui/hooks";
import { Who } from "@/ui/person";
import { Button, buttonClass, Confirm, Empty, Field, IconButton, Input, Modal, PageHead, Ready, Seg, Select } from "@/ui/kit";
import { useAct, useContacts, useDeals, useMe, useOverview, type Deal } from "../app/data";
import { useComposer } from "../tasks/composer";
import { LINE, chances, forecast, reached, river, since, type Strand } from "./flow";

const STAGES = Object.keys(DEAL_STAGES) as DealStage[];
const HUE: Record<Strand["kind"], string> = { live: "#4a2408", won: "var(--color-go)", lost: "var(--color-stop)" };
const H = 268, SLOW = 14 * 864e5;
const sum = (l: Deal[]) => l.reduce((s, d) => s + d.amount, 0);

/** Река идёт от края до края, а подписи крайних этапов стоят по полям страницы. */
const EDGE: Record<number, string> = { 0: "lg:!pl-10", 4: "lg:!pr-10" };

/** Сделки как река денег: сверху поток по этапам, под каждым этапом его карточки. */
export function DealsPage() {
  const t = useT(), q = useDeals(), boss = useMe().data?.role !== "member";
  const [open, setOpen] = useState<string | null>(null), [add, setAdd] = useState(false);
  return (
    <>
      <PageHead title="Сделки">{boss && <a href="/api/export?what=deals" className={buttonClass("paper")}><Download size={18} />{t("Скачать")}</a>}<Button onClick={() => setAdd(true)}><Plus size={19} />{t("Новая сделка")}</Button></PageHead>
      <Ready q={q}>
        {(list) => list.length ? <Flow list={list} onOpen={setOpen} /> : <Empty icon={Contact} title="Сделок пока нет" text="Заведите первую: выберите клиента, сумму и этап" action={<Button onClick={() => setAdd(true)}>{t("Новая сделка")}</Button>} />}
      </Ready>
      <Modal open={!!open} onClose={() => setOpen(null)} title="Сделка">{open && q.data?.some((d) => d.id === open) && <DealForm key={open} d={q.data.find((d) => d.id === open)!} close={() => setOpen(null)} />}</Modal>
      <Modal open={add} onClose={() => setAdd(false)} title="Новая сделка"><DealForm close={() => setAdd(false)} /></Modal>
    </>
  );
}

function Flow({ list, onOpen }: { list: Deal[]; onOpen: (id: string) => void }) {
  const t = useT(), now = useNow(60_000), [box, { w }] = useSize<HTMLDivElement>();
  const names = [...new Set(list.map((d) => d.currency))], [cur, setCur] = useState(names[0]), [owner, setOwner] = useState<string | null>(null);
  const [over, setOver] = useState<DealStage | null>(null), [drag, setDrag] = useState(false), [hot, setHot] = useState<string | null>(null);
  const move = useAct((v: { id: string; stage: DealStage }) => api.patch(`/deals/${v.id}`, { stage: v.stage }));
  // пока сервер отвечает, карточка уже стоит на новом месте
  const all = list.map((d) => (move.isPending && move.variables.id === d.id ? { ...d, stage: move.variables.stage, path: [...d.path, { stage: move.variables.stage, at: new Date(now).toISOString() }] } : d));
  const money_ = names.includes(cur) ? cur : names[0], own = all.filter((d) => d.currency === money_), rows = own.filter((d) => !owner || d.ownerId === owner);
  const owners = [...new Map(own.filter((d) => d.ownerId).map((d) => [d.ownerId!, d])).values()], odds = chances(own);
  const live = rows.filter((d) => d.stage !== "won" && d.stage !== "lost"), lost = rows.filter((d) => d.stage === "lost");
  const drop = (stage: DealStage) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(stage); },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); setDrag(false); const id = e.dataTransfer.getData("text/plain"), d = list.find((x) => x.id === id); if (d && d.stage !== stage) move.mutate({ id, stage }); },
  });
  const card = (d: Deal, small?: boolean) => <DealCard key={d.id} d={d} now={now} small={small} hot={hot === d.id} faint={!!hot && hot !== d.id} onHot={setHot} onDrag={setDrag} onOpen={() => onOpen(d.id)} />;
  return (
    <div className="space-y-4">
      <Ahead rows={rows} live={live} odds={odds} cur={money_} now={now} />
      <section className="lg:-mx-10">
        <div className="flex flex-wrap items-center gap-3 border-t border-line py-2 lg:mx-10">
          <p className="mr-auto text-sm text-ink-3">{t("Каждая полоса — сделка, толщина — сумма. Наведите, чтобы увидеть её карточку")}</p>
          {names.length > 1 && <Seg label="Валюта" value={money_} onChange={setCur} items={names.map((id) => ({ id, label: id }))} />}
          {owners.length > 1 && <div role="group" aria-label={t("Кто ведёт")} className="flex gap-1">{owners.map((d) => <button key={d.ownerId} type="button" aria-pressed={owner === d.ownerId} title={d.owner ?? ""} aria-label={d.owner ?? ""} onClick={() => setOwner(owner === d.ownerId ? null : d.ownerId)} className={clsx("rounded-full border-2 p-0.5 transition-opacity", owner === d.ownerId ? "border-ink" : "border-transparent", owner && owner !== d.ownerId && "opacity-45")}><Who p={{ avatar: d.ownerAvatar, name: d.owner ?? "" }} size={32} className="!rounded-full" /></button>)}</div>}
        </div>
        <div className="no-bar overflow-x-auto">
          <div ref={box} className="relative min-w-[960px]">
            <div aria-hidden className="absolute inset-0 grid grid-cols-5">{LINE.map((s, i) => <i key={s} className={clsx("transition-colors duration-200", i && "border-l border-line", over === s && "bg-ground-2")} />)}</div>
            <div className="relative grid grid-cols-5">
              {LINE.map((s, i) => { const been = rows.filter((d) => reached(d) >= i), next = rows.filter((d) => reached(d) > i).length; return (
                <header key={s} className={clsx("px-4 pt-4", EDGE[i])}><h2 className="text-[clamp(30px,3vw,44px)]">{t(DEAL_STAGES[s].label)}</h2><p className="head mt-1.5 text-[27px]">{money(sum(been), money_)}</p><p className="tnum text-sm text-ink-3">{i === LINE.length - 1 ? t("Сделок: {n}", { n: been.length }) : t("дальше прошли {a} из {b}", { a: next, b: been.length })}</p></header>
              ); })}
            </div>
            <div style={{ height: H }}>{w > 0 && <River rows={rows} w={w} hot={hot} onHot={setHot} onOpen={onOpen} />}</div>
            <div className="relative grid grid-cols-5">
              {LINE.map((s, i) => { const here = rows.filter((d) => d.stage === s); return (
                <section key={s} aria-label={t(DEAL_STAGES[s].label)} {...drop(s)} className={clsx("min-h-52 p-2", EDGE[i])}>
                  <ul className="space-y-2">{here.map((d) => card(d))}</ul>
                  {!here.length && <p className="grid h-28 place-items-center rounded-md border border-dashed border-line-2 text-sm text-ink-3">{t(drag ? "Перенести сюда" : "Пусто")}</p>}
                </section>
              ); })}
            </div>
          </div>
        </div>
        <section aria-label={t("Проиграна")} {...drop("lost")} className={clsx("mt-6 py-4 transition-colors lg:px-10", over === "lost" && "bg-stop-soft")}>
          <h2 className="flex items-baseline gap-2.5 text-[34px]"><i className="size-2.5 self-center rounded-full bg-stop" />{t("Проиграны за два месяца")}<span className="tnum text-sm font-medium text-ink-3">{lost.length ? money(sum(lost), money_) : t(drag ? "Перенести сюда" : "Нет")}</span></h2>
          {lost.length > 0 && <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-2">{lost.map((d) => card(d, true))}</ul>}
        </section>
      </section>
    </div>
  );
}

export function River({ rows, w, h = H, hot, onHot, onOpen }: { rows: Deal[]; w: number; h?: number; hot: string | null; onHot: (id: string | null) => void; onOpen: (id: string) => void }) {
  const calm = useReducedMotion(), list = river(rows, w, h);
  return (
    <svg aria-hidden width={w} height={h} className="relative block">
      <defs><linearGradient id="fade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={h}><stop offset="0.45" stopColor="#a62a12" /><stop offset="1" stopColor="#a62a12" stopOpacity="0" /></linearGradient></defs>
      {list.map((s, i) => (
        <g key={s.d.id} className="cursor-pointer transition-opacity duration-200" opacity={hot ? (hot === s.d.id ? 1 : 0.16) : s.kind === "lost" ? 0.6 : 0.92} onPointerEnter={() => onHot(s.d.id)} onPointerLeave={() => onHot(null)} onClick={() => onOpen(s.d.id)}>
          <motion.path fill="none" stroke={s.kind === "lost" ? "url(#fade)" : HUE[s.kind]} strokeWidth={s.width} initial={calm ? false : { pathLength: 0, d: s.path }} animate={{ pathLength: 1, d: s.path }} transition={{ pathLength: { duration: 1.3, delay: i * 0.05, ease: [0.3, 0.7, 0.2, 1] }, d: { duration: 0.6 } }} />
          {s.kind !== "lost" && !calm && <path d={s.path} fill="none" stroke="var(--color-paper)" strokeOpacity={0.9} strokeWidth={Math.max(1.2, Math.min(3, s.width * 0.16))} strokeLinecap="round" strokeDasharray="1 58" className="animate-[flow_2.6s_linear_infinite]" style={{ animationDelay: `${-i * 0.7}s` }} />}
          {s.kind === "live" && <circle cx={s.end[0]} cy={s.end[1]} r={Math.max(5, s.width / 2 + 2)} fill="var(--color-ink)" stroke="var(--color-paper)" strokeWidth={2} />}
        </g>
      ))}
    </svg>
  );
}

function DealCard({ d, now, small, hot, faint, onHot, onDrag, onOpen }: { d: Deal; now: number; small?: boolean; hot: boolean; faint: boolean; onHot: (id: string | null) => void; onDrag: (on: boolean) => void; onOpen: () => void }) {
  const t = useT(), stay = now - +new Date(since(d)), open = d.stage !== "won" && d.stage !== "lost", late = open && !!d.expectedAt && +new Date(d.expectedAt) < now;
  return (
    <motion.li layoutId={`deal-${d.id}`} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
      <button
        type="button" draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", d.id); onDrag(true); }} onDragEnd={() => onDrag(false)} onClick={onOpen} onMouseEnter={() => onHot(d.id)} onMouseLeave={() => onHot(null)} onFocus={() => onHot(d.id)} onBlur={() => onHot(null)}
        className={clsx("block w-full cursor-grab rounded-md border bg-paper p-3.5 text-left transition-[border-color,opacity] duration-200 active:cursor-grabbing", hot ? "border-ink" : "border-transparent", faint && "opacity-50")}
      >
        <span className="flex items-start justify-between gap-2"><b className="min-w-0 truncate">{d.company || d.contact}</b>{d.owner && !small && <span title={d.owner} className="-mr-1 -mt-1"><Who p={{ avatar: d.ownerAvatar, name: d.owner }} size={28} className="!rounded-full" /></span>}</span>
        <span className="line-clamp-2 block text-sm leading-snug text-ink-2">{d.title}</span>
        <span className={clsx("head tnum block text-[26px]", small ? "mt-1" : "mt-2.5")}>{money(d.amount, d.currency)}</span>
        {!small && <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs">{d.expectedAt && open && <span className={clsx("flex items-center gap-1", late ? "font-semibold text-sun" : "text-ink-3")}><CalendarClock size={13} />{t(late ? "ждали {day}" : "ждём {day}", { day: day(d.expectedAt) })}</span>}<span className={open && stay > SLOW ? "font-semibold text-sun" : "text-ink-3"}>{t(open ? "на этапе {n}" : "закрыта {n} назад", { n: span(stay) })}</span></span>}
      </button>
    </motion.li>
  );
}

/** Сколько денег впереди: в работе, вероятно, и когда ждать. */
function Ahead({ rows, live, odds, cur, now }: { rows: Deal[]; live: Deal[]; odds: ReturnType<typeof chances>; cur: string; now: number }) {
  const t = useT(), f = forecast(live, odds.by, new Date(now)), won = rows.filter((d) => d.stage === "won"), max = Math.max(1, ...f.months.map((m) => m.sum));
  const likely = live.reduce((s, d) => s + d.amount * odds.by[reached(d)], 0), pace = won.map((d) => +new Date(since(d)) - +new Date(d.path[0]?.at ?? d.createdAt)).filter((x) => x > 0).sort((a, b) => a - b);
  return (
    <section className="grid gap-x-12 gap-y-6 border-t border-line-2 pb-5 pt-5 lg:grid-cols-2 xl:grid-cols-[auto_minmax(260px,0.8fr)_minmax(0,1fr)]">
      <div className="max-w-[500px]">
        <h2 className="text-[24px]">{t("Вероятно получим")}</h2>
        <p className="sign mt-4 text-[clamp(76px,8.6vw,150px)]">{money(likely, cur)}</p>
        <p className="mt-4 text-sm text-ink-3">{t(odds.own ? "Вероятность считаем по вашим {n} закрытым сделкам: {p}." : "Закрытых сделок пока {n}, поэтому берём обычную вероятность по этапам: {p}. После пяти посчитаем по вашим.", { n: odds.closed, p: odds.by.slice(0, 4).map((x) => `${Math.round(x * 100)} %`).join(", ") })}</p>
      </div>
      <dl className="flex flex-col justify-between self-stretch">
        {([["В работе", money(sum(live), cur)], ["Выиграно за два месяца", money(sum(won), cur), "text-go"], ["От знакомства до оплаты", pace.length ? span(pace[Math.floor(pace.length / 2)]) : "—"]] as const).map(([name, value, tone], i) => <div key={name} className={clsx("flex flex-1 items-center justify-between gap-4 py-2", i > 0 && "border-t border-line")}><dt className="text-ink-2">{t(name)}</dt><dd className={clsx("head whitespace-nowrap text-[36px]", tone)}>{value}</dd></div>)}
      </dl>
      <div className="flex flex-col lg:max-xl:col-span-2">
        <h2 className="text-[24px]">{t("Когда ждать оплату")}</h2>
        <div className="mt-3 grid flex-1 grid-cols-4 gap-3">
          {f.months.map((m, i) => (
            <div key={i} className="flex min-w-0 flex-col justify-end text-center">
              <span className="tnum truncate text-sm font-semibold">{m.sum ? moneyShort(m.likely, cur) : ""}</span>
              <span className="relative mt-1 flex h-24 items-end overflow-hidden border-b border-line-2">
                <i className="absolute inset-x-0 bottom-0 origin-bottom  bg-ground-2 motion-safe:animate-[rise_.7s_var(--ease-out-soft)_both]" style={{ height: `${(m.sum / max) * 100}%` }} />
                <i className="relative block w-full origin-bottom  bg-ink motion-safe:animate-[rise_.7s_var(--ease-out-soft)_both]" style={{ height: `${(m.likely / max) * 100}%`, animationDelay: `${0.15 + i * 0.07}s` }} />
              </span>
              <span className="mt-1.5 truncate text-sm text-ink-2">{monthName(m.month)}</span><span className="tnum truncate text-xs text-ink-3">{m.sum ? t("из {sum}", { sum: moneyShort(m.sum, cur) }) : "—"}</span>
            </div>
          ))}
        </div>
        {(f.none > 0 || f.later > 0) && <p className="mt-3 text-sm text-ink-3">{[f.later && t("Позже: {sum}", { sum: money(f.later, cur) }), f.none && t("Без даты: {sum}", { sum: money(f.none, cur) })].filter(Boolean).join(". ")}</p>}
      </div>
    </section>
  );
}

const asDay = (d: string | null) => { if (!d) return ""; const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

/** Новая сделка или правка имеющейся. */
export function DealForm({ d, contactId, close }: { d?: Deal; contactId?: string; close: () => void }) {
  const t = useT(), compose = useComposer(), staff = useOverview().data?.staff ?? [], people = useContacts("").data ?? [];
  const [v, set] = useState({ contactId: d?.contactId ?? contactId ?? "", title: d?.title ?? "", amount: d ? String(d.amount / 100) : "", currency: (d?.currency ?? "USD") as string, stage: (d?.stage ?? "new") as DealStage, ownerId: d?.ownerId ?? "", expected: asDay(d?.expectedAt ?? null) });
  const save = useAct(() => {
    const body = { title: v.title, amount: Math.round(Number(v.amount || 0) * 100), stage: v.stage, ownerId: v.ownerId || null, expectedAt: v.expected ? new Date(`${v.expected}T12:00`).toISOString() : null };
    return d ? api.patch(`/deals/${d.id}`, body) : api.post("/deals", { ...body, contactId: v.contactId, currency: v.currency });
  }, () => close());
  const del = useAct(() => api.del(`/deals/${d!.id}`), () => close());
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {d ? (
        <>
          <p className="text-ink-2"><Link href={`/app/clients?id=${d.contactId}`} className="font-semibold text-ink underline decoration-line-2 underline-offset-3 hover:decoration-ink">{d.contact}</Link>{d.company && `, ${d.company}`}</p>
          {d.path.length > 0 && <ol className="flex flex-wrap gap-y-2">{d.path.map((p, i) => <li key={i} className="flex items-center text-sm"><span className={clsx("rounded-full px-3 py-1", i === d.path.length - 1 ? "bg-ink font-semibold text-ground" : "bg-ground-2 text-ink-2")}>{t(DEAL_STAGES[p.stage].label)}, {day(p.at)}</span>{i < d.path.length - 1 && <i className="h-0.5 w-4 bg-line-2" />}</li>)}</ol>}
        </>
      ) : !contactId && <Field label="Клиент" hint={people.length ? undefined : <Link href="/app/clients" className="underline">{t("Сначала добавьте клиента")}</Link>}>{(p) => <Select {...p} required value={v.contactId} onChange={(e) => set({ ...v, contactId: e.target.value })}><option value="">{t("Выберите")}</option>{people.map((c) => <option key={c.id} value={c.id}>{c.company ? `${c.company}, ${c.name}` : c.name}</option>)}</Select>}</Field>}
      <Field label="Название">{(p) => <Input {...p} required maxLength={160} value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Сумма">{(p) => <span className="flex gap-2"><Input {...p} type="number" required min={0} max={1e10} step="0.01" value={v.amount} onChange={(e) => set({ ...v, amount: e.target.value })} />{!d && <Select aria-label={t("Валюта")} className="shrink-0" style={{ width: 92, paddingInline: 10 }} value={v.currency} onChange={(e) => set({ ...v, currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</Select>}</span>}</Field>
        <Field label="Когда ждём оплату">{(p) => <Input {...p} type="date" value={v.expected} onChange={(e) => set({ ...v, expected: e.target.value })} />}</Field>
        <Field label="Этап">{(p) => <Select {...p} value={v.stage} onChange={(e) => set({ ...v, stage: e.target.value as DealStage })}>{STAGES.map((s) => <option key={s} value={s}>{t(DEAL_STAGES[s].label)}</option>)}</Select>}</Field>
        <Field label="Кто ведёт">{(p) => <Select {...p} value={v.ownerId} onChange={(e) => set({ ...v, ownerId: e.target.value })}><option value="">{t("Никто")}</option>{staff.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
      </div>
      <div className="flex flex-wrap items-center gap-2"><Button type="submit" busy={save.isPending}>{t("Сохранить")}</Button>
        {d && <><Button look="soft" onClick={() => { close(); compose({ title: t("Следующий шаг по сделке «{name}»", { name: d.title }), brief: `${d.contact}${d.company ? `, ${d.company}` : ""}`, staffId: d.ownerId ?? undefined, contact: { id: d.contactId, name: d.company || d.contact } }); }}>{t("Дать задачу")}</Button>
        <span className="ml-auto"><Confirm title="Удалить сделку?" text="Восстановить её не получится." action="Удалить" onYes={() => del.mutateAsync().catch(() => {})}>{(ask) => <IconButton label="Удалить" onClick={ask}><Trash2 size={18} /></IconButton>}</Confirm></span></>}</div>
    </form>
  );
}
