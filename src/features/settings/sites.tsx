"use client";

import { useState } from "react";
import { Activity, Plus, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { ago, clock, minutes } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Button, Confirm, Empty, Field, IconButton, Input, Modal, Ready, Select } from "@/ui/kit";
import { useAct, useMe, useMonitors, useOverview } from "../app/data";

export function Sites() {
  const t = useT(), q = useMonitors(), boss = useMe().data?.role !== "member";
  const staff = (useOverview().data?.staff ?? []).filter((c) => c.kind === "ai");
  const [add, setAdd] = useState(false), [v, set] = useState({ name: "", url: "https://", everyMin: 5, staffId: "" });
  const watcher = staff.find((c) => c.avatar === "monitor") ?? staff[0];
  const save = useAct(() => api.post("/monitors", { ...v, staffId: v.staffId || watcher?.id }), () => { setAdd(false); set({ name: "", url: "https://", everyMin: 5, staffId: "" }); });
  const del = useAct((id: string) => api.del(`/monitors/${id}`));
  return (
    <>
      <p className="max-w-2xl text-ink-2">{t("Сервер сам открывает ваши сайты по расписанию. ИИ видит результаты и может разобраться, что случилось.")}</p>
      <Ready q={q}>
        {(list) => list.length ? (
          <ul className="grid gap-4">
            {list.map((m) => {
              const good = m.state === "up", bad = m.state === "down", peak = Math.max(1, ...m.hours.map((h) => h.ms ?? 0));
              return (
                <li key={m.id} className="overflow-hidden rounded-lg bg-paper">
                  <div className="flex items-start gap-4 p-5 sm:px-6">
                    <span aria-hidden className="relative mt-1.5 grid size-4 shrink-0 place-items-center">{good && <i className="absolute inset-0 rounded-full bg-go/50 motion-safe:animate-ping" />}<i className={clsx("relative size-3 rounded-full", good ? "bg-go" : bad ? "bg-stop" : "bg-line-2")} /></span>
                    <div className="min-w-0 flex-1"><h2 className="text-[27px]">{m.name}</h2><a href={m.url} target="_blank" rel="noreferrer" className="block truncate text-ink-2 hover:underline">{m.url}</a><p className={clsx("mt-0.5 text-sm", bad ? "font-semibold text-stop" : "text-ink-3")}>{bad ? t("Не открывается") : m.lastAt ? t("Проверен {when}", { when: ago(m.lastAt) }) : t("Ещё не проверялся")}, {t("каждые {n}", { n: minutes(m.everyMin) })}</p></div>
                    {m.total > 0 && <dl className="flex gap-7 text-right max-sm:hidden"><div><dd className="head tnum text-[34px]">{Math.floor((m.ok / m.total) * 1000) / 10} %</dd><dt className="text-sm text-ink-3">{t("{ok} из {all} за сутки", { ok: m.ok, all: m.total })}</dt></div>{m.avgMs !== null && <div><dd className="head tnum text-[34px]">{m.avgMs} {t("мс")}</dd><dt className="text-sm text-ink-3">{t("средний ответ")}</dt></div>}</dl>}
                    {boss && <Confirm title="Больше не проверять?" text="История проверок этого сайта удалится." action="Не проверять" onYes={() => del.mutateAsync(m.id).catch(() => {})}>{(ask) => <IconButton label="Удалить" onClick={ask}><Trash2 size={18} /></IconButton>}</Confirm>}
                  </div>
                  {m.hours.length > 1 && <div role="img" aria-label={t("Время ответа по часам")} className="flex h-20 items-end gap-[3px] border-t border-line bg-ground/50 px-5 pt-3 sm:px-6">{m.hours.map((h, i) => <span key={h.hour} title={`${clock(h.hour)}: ${h.bad ? t("Не открывается") : `${h.ms ?? 0} ${t("мс")}`}`} className="flex h-full flex-1 items-end"><i className="block w-full origin-bottom  motion-safe:animate-[rise_.6s_var(--ease-out-soft)_both]" style={{ height: h.bad ? "100%" : `${Math.max(8, ((h.ms ?? 0) / peak) * 88)}%`, background: h.bad ? "var(--color-stop)" : "var(--color-go)", opacity: h.bad ? 1 : 0.35 + (0.65 * (i + 1)) / m.hours.length, animationDelay: `${i * 20}ms` }} /></span>)}</div>}
                </li>
              );
            })}
          </ul>
        ) : <Empty icon={Activity} title="Сайтов под присмотром нет" text="Добавьте адрес, и сервер начнёт его проверять" />}
      </Ready>
      {boss && <Button disabled={!staff.length} onClick={() => setAdd(true)}><Plus size={20} />{t("Добавить сайт")}</Button>}
      <Modal open={add} onClose={() => setAdd(false)} title="Добавить сайт">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Название">{(p) => <Input {...p} required autoFocus maxLength={80} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field>
          <Field label="Адрес">{(p) => <Input {...p} type="url" required maxLength={500} value={v.url} onChange={(e) => set({ ...v, url: e.target.value })} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Проверять каждые">{(p) => <Select {...p} value={v.everyMin} onChange={(e) => set({ ...v, everyMin: Number(e.target.value) })}>{[1, 5, 15, 60, 1440].map((n) => <option key={n} value={n}>{minutes(n)}</option>)}</Select>}</Field><Field label="Кто следит">{(p) => <Select {...p} value={v.staffId || watcher?.id} onChange={(e) => set({ ...v, staffId: e.target.value })}>{staff.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field></div>
          <div className="flex justify-end"><Button look="go" type="submit" busy={save.isPending}>{t("Добавить")}</Button></div>
        </form>
      </Modal>
    </>
  );
}
