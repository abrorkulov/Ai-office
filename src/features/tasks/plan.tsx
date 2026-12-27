"use client";

import { motion } from "motion/react";
import { Check } from "lucide-react";
import Link from "next/link";
import clsx from "clsx";
import { when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Who } from "@/ui/person";
import type { TaskFull } from "../app/data";

/** План задачи: что сделано, что сейчас, что осталось. Шаги идут слева направо, портрет стоит у текущего. */
export function PlanSteps({ task }: { task: TaskFull }) {
  const t = useT();
  if (!task.plan.length) return <p className="text-ink-2">{t(task.status === "running" ? "Составляет план. Шаги появятся через несколько секунд" : task.status === "todo" ? "План появится, когда начнётся работа" : "Обошлось без плана")}</p>;
  const now = task.plan.findIndex((s) => s.state === "now");
  return (
    <ol className="grid gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fit,minmax(210px,1fr))]">
      {task.plan.map((s, i) => {
        const done = s.state === "done", here = i === now && task.status === "running";
        const part = s.partId ? task.parts.find((p) => p.id === s.partId) : undefined;
        return (
          <li key={i} className={clsx("min-w-0", s.state === "todo" && "opacity-60")}>
            <span className="relative block h-1 overflow-hidden bg-line-2">
              <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: done ? 1 : here ? 0.5 : 0 }} transition={{ duration: 0.7, delay: i * 0.12, ease: [0.2, 0.75, 0.2, 1] }} className={clsx("absolute inset-0 origin-left", here ? "bg-sun motion-safe:animate-pulse" : "bg-ink")} />
            </span>
            <div className="mt-3 flex items-start gap-3">
              <span className={clsx("sign tnum text-[clamp(36px,3.2vw,48px)]", here && "text-sun")}>{i + 1}</span>
              {done && <Check aria-label={t("Готово")} size={22} strokeWidth={3} className="mt-1" />}
              {here && <Who p={{ ...task, name: task.staff }} size={40} />}
            </div>
            <p className="head mt-4 text-[28px] [overflow-wrap:anywhere]">{s.title}</p>
            {part && <Link href={`/app/tasks/${part.id}`} className="mt-2 inline-flex items-center gap-2 font-medium underline-offset-2 hover:underline"><Who p={{ ...part, name: part.staff }} size={22} />{part.staff}</Link>}
            {s.note && <p className="mt-1.5 text-ink-2">{s.note}</p>}
            {s.at && <p className="tnum mt-1 text-sm text-ink-3">{when(s.at)}</p>}
          </li>
        );
      })}
    </ol>
  );
}
