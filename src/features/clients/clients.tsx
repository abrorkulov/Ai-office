"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useRef, useState } from "react";
import { motion } from "motion/react";
import { BellRing, Contact as Cards, Download, Plus, Search, Upload } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { day, money, span } from "@/shared/format";
import { decodeText } from "@/shared/decode";
import { useT } from "@/shared/i18n";
import { useNow } from "@/ui/hooks";
import { Button, buttonClass, Empty, Field, Input, Modal, PageHead, Ready, Seg, Textarea } from "@/ui/kit";
import { useAct, useBoss, useContacts, type Contact, type ContactFull } from "../app/data";
import { ClientCard } from "./client";
import { Pulse } from "./pulse";

const DAY = 864e5, QUIET = 14 * DAY;
type View = "all" | "due" | "deals";

/** Пора связаться: подошла назначенная дата или по открытой сделке давно не говорили. */
const due = (c: Contact, now: number) => (c.nextAt ? +new Date(c.nextAt) <= now : c.deals > 0 && now - +new Date(c.lastAt ?? c.createdAt) > QUIET);

export function ClientsPage() {
  const id = useSearchParams().get("id"), router = useRouter();
  const show = (to: string | null) => router.replace(to ? `/app/clients?id=${to}` : "/app/clients", { scroll: !!to });
  return id ? <ClientCard key={id} id={id} close={() => show(null)} /> : <List onOpen={show} />;
}

/** Список, где у каждого клиента своя кардиограмма общения за двенадцать недель. */
function List({ onOpen }: { onOpen: (id: string) => void }) {
  const t = useT(), now = useNow(60_000), boss = useBoss();
  const [text, setText] = useState(""), [add, setAdd] = useState(false), [view, setView] = useState<View>("all");
  const q = useContacts(useDeferredValue(text.trim())), file = useRef<HTMLInputElement>(null);
  const load = useAct((csv: string) => api.post<{ added: number; skipped: number }>("/contacts/import", { csv }), (r) => void toast.success(t("Добавлено: {n}. Пропущено повторов и пустых строк: {k}", { n: r.added, k: r.skipped })));
  const all = q.data ?? [];
  return (
    <>
      <PageHead title="Клиенты">
        {boss && <><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; if (f.size > 2_000_000) return void toast.error(t("Файл больше 2 МБ")); void f.arrayBuffer().then((x) => load.mutate(decodeText(x)), () => toast.error(t("Файл не прочитался"))); }} /><Button look="paper" busy={load.isPending} onClick={() => file.current?.click()}><Upload size={18} />{t("Загрузить CSV")}</Button><a href="/api/export?what=contacts" className={buttonClass("paper")}><Download size={18} />{t("Скачать")}</a></>}
        <Button onClick={() => setAdd(true)}><Plus size={19} />{t("Новый клиент")}</Button>
      </PageHead>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-72"><Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!pl-11" aria-label={t("Искать клиента")} placeholder={t("Имя, компания, почта или телефон")} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <Seg<View> label="Кого показать" value={view} onChange={setView} items={[{ id: "all", label: "Все" }, { id: "due", label: "Пора связаться", count: all.filter((c) => due(c, now)).length }, { id: "deals", label: "Со сделками", count: all.filter((c) => c.deals).length }]} />
      </div>
      <Ready q={q}>
        {(list) => {
          const rows = list.filter((c) => (view === "due" ? due(c, now) : view === "deals" ? c.deals > 0 : true)).map((c) => ({ c, call: due(c, now) })).sort((a, b) => Number(b.call) - Number(a.call));
          return rows.length ? (
            <div className="border-t border-line-2">
              <div className="grid grid-cols-[minmax(0,1.3fr)_360px_200px_170px] gap-8 border-b border-line py-2.5 text-sm text-ink-3 max-lg:hidden"><span>{t("Клиент")}</span><span>{t("Общение за три месяца")}</span><span>{t("Последний разговор")}</span><span className="text-right">{t("В сделках")}</span></div>
              <ul>
                {rows.map(({ c, call }, i) => { const quiet = c.lastAt ? now - +new Date(c.lastAt) : null; return (
                  <motion.li key={c.id} layout="position" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 12) * 0.03, duration: 0.35 }} className="border-b border-line last:border-0">
                    <button type="button" onClick={() => onOpen(c.id)} className="grid w-full items-center gap-x-6 gap-y-2 py-3 text-left transition-[background-color,padding] duration-300 hover:bg-ink hover:px-4 hover:text-ground hover:[--color-ink-3:var(--color-ground)] hover:[--color-ink:var(--color-ground)] hover:[--color-sun:var(--color-ground)] lg:grid-cols-[minmax(0,1.3fr)_360px_200px_170px] lg:gap-x-8">
                      <span className="min-w-0"><span className="block min-w-0"><b className="head block truncate py-0.5 text-[clamp(24px,1.9vw,30px)]">{c.company || c.name}</b><span className="block truncate text-sm text-ink-3">{c.company ? c.name : c.email || c.phone}</span></span></span>
                      <Pulse w={360} h={52} stroke={2} color={call ? "var(--color-sun)" : "var(--color-ink)"} beats={c.weeks.flatMap((n, k) => (n ? [{ at: (k + 0.5) / c.weeks.length, force: Math.min(1, 0.35 + n * 0.2) }] : []))} />
                      <span className="min-w-0 text-sm"><span className={clsx("block truncate text-[15px]", quiet !== null && quiet > QUIET && "text-sun")}>{quiet === null ? t("Ещё не общались") : t("{n} назад", { n: span(quiet) })}</span>{c.nextAt && <span className={clsx("flex items-center gap-1.5 truncate", call ? "font-semibold text-sun" : "text-ink-3")}><BellRing size={13} className="shrink-0" />{t(call ? "Связаться: {day}" : "Следующий: {day}", { day: day(c.nextAt) })}</span>}</span>
                      <span className="head tnum text-right text-[28px] max-lg:text-left">{c.sums.length ? c.sums.map((s) => money(s.sum, s.currency)).join(" + ") : <span className="font-normal text-ink-3 max-lg:hidden">—</span>}</span>
                    </button>
                  </motion.li>
                ); })}
              </ul>
            </div>
          ) : <Empty icon={Cards} title={text || view !== "all" ? "Никого не нашлось" : "Клиентов пока нет"} text={text ? "Попробуйте другое слово" : view !== "all" ? "Здесь пусто, и это хорошо" : "Добавьте клиента вручную или загрузите список из Excel, сохранённый как CSV"} />;
        }}
      </Ready>
      <Modal open={add} onClose={() => setAdd(false)} title="Новый клиент"><ContactForm close={() => setAdd(false)} saved={onOpen} /></Modal>
    </>
  );
}

export function ContactForm({ c, close, saved }: { c?: ContactFull; close: () => void; saved?: (id: string) => void }) {
  const t = useT();
  const [v, set] = useState({ name: c?.name ?? "", company: c?.company ?? "", email: c?.email ?? "", phone: c?.phone ?? "", notes: c?.notes ?? "" });
  const save = useAct(async () => (c ? (await api.patch(`/contacts/${c.id}`, v), c.id) : (await api.post<{ id: string }>("/contacts", v)).id), (id) => { close(); saved?.(id); });
  const on = (k: keyof typeof v) => (e: { target: { value: string } }) => set({ ...v, [k]: e.target.value });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Имя">{(p) => <Input {...p} required autoFocus={!c} maxLength={120} value={v.name} onChange={on("name")} />}</Field>
      <Field label="Компания">{(p) => <Input {...p} maxLength={120} value={v.company} onChange={on("company")} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Почта">{(p) => <Input {...p} type="email" value={v.email} onChange={on("email")} />}</Field><Field label="Телефон">{(p) => <Input {...p} type="tel" maxLength={40} value={v.phone} onChange={on("phone")} />}</Field></div>
      <Field label="Заметки" hint="Это прочитает и ИИ, когда будет писать клиенту">{(p) => <Textarea {...p} rows={4} maxLength={8000} value={v.notes} onChange={on("notes")} />}</Field>
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={close}>{t("Отмена")}</Button><Button type="submit" busy={save.isPending}>{t("Сохранить")}</Button></div>
    </form>
  );
}
