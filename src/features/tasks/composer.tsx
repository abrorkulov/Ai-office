"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Contact, FileText, Plus, X } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { useT } from "@/shared/i18n";
import { Still, Who } from "@/ui/person";
import { Button, Field, IconButton, Input, Modal, Textarea, Toggle } from "@/ui/kit";
import { useAct, useOverview, type Person } from "../app/data";
import { DOT, LIVE } from "../team/status";

export interface Draft { title?: string; brief?: string; staffId?: string; file?: { id: string; title: string } | null; contact?: { id: string; name: string } }
const Ctx = createContext<(d?: Draft) => void>(() => {});
/** Открыть новую задачу из любого места. */
export const useComposer = () => useContext(Ctx);

export function ComposerProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<(Draft & { key: number }) | null>(null);
  const open = useCallback((d: Draft = {}) => setDraft({ ...d, key: Date.now() }), []);
  return (
    <Ctx.Provider value={open}>
      {children}
      <Modal open={!!draft} onClose={() => setDraft(null)} title="Новая задача" wide bare>{draft && <Form key={draft.key} draft={draft} close={() => setDraft(null)} />}</Modal>
    </Ctx.Provider>
  );
}

/** Кого предложить: руководитель, если он свободен, иначе первый свободный ИИ. */
export const suggest = (staff: Person[]) => staff.find((c) => c.lead && c.status === "idle") ?? staff.find((c) => c.kind === "ai" && c.status === "idle") ?? staff.find((c) => c.kind === "ai") ?? staff[0];

function Form({ draft, close }: { draft: Draft; close: () => void }) {
  const t = useT();
  const staff = useOverview().data?.staff ?? [];
  const [v, set] = useState({ title: draft.title ?? "", brief: draft.brief ?? "", staffId: draft.staffId ?? "", check: false, high: false, due: "", plan: [""] });
  const [file, setFile] = useState(draft.file ?? null), [contact, setContact] = useState(draft.contact ?? null);
  const who = staff.find((c) => c.id === v.staffId) ?? suggest(staff);
  const human = who?.kind === "human";
  const send = useAct(
    () => api.post<{ id: string; number: number }>("/tasks", { title: v.title, brief: v.brief, assigneeId: who!.id, reviewPlan: v.check && !human && !who!.lead, priority: v.high ? "high" : "normal", dueAt: v.due ? new Date(`${v.due}T18:00`).toISOString() : null, sourceId: file?.id ?? null, contactId: contact?.id ?? null, plan: human ? v.plan.map((s) => s.trim()).filter(Boolean) : [] }),
    () => close(),
  );
  return (
    <form className="overflow-hidden bg-paper" onSubmit={(e) => { e.preventDefault(); if (who && v.title.trim()) send.mutate(); }}>
      <div className="relative isolate flex h-[190px] items-end overflow-hidden border-b border-line px-6 pb-5">
        <AnimatePresence initial={false}>
          {who && !human && <motion.div key={who.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} className="absolute inset-y-0 right-0 -z-10 w-[62%] [mask-image:linear-gradient(90deg,transparent,#000_70%)] max-sm:opacity-40"><Still avatar={who.avatar} className="size-full object-[70%_32%]" /></motion.div>}
        </AnimatePresence>
        <div className="min-w-0"><p className="head text-[72px] !leading-[0.85]">{t("Новая задача")}</p><p className="mt-1 truncate text-ink-2">{who ? `${who.name}, ${t(who.title)}` : t("Выберите исполнителя")}</p></div>
        <IconButton label="Закрыть" onClick={close} className="!absolute right-2 top-2 !text-ink"><X size={22} /></IconButton>
      </div>
      <div className="space-y-5 p-6">
        <Field label="Что сделать">{(p) => <Textarea {...p} autoFocus required maxLength={200} rows={2} className="!min-h-[68px] !text-[17px]" placeholder={t("Например: письмо клиентам о новых ценах")} value={v.title} onChange={(e) => set({ ...v, title: e.target.value.replace(/\n/g, " ") })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />}</Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">{t("Исполнитель")}</legend>
          <div className="no-bar still -mx-6 flex gap-1.5 overflow-x-auto px-6 pb-1">
            {staff.map((p) => (
              <button key={p.id} type="button" aria-pressed={p.id === who?.id} onClick={() => set({ ...v, staffId: p.id })} className={clsx("flex w-[92px] shrink-0 flex-col items-center rounded-md border px-1.5 pb-2 pt-2.5 transition-colors", p.id === who?.id ? "border-ink" : "border-transparent hover:bg-ground-2/60")}>
                <Who p={p} size={48} />
                <span className="mt-1.5 max-w-full truncate text-sm font-semibold">{p.name}</span>
                <span className="flex max-w-full items-center gap-1 text-xs text-ink-3"><i className={clsx("size-1.5 shrink-0 rounded-full", DOT[p.status])} /><span className="truncate">{t(LIVE[p.status])}</span></span>
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Подробности" hint="Факты, ссылки, что учесть. ИИ открывает только те ссылки, которые дали вы">{(p) => <Textarea {...p} maxLength={6000} value={v.brief} onChange={(e) => set({ ...v, brief: e.target.value })} />}</Field>
        {human && (
          <div>
            <p className="mb-1.5 text-sm font-semibold">{t("Шаги")}</p>
            <div className="space-y-2">
              {v.plan.map((s, i) => <Input key={i} maxLength={60} aria-label={t("Шаг {n}", { n: i + 1 })} placeholder={t("Шаг {n}", { n: i + 1 })} value={s} onChange={(e) => set({ ...v, plan: v.plan.map((x, k) => (k === i ? e.target.value : x)) })} />)}
              {v.plan.length < 8 && <Button look="ghost" size="sm" onClick={() => set({ ...v, plan: [...v.plan, ""] })}><Plus size={17} />{t("Добавить шаг")}</Button>}
            </div>
          </div>
        )}
        {contact && <p className="flex items-center gap-3 rounded-md bg-ground py-1 pl-4 pr-1.5"><Contact size={19} className="shrink-0 text-ink-3" /><span className="min-w-0 flex-1 truncate font-semibold">{contact.name}</span><IconButton label="Убрать клиента" onClick={() => setContact(null)}><X size={18} /></IconButton></p>}
        {file && <p className="flex items-center gap-3 rounded-md bg-ground py-1 pl-4 pr-1.5"><FileText size={19} className="shrink-0 text-ink-3" /><span className="min-w-0 flex-1 truncate font-semibold">{file.title}</span><IconButton label="Убрать документ" onClick={() => setFile(null)}><X size={18} /></IconButton></p>}
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Срок">{(p) => <Input {...p} type="date" value={v.due} onChange={(e) => set({ ...v, due: e.target.value })} />}</Field>
          <div className="space-y-4 sm:pt-7">
            <Toggle checked={v.high} onChange={(high) => set({ ...v, high })} label="Срочно" />
            {!human && !who?.lead && <Toggle checked={v.check} onChange={(check) => set({ ...v, check })} label="Сначала показать план" hint="Работа начнётся после вашего одобрения" />}
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-6 py-4">
        <Button look="ghost" onClick={close}>{t("Отмена")}</Button>
        <Button type="submit" busy={send.isPending} disabled={!who || !v.title.trim()}>{t("Поручить")}<ArrowUp size={19} strokeWidth={2.6} /></Button>
      </div>
    </form>
  );
}
