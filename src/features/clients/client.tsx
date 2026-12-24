"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Handshake, ListChecks, Mail, MessageCircle, Pencil, Phone, Plus, Send, Sparkles, StickyNote, Trash2, UserX, Users, X, type LucideIcon } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { DEAL_STAGES } from "@/shared/catalog";
import { day, money, span, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow, useSize } from "@/ui/hooks";
import { Button, buttonClass, Confirm, Empty, IconButton, Loading, Modal, Seg, Textarea } from "@/ui/kit";
import { useAct, useContact, useDeals, useMe, type ContactFull } from "../app/data";
import { useComposer } from "../tasks/composer";
import { TASK } from "../team/status";
import { ContactForm } from "./clients";
import { DealForm } from "./deals";
import { Pulse } from "./pulse";

const DAY = 864e5;
type Item = ContactFull["line"][number];
const KIND: Record<Item["kind"], { label: string; icon: LucideIcon; force: number }> = {
  call: { label: "Звонок", icon: Phone, force: 0.75 }, meeting: { label: "Встреча", icon: Users, force: 1 }, letter: { label: "Письмо", icon: Mail, force: 0.55 }, note: { label: "Заметка", icon: StickyNote, force: 0 },
  in: { label: "Сообщение", icon: MessageCircle, force: 0.5 }, out: { label: "Ответ", icon: Send, force: 0.4 }, deal: { label: "Сделка", icon: Handshake, force: 0 }, task: { label: "Задача", icon: ListChecks, force: 0 }, start: { label: "Знакомство", icon: Sparkles, force: 0.3 },
};
const TALK = new Set<Item["kind"]>(["call", "meeting", "letter", "note", "in", "out"]);

/** Клиент: сверху пульс отношений, под ним две стороны одной истории — разговоры и работа. */
export function ClientCard({ id, close }: { id: string; close: () => void }) {
  const t = useT(), q = useContact(id), now = useNow(60_000), compose = useComposer(), deals = useDeals().data ?? [];
  const [edit, setEdit] = useState(false), [deal, setDeal] = useState<string | null>(null), [show, setShow] = useState<"all" | "talk" | "work">("all");
  const del = useAct(() => api.del(`/contacts/${id}`), () => close());
  const next = useAct((nextAt: string | null) => api.patch(`/contacts/${id}`, { nextAt }));
  const c = q.data;
  if (!c) return q.error ? <Empty icon={UserX} title="Клиент не открылся" text={q.error.message} action={<Button onClick={close}>{t("К списку")}</Button>} /> : <Loading rows={6} />;
  const line = c.line.filter((x) => show === "all" || TALK.has(x.kind) === (show === "talk")), name = c.company || c.name, full = deals.find((d) => d.id === deal);
  return (
    <>
      <Button look="ghost" className="-ml-3 mb-3 w-fit" onClick={close}><ArrowLeft size={19} />{t("Все клиенты")}</Button>
      <section>
        <div className="flex flex-wrap items-center items-end gap-x-5 gap-y-4">
          <div className="mr-auto min-w-0"><h1 className="sign truncate py-[0.08em] text-[clamp(64px,9vw,140px)]">{name}</h1><p className="flex flex-wrap gap-x-4 text-ink-2">{c.company && <span>{c.name}</span>}{c.email && <a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a>}{c.phone && <a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} className="tnum hover:underline">{c.phone}</a>}</p></div>
          <div className="flex flex-wrap gap-2">
            {c.threads[0] && <Link href={`/app/messages?id=${c.threads[0].id}`} className={buttonClass("paper")}><MessageCircle size={18} />{t("Переписка")}</Link>}
            <Button onClick={() => compose({ title: t("Письмо для {name}", { name: c.name }), brief: [c.company, c.email, c.notes].filter(Boolean).join("\n"), contact: { id, name } })}><Send size={17} />{t("Дать задачу")}</Button>
            <IconButton label="Изменить" onClick={() => setEdit(true)}><Pencil size={18} /></IconButton>
            <Confirm title="Удалить клиента?" text="Его сделки и история удалятся вместе с карточкой. Восстановить их не получится." action="Удалить" onYes={() => del.mutateAsync().catch(() => {})}>{(ask) => <IconButton label="Удалить" onClick={ask}><Trash2 size={18} /></IconButton>}</Confirm>
          </div>
        </div>
        <History c={c} now={now} />
      </section>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0">
          <Write id={id} />
          <div className="mb-5 mt-7 flex flex-wrap items-center justify-between gap-3"><h2 className="text-[28px]">{t("История")}</h2><Seg label="Что показать" value={show} onChange={setShow} items={[{ id: "all", label: "Всё" }, { id: "talk", label: "Разговоры" }, { id: "work", label: "Сделки и задачи" }]} /></div>
          <Spine id={id} line={line} onDeal={setDeal} />
        </section>
        <aside className="space-y-4">
          <section className={clsx("rounded-lg p-5", c.nextAt && +new Date(c.nextAt) <= now ? "bg-sun-soft" : "bg-paper")}>
            <h2 className="text-[24px]">{t("Следующий разговор")}</h2>
            <p className="head mt-1 text-[34px]">{c.nextAt ? day(c.nextAt) : t("Не назначен")}</p>
            <NextDate value={c.nextAt} busy={next.isPending} onChange={(v) => next.mutate(v)} />
          </section>
          <section className="rounded-lg bg-paper p-5">
            <div className="flex items-center justify-between"><h2 className="text-[24px]">{t("Сделки")}</h2><IconButton label="Новая сделка" onClick={() => setDeal("new")}><Plus size={20} /></IconButton></div>
            {c.deals.length ? <ul className="-mx-2">{c.deals.map((d) => <li key={d.id}><button type="button" disabled={!deals.some((x) => x.id === d.id)} onClick={() => setDeal(d.id)} className="w-full rounded-md px-2 py-2.5 text-left hover:bg-ground-2/60"><span className="flex justify-between gap-3"><b className="truncate">{d.title}</b><span className="tnum shrink-0 font-semibold">{money(d.amount, d.currency)}</span></span><Steps stage={d.stage} /><span className="text-sm text-ink-3">{t(DEAL_STAGES[d.stage].label)}, {span(now - +new Date(d.since))}</span></button></li>)}</ul> : <p className="mt-1 text-ink-3">{t("Пока нет")}</p>}
          </section>
          <section className="rounded-lg bg-paper p-5"><h2 className="text-[24px]">{t("Что важно помнить")}</h2>{c.notes ? <p className="mt-2 whitespace-pre-wrap text-ink-2 [overflow-wrap:anywhere]">{c.notes}</p> : <button type="button" onClick={() => setEdit(true)} className="mt-1 text-left text-ink-3 hover:text-ink">{t("Добавьте заметку: её прочитает и ИИ")}</button>}</section>
        </aside>
      </div>
      <Modal open={edit} onClose={() => setEdit(false)} title="Клиент"><ContactForm c={c} close={() => setEdit(false)} /></Modal>
      <Modal open={deal === "new" || !!full} onClose={() => setDeal(null)} title={deal === "new" ? "Новая сделка" : "Сделка"}>{deal === "new" ? <DealForm contactId={id} close={() => setDeal(null)} /> : full && <DealForm key={full.id} d={full} close={() => setDeal(null)} />}</Modal>
    </>
  );
}

function Steps({ stage }: { stage: keyof typeof DEAL_STAGES }) {
  const list = ["new", "qualified", "proposal", "negotiation", "won"], at = list.indexOf(stage);
  return <span aria-hidden className="my-1.5 flex gap-1">{list.map((s, i) => <i key={s} className={clsx("h-1 flex-1 rounded-full", stage === "lost" ? "bg-stop/50" : i <= at ? (stage === "won" ? "bg-go" : "bg-ink") : "bg-line-2")} />)}</span>;
}

/** Большая кардиограмма от знакомства до сегодняшнего дня и дальше, до следующего разговора. */
function History({ c, now }: { c: ContactFull; now: number }) {
  const t = useT(), [box, { w }] = useSize<HTMLDivElement>();
  const talks = c.line.filter((x) => KIND[x.kind].force > 0), first = Math.min(now - 14 * DAY, ...c.line.map((x) => +new Date(x.at))), ahead = c.nextAt ? Math.max(0, +new Date(c.nextAt) - now) : 0;
  const all = (now - first) * 1.04 + Math.min(ahead, (now - first) * 0.35), k = (x: number) => (x - first) / all, last = c.line.find((x) => TALK.has(x.kind) && x.kind !== "note");
  const months: Date[] = [];
  for (const m = new Date(first), d = new Date(m.getFullYear(), m.getMonth() + 1, 1); +d < now; d.setMonth(d.getMonth() + 1)) months.push(new Date(d));
  return (
    <div className="pb-5 pt-6">
      <dl className="mb-2 flex flex-wrap gap-x-9 gap-y-2">
        {([["Знакомы", span(now - +new Date(c.createdAt))], ["Разговоров", String(talks.filter((x) => x.kind !== "start").length)], ["Последний", last ? t("{n} назад", { n: span(now - +new Date(last.at)) }) : "—"]] as const).map(([l, v]) => <div key={l} className="flex items-baseline gap-2"><dt className="text-sm text-ink-3">{t(l)}</dt><dd className="head tnum text-[27px]">{v}</dd></div>)}
      </dl>
      <div ref={box} className="relative h-28">
        {w > 0 && (
          <>
            {months.map((m) => <span key={+m} className="absolute inset-y-0 border-l border-line pl-1.5 text-xs text-ink-3" style={{ left: k(+m) * w }}><span className="absolute bottom-0 whitespace-nowrap">{day(m)}</span></span>)}
            <Pulse w={w} h={88} stroke={2.4} end={Math.min(1, k(now))} beats={talks.map((x) => ({ at: k(+new Date(x.at)), force: KIND[x.kind].force }))} />
            {w * (1 - k(now)) > 96 && <span className="absolute right-0 top-9 rounded-full border border-line-2 bg-paper px-3 py-1 text-sm font-semibold">{day(c.nextAt!)}</span>}
          </>
        )}
      </div>
    </div>
  );
}

function Write({ id }: { id: string }) {
  const t = useT(), [v, set] = useState<{ kind: "call" | "meeting" | "letter" | "note"; text: string; next: number | null }>({ kind: "call", text: "", next: null });
  const save = useAct(() => api.post(`/contacts/${id}/touches`, { kind: v.kind, text: v.text, ...(v.next ? { nextAt: later(v.next) } : {}) }), () => { set({ ...v, text: "", next: null }); toast.success(t("Записано")); });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (v.text.trim()) save.mutate(); }}>
      <Seg label="Что было" value={v.kind} onChange={(kind) => set({ ...v, kind })} items={[{ id: "call", label: "Звонок" }, { id: "meeting", label: "Встреча" }, { id: "letter", label: "Письмо" }, { id: "note", label: "Заметка" }]} />
      <Textarea aria-label={t("О чём говорили")} placeholder={t(v.kind === "note" ? "Что запомнить" : "О чём говорили и на чём остановились")} className="mt-3" rows={3} maxLength={4000} value={v.text} onChange={(e) => set({ ...v, text: e.target.value })} />
      <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-sm text-ink-3">{t("Вернуться")}</span>{AHEAD.map((x) => <button key={x.n} type="button" aria-pressed={v.next === x.n} onClick={() => set({ ...v, next: v.next === x.n ? null : x.n })} className={clsx("h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors", v.next === x.n ? "border-ink bg-ink text-ground" : "border-line-2 text-ink-2 hover:text-ink")}>{t(x.label)}</button>)}<Button type="submit" className="ml-auto" busy={save.isPending} disabled={!v.text.trim()}>{t("Записать")}</Button></div>
    </form>
  );
}
const AHEAD = [{ n: 1, label: "завтра" }, { n: 7, label: "через неделю" }, { n: 30, label: "через месяц" }];
const later = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(10, 0, 0, 0); return d.toISOString(); };

function NextDate({ value, busy, onChange }: { value: string | null; busy: boolean; onChange: (v: string | null) => void }) {
  const t = useT();
  return <div className="mt-3 flex flex-wrap gap-1.5">{AHEAD.map((x) => <button key={x.n} type="button" disabled={busy} onClick={() => onChange(later(x.n))} className="h-9 rounded-full border border-line-2 px-3 text-sm font-semibold text-ink-2 hover:text-ink">{t(x.label)}</button>)}<input type="date" aria-label={t("Другой день")} value="" onChange={(e) => e.target.value && onChange(new Date(`${e.target.value}T10:00`).toISOString())} className="h-9 w-10 rounded-full border border-line-2 bg-transparent px-2.5 text-transparent" />{value && <IconButton label="Убрать дату" className="!size-9" disabled={busy} onClick={() => onChange(null)}><X size={17} /></IconButton>}</div>;
}

/** Общая ось: слева разговоры, справа сделки и задачи. На телефоне всё по одну сторону. */
function Spine({ id, line, onDeal }: { id: string; line: Item[]; onDeal: (id: string) => void }) {
  const t = useT(), me = useMe().data;
  const del = useAct((touch: string) => api.del(`/contacts/${id}/touches/${touch}`));
  if (!line.length) return <p className="py-6 text-ink-3">{t("Пока ничего. Запишите первый разговор")}</p>;
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-3 before:left-[17px] before:top-3 before:w-0.5 before:bg-line-2 lg:before:left-1/2 lg:before:-translate-x-1/2">
      <AnimatePresence initial={false}>
        {line.map((x) => {
          const k = KIND[x.kind], left = TALK.has(x.kind), own = ["call", "meeting", "letter", "note"].includes(x.kind) && (me?.role !== "member" || me.userName === x.who);
          const title = x.kind === "deal" ? x.title : x.kind === "task" ? x.title : x.kind === "start" ? t(x.title) : "";
          const body = <><p className="flex items-center gap-2 text-sm text-ink-3"><span className="font-semibold text-ink-2">{x.stage ? t(DEAL_STAGES[x.stage].label) : t(k.label)}</span>{x.who && <span className="truncate">{x.who}</span>}<span className="tnum ml-auto shrink-0">{when(x.at)}</span></p>{title && <b className="mt-0.5 block [overflow-wrap:anywhere]">{title}</b>}{x.text && <p className={clsx("mt-0.5 whitespace-pre-wrap [overflow-wrap:anywhere]", title && "text-ink-2")}>{x.text}</p>}{x.status && <p className="mt-0.5 text-sm text-ink-3">{t(TASK[x.status as keyof typeof TASK] ?? x.status)}</p>}</>;
          const box = clsx("block w-full rounded-lg border px-4 py-3 text-left", x.kind === "in" ? "border-transparent bg-ground-2" : x.stage === "won" ? "border-go/40 bg-go-soft" : x.stage === "lost" ? "border-stop/40 bg-stop-soft" : "border-line bg-ground");
          return (
            <motion.li key={x.id} layout="position" initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={clsx("group relative pl-12 lg:w-1/2 lg:pl-0", left ? "lg:pr-9" : "lg:ml-[50%] lg:!pl-9")}>
              <span className={clsx("absolute left-0 top-2.5 grid size-9 place-items-center rounded-full border border-line-2 bg-paper", left ? "lg:-right-[18px] lg:left-auto" : "lg:-left-[18px]", x.stage === "won" && "!border-go text-go", x.stage === "lost" && "!border-stop text-stop")}><k.icon size={16} strokeWidth={1.9} /></span>
              {x.kind === "task" && x.ref ? <Link href={`/app/tasks/${x.ref}`} className={clsx(box, "hover:border-line-2")}>{body}</Link> : (x.kind === "in" || x.kind === "out") && x.ref ? <Link href={`/app/messages?id=${x.ref}`} className={clsx(box, "hover:border-line-2")}>{body}</Link> : x.kind === "deal" && x.ref ? <button type="button" onClick={() => onDeal(x.ref!)} className={clsx(box, "hover:border-line-2")}>{body}</button> : <div className={box}>{body}</div>}
              {own && <button type="button" aria-label={t("Удалить запись")} title={t("Удалить запись")} disabled={del.isPending} onClick={() => del.mutate(x.id)} className="absolute bottom-2 right-2 grid size-8 place-items-center rounded-md bg-ground text-ink-3 opacity-0 transition-opacity hover:text-stop focus-visible:opacity-100 group-hover:opacity-100 lg:right-11"><Trash2 size={15} /></button>}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}
