"use client";

import Link from "next/link";
import { EVENT } from "./events";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Copy, FileText, SendHorizontal } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { compact, day, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Who } from "@/ui/person";
import { Button, Confirm, IconButton, Loading, Panel, Ready, Textarea, Toggle } from "@/ui/kit";
import { Paper } from "@/ui/paper";
import { useAct, useMe, useTask, type TaskFull } from "../app/data";
import { TASK } from "../team/status";
import { ApprovalPanel } from "./approval";
import { useComposer } from "./composer";
import { PlanSteps } from "./plan";

export function TaskPage({ id }: { id: string }) {
  const q = useTask(id);
  return q.data ? <View task={q.data} /> : q.error ? <Ready q={q}>{() => null}</Ready> : <Loading rows={5} />;
}

type Act = { action: string; comment?: string; remember?: boolean };

function View({ task }: { task: TaskFull }) {
  const t = useT(), router = useRouter(), compose = useComposer();
  const human = task.kind === "human";
  const act = useAct((v: Act) => api.post(`/tasks/${task.id}/action`, { comment: "", remember: false, ...v }), () => {});
  const pending = task.approvals.filter((s) => s.status === "pending"), asked = pending.length > 0;
  const [note, setNote] = useState("");
  const running = task.status === "running", now = task.plan.find((s) => s.state === "now");
  const state = asked ? "Ждёт вашего решения" : task.trouble ? "Работа остановилась" : TASK[task.status];
  return (
    <div className="flex flex-col gap-10">
      <header>
        <button type="button" onClick={() => router.back()} className="-ml-2 inline-flex h-10 w-fit items-center gap-1.5 rounded-sm px-2 font-semibold text-ink-2 hover:text-ink"><ArrowLeft size={18} />{t("Назад")}</button>
        <h1 className={clsx("sign mt-4 max-w-[16em] [overflow-wrap:anywhere]", task.title.length > 48 ? "text-[clamp(44px,5vw,84px)]" : "text-[clamp(52px,7.6vw,132px)]")}>{task.title}</h1>
        <p className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 text-lg"><Link href={`/app/team/${task.staffId}`} className="flex items-center gap-3 font-semibold hover:underline"><Who p={{ ...task, name: task.staff }} size={48} />{task.staff}</Link><span className={asked ? "text-sun" : task.trouble ? "text-stop" : "text-ink-2"}>{t(state)}</span>{task.priority === "high" && <span className="text-sun">{t("Срочно")}</span>}</p>
      </header>

      <section aria-label={t("План")}>
        <PlanSteps task={task} />
        {human && running && now && (
          <div className="mt-7 flex max-w-3xl flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 basis-60"><span className="mb-1.5 block text-sm font-semibold">{t("Что сделано на этом шаге")}</span><Textarea className="!min-h-11" rows={1} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <Button busy={act.isPending} onClick={() => act.mutate({ action: "step", comment: note.trim() }, { onSuccess: () => setNote("") })}>{t("Шаг готов")}</Button>
          </div>
        )}
        {task.status === "todo" && !task.trouble && <Button size="lg" className="mt-6" busy={act.isPending} onClick={() => act.mutate({ action: "start" })}>{t("Начать")}</Button>}
      </section>

      <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_300px] [&>*]:min-w-0">
        <div className="space-y-4">
          {task.trouble && (
            <section className="rounded-lg bg-stop-soft p-5">
              <h2 className="text-[27px]">{t("Работа остановилась")}</h2><p className="mt-1">{t(task.trouble)}</p>
              {task.status === "todo" && !human && <Button className="mt-4" busy={act.isPending} onClick={() => act.mutate({ action: "start" })}>{t("Запустить снова")}</Button>}
            </section>
          )}
          <AnimatePresence initial={false}>
            {pending.map((s) => <motion.div key={s.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 80 }}><ApprovalPanel ask={{ ...s, avatar: task.avatar, color: task.color }} /></motion.div>)}
          </AnimatePresence>
          {task.status === "review" && <Review task={task} act={act} />}

          {task.files.map((f) => <Result key={f.id} file={f} accepted={task.status === "done"} onUse={() => compose({ file: { id: f.id, title: f.title } })} />)}
          {task.result && <Panel title={task.files.length ? "Комментарий исполнителя" : "Результат"}><Paper text={task.result} /></Panel>}
          <Talk task={task} />
        </div>

        <aside className="space-y-8 [&>section]:bg-transparent [&_section>*]:!px-0">
          <Panel title="О задаче">
            <dl className="space-y-2.5">
              {([["Поставил", task.createdBy], ["Когда", when(task.createdAt)], ["Срок", task.dueAt ? day(task.dueAt) : ""], ["Принята", task.completedAt ? when(task.completedAt) : ""]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-ink-3">{t(k)}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
            </dl>
            {task.brief && <p className="mt-4 whitespace-pre-wrap border-t border-line pt-4 [overflow-wrap:anywhere]">{task.brief}</p>}
            {task.client && <p className="mt-4 border-t border-line pt-4"><span className="block text-sm text-ink-3">{t("Клиент")}</span><Link href={`/app/clients?id=${task.client.id}`} className="font-semibold underline underline-offset-3">{task.client.company || task.client.name}</Link></p>}
            {task.parent && <p className="mt-4 border-t border-line pt-4"><span className="block text-sm text-ink-3">{t("Часть задачи")}</span><Link href={`/app/tasks/${task.parent.id}`} className="font-semibold underline underline-offset-3">{task.parent.title}</Link></p>}
            {task.from && <p className="mt-4 border-t border-line pt-4"><span className="block text-sm text-ink-3">{t("На основе документа")}</span><Link href={`/app/docs?doc=${task.from.id}`} className="font-semibold underline underline-offset-3">{task.from.title}</Link></p>}
            <div className="mt-4 flex flex-wrap gap-2 empty:hidden">
              {task.status === "done" && <Button look="soft" size="sm" busy={act.isPending} onClick={() => act.mutate({ action: "reopen" })}>{t("Открыть снова")}</Button>}
              {["todo", "running", "review"].includes(task.status) && <Confirm title="Отменить задачу?" text="Работа остановится, незаконченное не сохранится." action="Отменить задачу" onYes={() => act.mutateAsync({ action: "cancel" }).catch(() => {})}>{(open) => <Button look="soft" size="sm" className="!text-stop" onClick={open}>{t("Отменить задачу")}</Button>}</Confirm>}
            </div>
          </Panel>
          {task.history.length > 0 && (
            <Panel title="История">
              <ul className="space-y-3">{task.history.slice(0, 12).map((h) => <li key={h.id} className="text-sm leading-snug"><span><b>{h.actorName}</b> {t(EVENT[h.type] ?? h.subject)}</span><span className="tnum block text-ink-3">{when(h.at)}</span></li>)}</ul>
              {task.work.some((w) => w.tokensOut > 0) && <p className="mt-4 border-t border-line pt-3 text-sm text-ink-3">{t("Израсходовано токенов: {n}", { n: compact(task.work.reduce((s, w) => s + w.tokensIn + w.tokensOut, 0)) })}</p>}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}

function Review({ task, act }: { task: TaskFull; act: ReturnType<typeof useAct<Act>> }) {
  const t = useT(), boss = useMe().data?.role !== "member", human = task.kind === "human";
  const [back, setBack] = useState<{ comment: string; remember: boolean } | null>(null);
  return (
    <section className="bg-go-soft p-6 sm:p-8">
      <h2 className="text-[clamp(36px,4vw,60px)]">{t("Работа готова. Принимаете?")}</h2>
      {back === null ? (
        <>
          <p className="mt-1 text-ink-2">{t(task.files.length ? "Проверьте документ ниже. Если всё так, он станет частью базы знаний" : "Проверьте результат ниже")}</p>
          <div className="mt-5 flex flex-wrap gap-2"><Button look="ink" size="lg" busy={act.isPending} onClick={() => act.mutate({ action: "accept" })}>{t("Принять")}</Button><Button look="ghost" size="lg" onClick={() => setBack({ comment: "", remember: false })}>{t("Вернуть")}</Button></div>
        </>
      ) : (
        <div className="mt-4 space-y-4">
          <Textarea autoFocus maxLength={2000} aria-label={t("Что переделать")} placeholder={t("Что переделать?")} value={back.comment} onChange={(e) => setBack({ ...back, comment: e.target.value })} />
          {!human && boss && <Toggle checked={back.remember} onChange={(remember) => setBack({ ...back, remember })} label="Запомнить как правило для этого сотрудника" />}
          <div className="flex gap-2"><Button look="ink" busy={act.isPending} disabled={!back.comment.trim()} onClick={() => act.mutate({ action: "return", comment: back.comment.trim(), remember: back.remember }, { onSuccess: () => setBack(null) })}>{t("Вернуть на доработку")}</Button><Button look="ghost" onClick={() => setBack(null)}>{t("Отмена")}</Button></div>
        </div>
      )}
    </section>
  );
}

/** Готовый документ на листе. После приёмки на нём появляется печать. */
function Result({ file, accepted, onUse }: { file: TaskFull["files"][number]; accepted: boolean; onUse: () => void }) {
  const t = useT();
  const copy = () => navigator.clipboard.writeText(file.body).then(() => toast.success(t("Скопировано")), () => toast.error(t("Не удалось скопировать")));
  return (
    <article className="sheet relative shadow-[0_18px_40px_-18px_rgb(0_0_0/.7)]">
      {accepted && <span className="pointer-events-none absolute right-5 top-4 rotate-[-8deg] rounded-sm border-[3px] border-[#98301a] px-3 py-1 text-[26px] head text-[#98301a] motion-safe:animate-[stamp_.5s_var(--ease-out-soft)_both]">{t("Принято")}</span>}
      <h2 className="px-6 pr-32 pt-6 text-[34px] [overflow-wrap:anywhere] sm:px-9 sm:pt-8">{file.title}</h2>
      <Paper text={file.body} className="px-6 py-5 text-[16.5px] leading-[1.65] sm:px-9" />
      <div className="flex flex-wrap gap-1.5 border-t border-line p-3 sm:px-7">
        <Button look="soft" size="sm" onClick={onUse}>{t("Поручить на его основе")}<ArrowRight size={16} /></Button>
        <Button look="ghost" size="sm" onClick={copy}><Copy size={16} />{t("Скопировать")}</Button>
        <Link href={`/app/docs?doc=${file.id}`} className="inline-flex h-9 items-center gap-2 rounded-sm px-3.5 text-sm font-semibold hover:bg-ground-2"><FileText size={16} />{t("Открыть в документах")}</Link>
      </div>
    </article>
  );
}

function Talk({ task }: { task: TaskFull }) {
  const t = useT();
  const [text, set] = useState("");
  const add = useAct(() => api.post(`/tasks/${task.id}/notes`, { text: text.trim() }), () => set(""));
  return (
    <Panel title="Обсуждение" count={task.talk.length}>
      <ul className="space-y-4">{task.talk.map((n) => <li key={n.id}><p><b>{n.authorName}</b> <span className="ml-1 text-sm text-ink-3">{when(n.at)}</span></p><p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{n.text}</p></li>)}</ul>
      <form className={clsx("flex items-end gap-2", task.talk.length > 0 && "mt-4")} onSubmit={(e) => { e.preventDefault(); if (text.trim()) add.mutate(); }}>
        <Textarea aria-label={t("Комментарий")} placeholder={t("Написать комментарий")} className="!min-h-11" rows={1} maxLength={4000} value={text} onChange={(e) => set(e.target.value)} />
        <IconButton label="Отправить" type="submit" disabled={!text.trim() || add.isPending} className="!size-11 !bg-ink !text-ground"><SendHorizontal size={18} /></IconButton>
      </form>
    </Panel>
  );
}
