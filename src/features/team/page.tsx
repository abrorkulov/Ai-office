"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { motion } from "motion/react";
import { Plus, UserPlus } from "lucide-react";
import clsx from "clsx";
import { useT } from "@/shared/i18n";
import { Still, Who } from "@/ui/person";
import { Button, Empty, PageHead, Panel, Ready, Seg } from "@/ui/kit";
import { useLoad, useMe, useOverview, type Overview, type Person } from "../app/data";
import { HireDialog } from "./hire";
import { Heat, TeamMap } from "./map";
import { DOT, LIVE, jobOf } from "./status";

export function TeamPage() {
  const t = useT(), q = useOverview();
  const boss = useMe().data?.role !== "member";
  const [view, setView] = useState<"map" | "cards">("map"), load = useLoad().data;
  const [hire, setHire] = useState(useSearchParams().has("new"));
  return (
    <>
      <PageHead title="Команда"><Seg label="Вид" value={view} onChange={setView} items={[{ id: "map", label: "Схема" }, { id: "cards", label: "Карточки" }]} />{boss && <Button onClick={() => setHire(true)}><Plus size={19} />{t("Нанять ИИ")}</Button>}</PageHead>
      <Ready q={q}>
        {(d) => {
          const ai = d.staff.filter((p) => p.kind === "ai"), people = d.staff.filter((p) => p.kind === "human");
          if (view === "map" && ai.length) return <div className="space-y-4"><TeamMap d={d} load={load} />{load && <Heat d={d} load={load} />}</div>;
          return (
            <div className="space-y-4">
              {ai.length ? (
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {ai.map((p, i) => <Card key={p.id} p={p} d={d} i={i} />)}
                  {boss && <li><button type="button" onClick={() => setHire(true)} className="flex h-full min-h-[236px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-line-2 px-6 text-center transition-colors hover:border-ink-3 hover:bg-paper"><UserPlus size={26} strokeWidth={1.6} className="text-ink-2" /><span className="head mt-3 text-[26px]">{t("Свободное место")}</span><span className="mt-0.5 text-sm text-ink-3">{t("Нанять ИИ-сотрудника")}</span></button></li>}
                </ul>
              ) : <Empty icon={UserPlus} title="В офисе пока никого" text={boss ? "Выберите роль, дайте имя, и ИИ-сотрудник сядет за стол" : "ИИ-сотрудников нанимают владелец и администраторы"} action={boss && <Button onClick={() => setHire(true)}>{t("Выбрать роль")}</Button>} />}
              {people.length > 0 && (
                <Panel title="Люди" count={people.length} more={{ href: "/app/settings?s=people", label: "Доступ" }} flush>
                  <ul className="grid sm:grid-cols-2 xl:grid-cols-3">
                    {people.map((p) => { const { task } = jobOf(p, d.tasks); return <li key={p.id}><Link href={`/app/team/${p.id}`} className="flex items-center gap-3.5 rounded-md px-3 py-3 hover:bg-ground-2/60"><Who p={p} size={46} /><span className="min-w-0 flex-1"><b className="block truncate">{p.name}{p.me && <span className="font-medium text-ink-3"> · {t("это вы")}</span>}</b><span className="block truncate text-sm text-ink-3">{task ? task.title : t(p.title)}</span></span><span className="flex shrink-0 items-center gap-1.5 text-sm text-ink-2"><i className={clsx("size-2 rounded-full", DOT[p.status])} />{t(LIVE[p.status])}</span></Link></li>; })}
                  </ul>
                </Panel>
              )}
            </div>
          );
        }}
      </Ready>
      <HireDialog open={hire} onClose={() => setHire(false)} />
    </>
  );
}

/** Карточка сотрудника: кадр его рабочего места и то, чем он занят. */
function Card({ p, d, i }: { p: Person; d: Overview; i: number }) {
  const t = useT(), { task, step } = jobOf(p, d.tasks);
  const ask = d.approvals.some((a) => a.staffId === p.id);
  return (
    <motion.li initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: i * 0.035, ease: [0.2, 0.75, 0.2, 1] }}>
      <Link href={`/app/team/${p.id}`} className={clsx("group flex h-full flex-col overflow-hidden bg-paper transition-colors hover:bg-ground-2")}>
        <span className="relative block h-[190px] overflow-hidden bg-ground"><Still near avatar={p.avatar} className={clsx("size-full object-center transition-[transform,filter] duration-500 ease-out-soft group-hover:scale-[1.04]", (p.status === "paused" || p.status === "setup") && "brightness-[0.45] saturate-50")} />{p.model && <span className="absolute left-3 top-3 max-w-[70%] truncate rounded-sm bg-ground px-2 py-1 text-xs font-medium text-ink-2">{p.model}</span>}</span>
        <span className="flex flex-1 flex-col p-4">
          <span className="flex items-baseline justify-between gap-3"><span className="head truncate text-[36px]">{p.name}</span><span className={clsx("flex shrink-0 items-center gap-1.5 text-xs font-semibold", ask ? "text-sun" : "text-ink-3")}><i className={clsx("size-1.5 rounded-full", DOT[ask ? "waiting" : p.status])} />{t(ask ? "Ждёт вас" : LIVE[p.status])}</span></span>
          <span className="truncate text-sm text-ink-3">{t(p.title)}</span>
          <span className={clsx("mt-3 truncate text-sm", task ? "font-medium" : "text-ink-3")}>{task ? (task.status === "review" ? t("Сдал: {title}", { title: task.title }) : (step?.title ?? task.title)) : t("Задач нет")}</span>
        </span>
      </Link>
    </motion.li>
  );
}
