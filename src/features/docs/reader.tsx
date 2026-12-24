"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight, Copy, Download, FileX, Pencil, Printer, RotateCcw, Trash2 } from "lucide-react";
import clsx from "clsx";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { diffLines } from "@/shared/diff";
import { when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Button, Confirm, Empty, Field, IconButton, Input, Loading, Textarea, Toggle } from "@/ui/kit";
import { Paper } from "@/ui/paper";
import { useAct, useDoc, useMe, useVersions, type Doc } from "../app/data";
import { useComposer } from "../tasks/composer";

/** Открытый лист. Справа лента версий: любую можно прочитать, сравнить и вернуть. */
export function Reader({ id, close }: { id: string; close: () => void }) {
  const t = useT(), q = useDoc(id), old = useVersions(id).data ?? [], compose = useComposer(), me = useMe().data;
  const [edit, setEdit] = useState(false), [ver, setVer] = useState<string | null>(null), [diff, setDiff] = useState(true);
  const del = useAct(() => api.del(`/docs/${id}`), () => close());
  const back = useAct((versionId: string) => api.post(`/docs/${id}/versions`, { versionId }), () => { setVer(null); toast.success(t("Версия возвращена")); });
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !edit && !document.querySelector("[role=dialog]")) close(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [close, edit]);
  const d = q.data;
  if (!d) return q.error ? <Empty icon={FileX} title="Документ не открылся" text={q.error.message} action={<Button onClick={close}>{t("К документам")}</Button>} /> : <Loading rows={6} />;
  const can = me?.role !== "member" || d.mine;
  // по порядку от первой к текущей; каждая сравнивается с той, что была до неё
  const all = [...old.map((v) => ({ id: v.id, title: v.title, body: v.body, who: v.authorName, at: v.at })), { id: "now", title: d.title, body: d.body, who: d.editedBy || d.authorName, at: d.updatedAt }];
  const at = Math.max(0, all.findIndex((v) => v.id === (ver ?? "now"))), cur = all[at], prev = all[at - 1];
  const change = (i: number) => { if (!i) return null; const l = diffLines(all[i - 1].body, all[i].body); return { add: l.filter((x) => x.kind === "add" && x.text.trim()).length, del: l.filter((x) => x.kind === "del" && x.text.trim()).length }; };
  const save = () => { const url = URL.createObjectURL(new Blob([`# ${cur.title}\n\n${cur.body}\n`], { type: "text/markdown" })), a = document.createElement("a"); a.href = url; a.download = `${cur.title.replace(/[\\/:*?"<>|]/g, " ").trim() || "document"}.md`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button look="ghost" className="-ml-3" onClick={close}><ArrowLeft size={19} />{t("Все документы")}</Button>
        <span className="ml-auto flex items-center gap-1">
          <IconButton label="Скопировать текст" onClick={() => navigator.clipboard.writeText(cur.body).then(() => toast.success(t("Текст скопирован")), () => toast.error(t("Не удалось скопировать")))}><Copy size={18} /></IconButton>
          <IconButton label="Скачать файлом" onClick={save}><Download size={18} /></IconButton>
          <IconButton label="Напечатать" onClick={() => print()}><Printer size={18} /></IconButton>
          {can && !edit && <Button look="paper" onClick={() => { setVer(null); setEdit(true); }}><Pencil size={17} />{t("Править")}</Button>}
          <Button onClick={() => compose({ file: { id: d.id, title: d.title } })}>{t("Поручить на его основе")}<ArrowRight size={18} /></Button>
        </span>
      </div>
      <div className="grid flex-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <section className="py-2 sm:px-8 sm:py-4">
          <motion.article key={edit ? "edit" : cur.id} initial={{ opacity: 0, y: 34, rotate: -1.4 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 190, damping: 24 }} className="sheet print mx-auto min-h-[70vh] max-w-[780px] rounded-[3px] px-6 py-9 shadow-[0_2px_2px_#2c080255,0_40px_60px_-20px_#2c0802cc] sm:px-14 sm:py-14">
            {edit ? <Editor doc={d} boss={me?.role !== "member"} close={() => setEdit(false)} saved={() => setEdit(false)} /> : (
              <>
                {d.task && !d.task.accepted && <p className="mb-6 rounded-[1px] bg-[#ffe2b3] px-4 py-2.5 text-sm font-medium">{t("Работа ещё не принята: ИИ не будет ссылаться на этот документ")}</p>}
                <h1 className="mb-6 text-[64px] !leading-[0.92] [overflow-wrap:anywhere]">{cur.title}</h1>
                {prev && diff && ver ? <Diff before={prev.body} after={cur.body} /> : <Paper text={cur.body || t("Документ пустой")} className="text-[16.5px] leading-[1.65]" />}
              </>
            )}
          </motion.article>
        </section>
        <aside className="space-y-4 xl:sticky xl:top-6">
          <section className="rounded-lg bg-paper p-5">
            <div className="flex items-center justify-between gap-3"><h2 className="text-[26px]">{t("История")}</h2>{ver && all.length > 1 && <button type="button" aria-pressed={diff} onClick={() => setDiff(!diff)} className="rounded-sm px-2 py-1 text-sm font-semibold text-ink-2 hover:text-ink">{t(diff ? "Без пометок" : "Показать правки")}</button>}</div>
            <ol className="relative mt-4 before:absolute before:bottom-4 before:left-[7px] before:top-4 before:w-0.5 before:bg-line-2">
              {all.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => { const c = change(i), on = i === at; return (
                <li key={v.id}><button type="button" aria-pressed={on} onClick={() => { setEdit(false); setVer(ver === v.id ? null : v.id); }} className="group relative flex w-full gap-4 py-2 text-left">
                  <i className={clsx("relative z-10 mt-1.5 size-4 shrink-0 rounded-full border-[3px] border-paper transition-transform", on ? "scale-125 bg-ink" : "bg-ink-3 group-hover:bg-ink-2")} />
                  <span className="min-w-0"><b className={clsx("block truncate", !on && "font-medium text-ink-2")}>{v.id === "now" ? t("Сейчас") : when(v.at)}</b><span className="block truncate text-sm text-ink-3">{v.who}{v.id === "now" && `, ${when(v.at)}`}</span>{c && (c.add > 0 || c.del > 0) ? <span className="tnum mt-0.5 flex gap-2 text-xs font-semibold">{c.add > 0 && <span className="text-go">+{c.add}</span>}{c.del > 0 && <span className="text-stop">−{c.del}</span>}<span className="font-normal text-ink-3">{t("строк")}</span></span> : !i && all.length > 1 && <span className="text-xs text-ink-3">{t("Первый текст")}</span>}</span>
                </button></li>
              ); })}
            </ol>
            {all.length === 1 && <p className="mt-1 text-sm text-ink-3">{t("После первой правки здесь появится прежний текст, и к нему можно будет вернуться.")}</p>}
            {ver && ver !== "now" && can && <Button className="mt-3 w-full" busy={back.isPending} onClick={() => back.mutate(ver)}><RotateCcw size={17} />{t("Вернуть эту версию")}</Button>}
          </section>
          <section className="rounded-lg bg-paper p-5 text-sm">
            <dl className="space-y-2.5">
              {([["Автор", d.authorName], ["Папка", d.folder || t("Без папки")], ["Знаков", String(d.body.length)], ["Создан", when(d.createdAt)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-ink-3">{t(k)}</dt><dd className="truncate font-semibold">{v}</dd></div>)}
              {d.task && <div className="flex justify-between gap-4"><dt className="shrink-0 text-ink-3">{t("Из задачи")}</dt><dd className="min-w-0 truncate"><Link href={`/app/tasks/${d.task.id}`} className="font-semibold underline underline-offset-2">{d.task.title}</Link></dd></div>}
            </dl>
            <Button look="soft" size="sm" className="mt-4 w-full" onClick={() => compose({ title: t("Доработать «{name}»", { name: d.title }), file: { id: d.id, title: d.title } })}>{t("Попросить ИИ доработать")}</Button>
            {can && <Confirm title="Удалить документ?" text="Восстановить его не получится. Вместе с ним удалится история." action="Удалить" onYes={() => del.mutateAsync().catch(() => {})}>{(ask) => <Button look="ghost" size="sm" className="mt-1 w-full !text-stop" onClick={ask}><Trash2 size={16} />{t("Удалить")}</Button>}</Confirm>}
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Правки прямо на листе: добавленное подчёркнуто зелёным, убранное зачёркнуто. */
function Diff({ before, after }: { before: string; after: string }) {
  return <div className="text-[16.5px] leading-[1.65]">{diffLines(before, after).map((l, i) => <p key={i} className={clsx("min-h-[1em] whitespace-pre-wrap [overflow-wrap:anywhere]", l.kind !== "same" && "-mx-3 rounded-[3px] px-3", l.kind === "add" && "bg-[#cfe9d6] motion-safe:animate-[arrive_.4s_var(--ease-out-soft)_both]", l.kind === "del" && "bg-[#f3d3cb] text-[#7d3323] line-through decoration-1")}>{l.text}</p>)}</div>;
}

export function Editor({ doc, boss, close, saved }: { doc?: Doc; boss?: boolean; close: () => void; saved: (id: string) => void }) {
  const t = useT();
  const [v, set] = useState({ title: doc?.title ?? "", folder: doc?.folder ?? "", body: doc?.body ?? "", pinned: doc?.pinned ?? false });
  const save = useAct(async () => {
    if (!doc) return (await api.post<{ id: string }>("/docs", { title: v.title, folder: v.folder, body: v.body })).id;
    await api.patch(`/docs/${doc.id}`, { title: v.title, folder: v.folder, body: v.body, ...(boss && v.pinned !== doc.pinned ? { pinned: v.pinned } : {}) });
    return doc.id;
  }, (id) => saved(id));
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
        <Field label="Название">{(p) => <Input {...p} required autoFocus={!doc} maxLength={160} value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} />}</Field>
        <Field label="Папка">{(p) => <Input {...p} maxLength={60} placeholder={t("Продажи")} value={v.folder} onChange={(e) => set({ ...v, folder: e.target.value })} />}</Field>
      </div>
      <Field label="Текст" hint={doc ? "Прежний текст останется в истории" : undefined}>{(p) => <Textarea {...p} rows={doc ? 20 : 14} maxLength={60000} value={v.body} onChange={(e) => set({ ...v, body: e.target.value })} />}</Field>
      {doc && boss && <Toggle checked={v.pinned} onChange={(pinned) => set({ ...v, pinned })} label="Держать на виду" />}
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={close}>{t("Отмена")}</Button><Button type="submit" busy={save.isPending} disabled={!v.title.trim()}>{t("Сохранить")}</Button></div>
    </form>
  );
}
