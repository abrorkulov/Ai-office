"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, FileText, Mail, Table2 } from "lucide-react";
import clsx from "clsx";
import { ago, usd, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Loading, Modal, PageHead, Panel, Ready } from "@/ui/kit";
import { Who } from "@/ui/person";
import { useApprovals, useBudget, useDocs, useMe, useOverview, useTasks, type Overview } from "../app/data";
import { CompanyDay } from "./day";
import { ApprovalPanel, type Ask } from "../tasks/approval";
import { progress } from "../team/status";

/** Сводка: всё, что офис показывает светом, здесь цифрами и списками. */
export function SummaryPage() {
  const q = useOverview(), boss = useMe().data?.role !== "member";
  return (
    <>
      <PageHead title="Сводка" />
      <Ready q={q} rows={5}>
        {(d) => (
          <div className="space-y-4">
            <CompanyDay o={d} />
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-4"><Decisions d={d} />{boss && <Spent />}</div>
              <div className="grid min-w-0 gap-4 max-xl:md:grid-cols-2 [&>*]:min-w-0"><Working d={d} /><Fresh /></div>
            </div>
          </div>
        )}
      </Ready>
    </>
  );
}

export function Decisions({ d }: { d: Overview }) {
  const t = useT(), q = useApprovals();
  const [open, setOpen] = useState<Ask | null>(null);
  const asks = (q.data ?? []).filter((a) => a.status === "pending");
  const done = d.tasks.filter((x) => x.status === "review" && !x.parentId);
  const who = (id: string | null) => d.staff.find((s) => s.id === id);
  const row = "flex w-full items-center gap-3.5 rounded-md px-3 py-3 text-left transition-colors hover:bg-ground-2/60";
  return (
    <Panel title="Ждут вас" count={asks.length + done.length} flush>
      {!q.data ? <Loading rows={3} className="px-3" /> : !asks.length && !done.length ? <Quiet text="Сейчас решать нечего" /> : (
        <ul className="max-h-[430px] overflow-y-auto">
          <AnimatePresence initial={false}>
            {asks.map((a) => (
              <motion.li key={a.id} layout exit={{ opacity: 0, x: 60 }}>
                <button type="button" className={row} onClick={() => setOpen(a)}>
                  <Who p={a} size={42} />
                  <span className="min-w-0 flex-1"><b className="block truncate">{a.summary}</b><span className="block truncate text-sm text-ink-3">{a.name}{a.task && `, ${a.task}`}</span></span>
                  <span className={BTN_STOP}>{t("Решить")}</span>
                </button>
              </motion.li>
            ))}
            {done.map((x) => { const p = who(x.staffId); return (
              <motion.li key={x.id} layout exit={{ opacity: 0, x: 60 }}>
                <Link href={`/app/tasks/${x.id}`} className={row}>
                  {p && <Who p={p} size={42} />}
                  <span className="min-w-0 flex-1"><b className="block truncate">{x.title}</b><span className="block truncate text-sm text-ink-3">{p?.name}, {ago(x.updatedAt)}</span></span>
                  <span className={BTN_PLAIN}>{t("Проверить")}</span>
                </Link>
              </motion.li>
            ); })}
          </AnimatePresence>
        </ul>
      )}
      <Modal open={!!open} onClose={() => setOpen(null)} title="Решение" bare>{open && <ApprovalPanel ask={open} onDone={() => setOpen(null)} onClose={() => setOpen(null)} />}</Modal>
    </Panel>
  );
}
const BTN = "inline-flex h-9 shrink-0 items-center rounded-sm px-3.5 text-sm font-semibold";
const BTN_STOP = `${BTN} bg-sun text-ground`, BTN_PLAIN = `${BTN} bg-ground-2`;

function Working({ d }: { d: Overview }) {
  const t = useT();
  const asked = new Set(d.approvals.map((a) => a.taskId));
  const list = d.tasks.filter((x) => x.status === "running" && !x.parentId && !asked.has(x.id));
  return (
    <Panel title="В работе" count={list.length} more={{ href: "/app/tasks" }} flush>
      {!list.length ? <Quiet text="Никто не занят. Дайте задачу" /> : (
        <ul className="max-h-[430px] overflow-y-auto">
          {list.map((x) => {
            const p = d.staff.find((s) => s.id === x.staffId), step = x.plan.find((s) => s.state === "now"), n = x.plan.length, ready = x.plan.filter((s) => s.state === "done").length;
            return (
              <li key={x.id}>
                <Link href={`/app/tasks/${x.id}`} className="flex items-center gap-3.5 rounded-md px-3 py-3 transition-colors hover:bg-ground-2/60">
                  {p && <Who p={p} size={42} />}
                  <span className="min-w-0 flex-1">
                    <b className="block truncate">{x.title}</b>
                    <span className="flex items-baseline justify-between gap-3 text-sm text-ink-3"><span className="truncate">{step?.title ?? t("Составляет план")}</span>{n > 0 && <span className="tnum shrink-0">{t("{a} из {b}", { a: ready, b: n })}</span>}</span>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-ground-2"><span className="block h-full rounded-full bg-ink transition-[width] duration-700 ease-out-soft" style={{ width: `${Math.max(4, progress(x.plan, x.status) * 100)}%` }} /></span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const ICON = { letter: Mail, table: Table2, doc: FileText } as Record<string, typeof Mail>;
function Fresh() {
  const q = useDocs("");
  const list = (q.data ?? []).filter((x) => x.ai).slice(0, 5);
  return (
    <Panel title="Готовые документы" more={{ href: "/app/docs" }} flush>
      {!q.data ? <Loading rows={3} className="px-3" /> : !list.length ? <Quiet text="Здесь появятся результаты" /> : <ul>{list.map((x) => { const I = ICON[x.kind] ?? FileText; return <li key={x.id}><Link href={`/app/docs?doc=${x.id}`} className="flex items-center gap-3 rounded-sm px-3 py-2 hover:bg-ground-2/60"><I size={20} className="shrink-0 text-ink-3" /><span className="min-w-0"><span className="block truncate font-semibold">{x.title}</span><span className="block truncate text-sm text-ink-3">{x.authorName}, {when(x.updatedAt)}</span></span></Link></li>; })}</ul>}
    </Panel>
  );
}

function Spent() {
  const t = useT(), q = useBudget(), tasks = useTasks().data;
  const done = tasks?.filter((x) => x.status === "done" || x.status === "review").length ?? 0;
  return (
    <Panel title="Расходы на ИИ" more={{ href: "/app/settings?s=money", label: "Подробнее" }}>
      <Ready q={q} rows={2}>{(b) => {
        const part = b.capMicros ? b.spentMicros / b.capMicros : 0;
        return (
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
            <div><p className="head text-[43px]">{usd(b.spentMicros)}</p><p className="text-sm text-ink-3">{b.capMicros ? t("из {sum} на этот месяц", { sum: usd(b.capMicros) }) : t("за этот месяц, лимит не задан")}</p></div>
            <Link href="/app/tasks?view=done" className="inline-flex items-center gap-1.5 font-semibold hover:underline">{t("Сделано задач за две недели: {n}", { n: done })}<ArrowRight size={16} /></Link>
            {b.capMicros !== null && <div className="h-2.5 basis-full overflow-hidden rounded-full bg-ground-2"><div className={clsx("h-full rounded-full motion-safe:origin-left motion-safe:animate-[grow_.8s_var(--ease-out-soft)_both]", part >= 0.9 ? "bg-stop" : "bg-go")} style={{ width: `${Math.min(100, part * 100)}%` }} /></div>}
          </div>
        );
      }}</Ready>
    </Panel>
  );
}

const Quiet = ({ text }: { text: string }) => { const t = useT(); return <p className="px-3 py-6 text-center text-ink-3">{t(text)}</p>; };
