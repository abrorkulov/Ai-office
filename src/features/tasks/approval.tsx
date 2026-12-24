"use client";

import Link from "next/link";
import clsx from "clsx";
import { useState } from "react";
import { api } from "@/shared/api";
import { CURRENCIES, DEAL_STAGES, isExternal, TOOLS, type ToolName } from "@/shared/catalog";
import { ago } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { X } from "lucide-react";
import { Who } from "@/ui/person";
import { Button, IconButton, Input, Select, Textarea } from "@/ui/kit";
import { useAct, useMe } from "../app/data";

export interface Ask { id: string; tool: string; input: Record<string, unknown>; summary: string; createdAt: string; staffId?: string; name?: string; color?: number | null; avatar?: string; taskId?: string | null; task?: string | null; number?: number | null }

const LABEL: Record<string, string> = {
  plan: "План", to: "Кому", subject: "Тема", body: "Текст", text: "Текст", note: "Заметка", notes: "Заметки", title: "Название", name: "Имя", company: "Компания", email: "Почта", phone: "Телефон",
  amount: "Сумма", currency: "Валюта", stage: "Этап", reason: "Почему", brief: "Подробности", assignee: "Кому поручить", url: "Адрес", every_minutes: "Проверять каждые, минут", priority: "Важность",
};
const ASK: Record<string, string> = { make_plan: "Проверьте план", draft_message: "Проверьте письмо", reply_client: "Ответить клиенту?", create_deal: "Создать сделку?", move_deal: "Перевести сделку?", save_contact: "Добавить клиента?", add_contact_note: "Дополнить карточку клиента?", create_task: "Поставить задачу?", delegate_task: "Поручить коллеге?", add_monitor: "Следить за сайтом?", add_task_note: "Написать в задачу?" };
const LONG = new Set(["body", "text", "note", "notes", "brief", "reason"]);
const OPTIONS: Record<string, Record<string, string>> = { stage: Object.fromEntries(Object.entries(DEAL_STAGES).map(([k, v]) => [k, typeof v === "string" ? v : (v as { label: string }).label])), currency: Object.fromEntries(CURRENCIES.map((c) => [c, c])), priority: { low: "Обычная", normal: "Средняя", high: "Высокая" } };

/**
 * Решение человека: что именно ИИ хочет сделать, целиком и с правкой на месте.
 * Поля, которых человек не увидит, прячем только если это внутренние номера записей.
 */
export function ApprovalPanel({ ask, onDone, onClose, bare }: { ask: Ask; onDone?: () => void; onClose?: () => void; /** Без рамки и портрета: внутри панели сотрудника. */ bare?: boolean }) {
  const t = useT();
  const { data: me } = useMe();
  const boss = me?.role !== "member";
  const [edit, setEdit] = useState<Record<string, unknown>>({});
  const [why, setWhy] = useState<string | null>(null);
  const decide = useAct((v: { approve: boolean; comment: string }) => api.post(`/approvals/${ask.id}`, { ...v, ...(v.approve && Object.keys(edit).length ? { input: edit } : {}) }), () => onDone?.());
  const tool = Object.hasOwn(TOOLS, ask.tool) ? TOOLS[ask.tool as ToolName].label : ask.tool;
  const fields = Object.keys(LABEL).filter((k) => k in ask.input);
  const val = (k: string) => (k in edit ? edit[k] : ask.input[k]);
  const letter = ask.tool === "draft_message" || ask.tool === "reply_client"; // письмо правят прямо на листе
  const put = (k: string, v: unknown) => setEdit({ ...edit, [k]: v });

  return (
    <article className={bare ? undefined : "bg-paper"}>
      <header className={clsx("flex items-center gap-4", bare ? "p-4 pb-0" : "p-5 pb-0 sm:px-7 sm:pt-7")}>
        {ask.avatar && !bare && <Who p={ask} size={56} />}
        <div className="min-w-0 flex-1">
          <p className={clsx("head", bare ? "text-[27px]" : "text-[clamp(32px,3.2vw,46px)]")}>{t(ASK[ask.tool] ?? tool)}</p>
          <p className="mt-1 truncate font-medium">{ask.name ? `${ask.name}, ${ago(ask.createdAt)}` : ago(ask.createdAt)}</p>
          {ask.task && ask.taskId && <Link href={`/app/tasks/${ask.taskId}`} className="block truncate text-sm font-medium underline underline-offset-2">{ask.task}</Link>}
        </div>
        {onClose && <IconButton label="Закрыть" onClick={onClose} className="self-start"><X size={21} /></IconButton>}
      </header>
      <div className={bare ? "space-y-3.5 p-4" : "space-y-5 p-5 sm:p-7"}>
        {letter && (
          <div className={clsx("sheet relative shadow-[0_18px_40px_-18px_rgb(0_0_0/.7)]", bare ? "p-4" : "p-6 sm:p-9")}>
            {fields.map((k) => {
              const own = "w-full min-w-0 bg-transparent placeholder:text-ink-3 focus:outline-none focus-visible:bg-black/5", v = String(val(k) ?? ""), p = { disabled: !boss, "aria-label": t(LABEL[k]), value: v, onChange: (e: { target: { value: string } }) => put(k, e.target.value) };
              return k === "to" ? <label key={k} className="mb-4 flex items-baseline gap-2 border-b border-line-2 pb-2"><span className="text-sm text-ink-2">{t(LABEL[k])}</span><input {...p} className={clsx(own, "font-semibold")} /></label>
                : k === "subject" ? <textarea key={k} {...p} rows={1} className={clsx(own, "head field-sizing-content mb-3 block resize-none", bare ? "text-[25px]" : "text-[clamp(28px,3vw,42px)]")} />
                  : <textarea key={k} {...p} rows={bare ? 5 : 7} className={clsx(own, "field-sizing-content block resize-none leading-relaxed", !bare && "text-[17px]")} />;
            })}
          </div>
        )}
        {!letter && fields.map((k) => {
          const v = val(k);
          if (Array.isArray(v)) return (
            <ol key={k}>
              {(v as string[]).map((s, i) => <li key={i} className="flex items-center gap-4 border-t border-line-2"><span className={clsx("sign tnum shrink-0 text-ink-3", bare ? "w-7 text-[34px]" : "w-12 text-[60px]")}>{i + 1}</span><input className={clsx("head w-full min-w-0 bg-transparent py-3 focus:outline-none focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-4", bare ? "text-[24px]" : "text-[36px]")} disabled={!boss} aria-label={t("Шаг {n}", { n: i + 1 })} maxLength={60} value={s} onChange={(e) => put(k, (v as string[]).map((x, m) => (m === i ? e.target.value : x)))} /></li>)}
            </ol>
          );
          return (
            <label key={k} className="block">
              <span className="mb-1 block text-sm font-semibold text-ink-2">{t(LABEL[k])}</span>
              {OPTIONS[k] ? <Select disabled={!boss} value={String(v)} onChange={(e) => put(k, e.target.value)}>{Object.entries(OPTIONS[k]).map(([id, l]) => <option key={id} value={id}>{t(l)}</option>)}</Select>
                : LONG.has(k) ? <Textarea disabled={!boss} rows={k === "body" || k === "text" ? 9 : 3} value={String(v ?? "")} onChange={(e) => put(k, e.target.value)} />
                  : <Input disabled={!boss} type={typeof ask.input[k] === "number" ? "number" : "text"} value={String(v ?? "")} onChange={(e) => put(k, typeof ask.input[k] === "number" ? Number(e.target.value) : e.target.value)} />}
            </label>
          );
        })}
        {!fields.length && <p>{ask.summary}</p>}
        {isExternal(ask.tool) && <p className="rounded-md bg-sun-soft px-3 py-2 text-sm font-medium text-sun">{t("Сообщение сразу уйдёт клиенту. Отменить отправку нельзя")}</p>}
        {!boss ? <p className="text-ink-2">{t("Решение принимает владелец или администратор")}</p> : why === null ? (
          <div className="flex gap-2">
            <Button look="go" size={bare ? "md" : "lg"} className="flex-1" busy={decide.isPending} onClick={() => decide.mutate({ approve: true, comment: "" })}>{t(Object.keys(edit).length ? "Одобрить с правкой" : "Одобрить")}</Button>
            <Button look="soft" size={bare ? "md" : "lg"} disabled={decide.isPending} onClick={() => setWhy("")}>{t("Отклонить")}</Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Textarea autoFocus rows={2} className="!min-h-0" maxLength={500} placeholder={t("Что не так? ИИ учтёт и продолжит")} value={why} onChange={(e) => setWhy(e.target.value)} />
            <div className="flex justify-end gap-2"><Button look="ghost" onClick={() => setWhy(null)}>{t("Назад")}</Button><Button look="stop" busy={decide.isPending} onClick={() => decide.mutate({ approve: false, comment: why.trim() })}>{t("Отклонить")}</Button></div>
          </div>
        )}
      </div>
    </article>
  );
}
