import type { LiveStatus } from "@/server/modules/staff";
import { DEAL_STAGES } from "@/shared/catalog";
import type { Overview, Person } from "../app/data";

export const LIVE: Record<LiveStatus, string> = {
  working: "Работает", waiting: "Ждёт решения", idle: "Свободен", paused: "На паузе", setup: "Нужна модель", offline: "Не в сети", break: "Перерыв", focus: "Занят", meeting: "На созвоне",
};
/** Точка состояния рядом с именем. */
export const DOT: Record<LiveStatus, string> = {
  working: "bg-go", waiting: "bg-sun", idle: "bg-line-2", paused: "bg-line-2", setup: "bg-stop", offline: "bg-line-2", break: "bg-ink-3", focus: "bg-go", meeting: "bg-go",
};
export type TaskStatus = "todo" | "running" | "review" | "done" | "cancelled";
export const TASK: Record<TaskStatus, string> = { todo: "Не начата", running: "В работе", review: "На проверке", done: "Принята", cancelled: "Отменена" };
export const STAGE = DEAL_STAGES;

/** Чем человек занят сейчас: задача и шаг, на котором он находится. */
export function jobOf(p: Person, tasks: Overview["tasks"]) {
  const own = tasks.filter((x) => x.staffId === p.id);
  const task = own.find((x) => x.status === "running") ?? own.find((x) => x.status === "review") ?? own.find((x) => x.trouble);
  const step = task?.plan.find((s) => s.state === "now");
  return { task, step, ready: own.filter((x) => x.status === "review").length };
}
export const progress = (plan: { state: string }[], status: string) => (status === "review" || status === "done" ? 1 : plan.length ? plan.filter((s) => s.state === "done").length / plan.length : 0);
