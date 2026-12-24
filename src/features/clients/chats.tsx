"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowRight, MessageCircle, RefreshCw, Search, SendHorizontal, Sparkles, UserPlus, X } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { DEAL_STAGES } from "@/shared/catalog";
import { clock, day, money, span, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useNow, useSize } from "@/ui/hooks";
import { initials, Who } from "@/ui/person";
import { Button, buttonClass, Empty, IconButton, Input, PageHead, Ready, Select, Textarea } from "@/ui/kit";
import { useAct, useContact, useContacts, useMe, useThread, useThreads, type ThreadFull } from "../app/data";
import { useComposer } from "../tasks/composer";
import { Pulse } from "./pulse";

/** Переписка: слева разговоры, в середине чат с черновиком ИИ, справа всё, что известно о клиенте. */
export function MessagesPage() {
  const t = useT(), q = useThreads(), boss = useMe().data?.role !== "member", router = useRouter(), id = useSearchParams().get("id"), [text, setText] = useState("");
  const show = (to: string | null) => router.replace(to ? `/app/messages?id=${to}` : "/app/messages", { scroll: false });
  return (
    <>
      <PageHead title="Сообщения" />
      <Ready q={q}>
        {(list) => {
          if (!list.length) return <Empty icon={MessageCircle} title="Сообщений пока нет" text="Подключите бота в Telegram, и сообщения клиентов будут приходить сюда. ИИ подготовит ответ, отправите его вы" action={boss && <Link href="/app/settings?s=telegram" className={buttonClass("ink")}>{t("Подключить Telegram")}</Link>} />;
          const word = text.trim().toLowerCase(), rows = list.filter((x) => !word || x.name.toLowerCase().includes(word) || (x.last ?? "").toLowerCase().includes(word)), cur = id ?? list[0].id;
          return (
            <div className="grid min-h-0 flex-1 overflow-hidden border-t border-line-2 md:h-[calc(100dvh-250px)] md:flex-none grid-cols-[minmax(0,1fr)] md:grid-cols-[290px_minmax(0,1fr)]">
              <div className={clsx("flex min-h-0 flex-col border-line md:border-r", id && "max-md:hidden")}>
                <label className="relative m-3 block"><Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!h-10 !pl-9" aria-label={t("Искать переписку")} placeholder={t("Искать")} value={text} onChange={(e) => setText(e.target.value)} /></label>
                <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                  {rows.map((x) => (
                    <li key={x.id}>
                      <button type="button" aria-pressed={x.id === cur} onClick={() => show(x.id)} className="relative isolate flex w-full items-center gap-3 rounded-md px-3 py-3 text-left">
                        {x.id === cur && <motion.span layoutId="thread" className="absolute inset-0 -z-10 rounded-md bg-ground-2 max-md:hidden" transition={{ type: "spring", stiffness: 380, damping: 36 }} />}
                        <span className="grid size-11 shrink-0 place-items-center rounded-full border border-line-2 bg-ground-2 text-sm font-semibold text-ink-2">{initials(x.name)}</span>
                        <span className="min-w-0 flex-1"><span className="flex items-baseline justify-between gap-2"><b className="truncate">{x.name}</b><span className="shrink-0 text-xs text-ink-3">{when(x.lastAt)}</span></span><span className={clsx("block truncate text-sm", x.unread ? "font-semibold" : "text-ink-3")}>{x.last}</span></span>
                        {x.unread > 0 && <span className="tnum grid h-5.5 min-w-5.5 shrink-0 place-items-center rounded-full bg-sun px-1.5 text-xs font-bold text-ground">{x.unread}</span>}
                      </button>
                    </li>
                  ))}
                  {!rows.length && <li className="px-3 py-4 text-ink-3">{t("Ничего не нашлось")}</li>}
                </ul>
              </div>
              <div className={clsx("min-h-0 min-w-0", !id && "max-md:hidden")}><Thread key={cur} id={cur} back={() => show(null)} /></div>
            </div>
          );
        }}
      </Ready>
    </>
  );
}

function Thread({ id, back }: { id: string; back: () => void }) {
  const t = useT(), q = useThread(id), box = useRef<HTMLDivElement>(null);
  const n = q.data?.messages.length ?? 0, ask = q.data?.draft.ask?.id;
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [n, ask]);
  return (
    <Ready q={q}>
      {(d) => (
        <div className="grid h-full min-h-0 xl:grid-cols-[minmax(0,1fr)_320px]">
          <section className="flex min-h-0 min-w-0 flex-col">
            <header className="flex h-[66px] shrink-0 items-center gap-3 border-b border-line px-4 sm:px-6"><IconButton label="Назад" className="-ml-2 md:!hidden" onClick={back}><ArrowLeft size={20} /></IconButton><h2 className="min-w-0 flex-1 truncate text-[38px]">{d.name}</h2>{d.person && <span className="flex items-center gap-2.5 text-sm text-ink-2"><span className="max-sm:hidden">{t("Ответы готовит {name}", { name: d.person.name })}</span><Who p={d.person} size={34} className="!rounded-full" /></span>}</header>
            <div ref={box} className="min-h-0 flex-1 overflow-y-auto px-4 py-5 max-md:max-h-[52vh] sm:px-6">
              <ol className="space-y-2.5">
                {d.messages.map((m, i) => {
                  const out = m.direction === "out", prev = d.messages[i - 1], fresh = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString(), demo = m.status === "failed" && m.error.startsWith("Пробная компания");
                  return (
                    <li key={m.id}>
                      {fresh && <p className="my-4 text-center text-sm text-ink-3 first:mt-0">{day(m.createdAt)}</p>}
                      <motion.div initial={i > n - 3 ? { opacity: 0, y: 14 } : false} animate={{ opacity: 1, y: 0 }} className={clsx("flex", out && "justify-end")}>
                        <div className={clsx("max-w-[82%] rounded-md px-4 py-2.5", out ? "bg-ink text-ground" : "bg-paper")}>
                          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.text}</p>
                          <p className={clsx("mt-0.5 text-right text-xs", out ? "text-ground/65" : "text-ink-3")}>{out && `${m.authorName}, `}{clock(m.createdAt)}{m.status === "queued" && `, ${t("отправляется")}`}</p>
                          {m.status === "failed" && <p className={clsx("mt-1 text-sm font-semibold", !demo && "text-stop")}>{demo ? t("Пробная компания: клиенту не отправлено") : `${t("Не доставлено")}${m.error ? `: ${t(m.error)}` : ""}`}</p>}
                        </div>
                      </motion.div>
                    </li>
                  );
                })}
              </ol>
            </div>
            {d.connected ? <Answer id={id} d={d} /> : <p className="border-t border-line px-6 py-4 text-ink-2">{t("Бот отключён, ответить отсюда нельзя")}</p>}
          </section>
          <Side d={d} />
        </div>
      )}
    </Ready>
  );
}

/** Место ответа. ИИ пишет черновик на глазах, человек правит и отправляет или пишет сам. */
function Answer({ id, d }: { id: string; d: ThreadFull }) {
  const t = useT(), boss = useMe().data?.role !== "member", [text, set] = useState(""), [hint, setHint] = useState<string | null>(null);
  const send = useAct(() => api.post(`/threads/${id}`, { text: text.trim() }), () => set(""));
  const draft = useAct(() => api.post(`/threads/${id}/draft`, { hint: hint ?? "" }), () => setHint(null));
  const p = d.person, ask = d.draft.ask;
  return (
    <div className="shrink-0 border-t border-line py-4 sm:px-4">
      <AnimatePresence mode="wait" initial={false}>
        {ask && p ? <motion.div key={ask.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24 }}><DraftBox ask={ask} runId={d.draft.runId!} p={p} boss={boss} /></motion.div>
          : d.draft.busy && p ? <motion.div key="busy" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-4 rounded-lg border border-line-2 bg-paper p-4"><Who p={p} size={46} /><div className="min-w-0 flex-1"><p className="font-semibold">{t("{name} читает переписку и документы", { name: p.name })}</p><span aria-hidden className="mt-2.5 block space-y-1.5">{[92, 74, 40].map((w, i) => <i key={i} className="block h-2 origin-left rounded-full bg-line-2 motion-safe:animate-[grow_1.6s_var(--ease-out-soft)_infinite_alternate]" style={{ width: `${w}%`, animationDelay: `${i * 0.28}s` }} />)}</span></div></motion.div>
          : (
            <motion.div key="own" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              {d.draft.error && <p className="mb-2 px-1 text-sm font-medium text-stop">{t(d.draft.error)}</p>}
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}><Textarea aria-label={t("Ответ клиенту")} placeholder={t("Ответить самому")} rows={2} className="!min-h-0" maxLength={4000} value={text} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} /><IconButton label="Отправить" type="submit" disabled={!text.trim() || send.isPending} className="!size-11 !bg-ink !text-ground"><SendHorizontal size={20} /></IconButton></form>
              {p && (hint === null ? <Button look="ghost" size="sm" className="mt-2" busy={draft.isPending} disabled={!p.enabled} onClick={() => draft.mutate()}><Sparkles size={16} />{t(p.enabled ? "Пусть ответ подготовит {name}" : "{name} на паузе", { name: p.name })}</Button> : null)}
              {p?.enabled && (hint === null ? <Button look="ghost" size="sm" className="mt-2" onClick={() => setHint("")}>{t("Подсказать, что ответить")}</Button> : <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); draft.mutate(); }}><Input autoFocus maxLength={500} aria-label={t("Что учесть в ответе")} placeholder={t("Например: предложи созвон в четверг")} value={hint} onChange={(e) => setHint(e.target.value)} /><Button type="submit" busy={draft.isPending}>{t("Подготовить")}</Button><IconButton label="Отмена" onClick={() => setHint(null)}><X size={18} /></IconButton></form>)}
            </motion.div>
          )}
      </AnimatePresence>
    </div>
  );
}

/** Черновик ИИ появляется по буквам, потом его можно править. */
function DraftBox({ ask, runId, p, boss }: { ask: { id: string; text: string }; runId: string; p: NonNullable<ThreadFull["person"]>; boss: boolean }) {
  const t = useT(), calm = useReducedMotion(), [shown, setShown] = useState(0), [text, set] = useState(ask.text), [other, setOther] = useState<string | null>(null);
  const typed = calm ? ask.text.length : shown, ready = typed >= ask.text.length;
  useEffect(() => {
    if (ready) return;
    const id = setInterval(() => setShown((n) => n + 4), 22);
    return () => clearInterval(id);
  }, [ready]);
  const decide = useAct((v: { approve: boolean; comment?: string }) => api.post(`/approvals/${ask.id}`, { approve: v.approve, comment: v.comment ?? "", ...(v.approve && text.trim() !== ask.text ? { input: { text: text.trim() } } : {}) }));
  const stop = useAct(() => api.post(`/runs/${runId}/cancel`, {}));
  return (
    <div className="rounded-lg border border-sun/60 bg-paper p-3 sm:p-4">
      <div className="mb-2 flex items-center gap-3"><Who p={p} size={34} /><p className="min-w-0 flex-1 truncate"><b>{p.name}</b> <span className="text-ink-2">{t("предлагает ответ")}</span></p><span className="text-sm font-semibold text-sun">{t("Клиент его ещё не видит")}</span></div>
      <Textarea aria-label={t("Черновик ответа")} readOnly={!ready || !boss} rows={5} maxLength={4000} value={ready ? text : ask.text.slice(0, typed)} onChange={(e) => set(e.target.value)} />
      {!boss ? <p className="mt-2 text-sm text-ink-3">{t("Отправить может владелец или администратор")}</p> : other === null ? (
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button look="go" busy={decide.isPending} disabled={!text.trim()} onClick={() => decide.mutate({ approve: true })}><SendHorizontal size={17} />{t("Отправить клиенту")}</Button><Button look="paper" onClick={() => setOther("")}><RefreshCw size={16} />{t("Другой вариант")}</Button><Button look="ghost" busy={stop.isPending} onClick={() => stop.mutate()}>{t("Отвечу сам")}</Button></div>
      ) : <form className="mt-3 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); decide.mutate({ approve: false, comment: other.trim() || "Предложи другой вариант" }); }}><Input autoFocus maxLength={1000} aria-label={t("Что изменить")} placeholder={t("Что изменить: короче, мягче, без цены")} value={other} onChange={(e) => setOther(e.target.value)} /><Button type="submit" busy={decide.isPending}>{t("Переписать")}</Button><IconButton label="Отмена" onClick={() => setOther(null)}><X size={18} /></IconButton></form>}
    </div>
  );
}

function Side({ d }: { d: ThreadFull }) {
  const t = useT(), now = useNow(60_000), compose = useComposer(), c = useContact(d.contactId).data, [box, { w }] = useSize<HTMLDivElement>();
  if (!d.contactId) return <Unknown id={d.id} />;
  const from = now - 84 * 864e5, talks = (c?.line ?? []).filter((x) => ["call", "meeting", "letter", "in", "out"].includes(x.kind)), open = c?.deals.filter((x) => x.stage !== "won" && x.stage !== "lost") ?? [];
  return (
    <aside className="min-h-0 overflow-y-auto border-line p-5 max-xl:border-t xl:border-l">
      {c && (
        <>
          <Link href={`/app/clients?id=${c.id}`} className="group flex items-center gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-full border border-line-2 bg-ground-2 font-bold">{initials(c.company || c.name)}</span><span className="min-w-0 flex-1"><b className="block truncate text-[17px] group-hover:underline">{c.company || c.name}</b><span className="block truncate text-sm text-ink-3">{c.company ? c.name : c.email}</span></span><ArrowRight size={18} className="text-ink-3" /></Link>
          <div ref={box} className="mt-4 h-14">{w > 0 && <Pulse w={w} h={52} beats={talks.filter((x) => +new Date(x.at) > from).map((x) => ({ at: (+new Date(x.at) - from) / (now - from), force: x.kind === "meeting" ? 1 : x.kind === "call" ? 0.75 : 0.5 }))} />}</div>
          <p className="text-sm text-ink-3">{t("Общение за три месяца")}</p>
          <h3 className="mb-1 mt-5 text-[23px]">{t("Сделки")}</h3>
          {open.length ? <ul className="space-y-2">{open.map((x) => <li key={x.id}><span className="flex justify-between gap-3"><span className="truncate">{x.title}</span><b className="tnum shrink-0">{money(x.amount, x.currency)}</b></span><span className="text-sm text-ink-3">{t(DEAL_STAGES[x.stage].label)}, {span(now - +new Date(x.since))}</span></li>)}</ul> : <p className="text-ink-3">{t("Открытых сделок нет")}</p>}
          {c.notes && <><h3 className="mb-1 mt-5 text-[23px]">{t("Что важно помнить")}</h3><p className="line-clamp-6 whitespace-pre-wrap text-ink-2 [overflow-wrap:anywhere]">{c.notes}</p></>}
          {c.nextAt && <p className="mt-5 rounded-md bg-ground px-3.5 py-2.5 text-sm">{t("Следующий разговор")}: <b>{day(c.nextAt)}</b></p>}
          <Button look="paper" className="mt-5 w-full" onClick={() => compose({ title: t("Письмо для {name}", { name: c.name }), brief: d.messages.slice(-3).map((m) => `${m.authorName}: ${m.text}`).join("\n"), contact: { id: c.id, name: c.company || c.name } })}>{t("Дать задачу")}</Button>
        </>
      )}
    </aside>
  );
}

/** Собеседника ещё нет в базе: завести нового клиента или связать с известным. */
function Unknown({ id }: { id: string }) {
  const t = useT(), list = useContacts("").data ?? [], [pick, setPick] = useState("");
  const save = useAct((contactId?: string) => api.post(`/threads/${id}/contact`, contactId ? { contactId } : {}), "Переписка связана с клиентом");
  return (
    <aside className="border-line p-5 max-xl:border-t xl:border-l">
      <h3 className="text-[26px]">{t("Кто это?")}</h3><p className="mt-1 text-ink-2">{t("Свяжите переписку с клиентом, и ИИ будет отвечать с учётом его сделок и заметок.")}</p>
      <Button className="mt-4 w-full" busy={save.isPending} onClick={() => save.mutate(undefined)}><UserPlus size={17} />{t("Добавить нового клиента")}</Button>
      {list.length > 0 && <div className="mt-4 border-t border-line pt-4"><Select aria-label={t("Известный клиент")} value={pick} onChange={(e) => setPick(e.target.value)}><option value="">{t("Или выберите из базы")}</option>{list.map((c) => <option key={c.id} value={c.id}>{c.company ? `${c.company}, ${c.name}` : c.name}</option>)}</Select>{pick && <Button look="paper" className="mt-2 w-full" busy={save.isPending} onClick={() => save.mutate(pick)}>{t("Связать")}</Button>}</div>}
    </aside>
  );
}
