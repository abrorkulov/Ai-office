import type { Person } from "../app/data";
import { SEATS_PER_FLOOR } from "./plan";

/** Персонажи Microsoft Rocketbox. Внешность ИИ-сотрудника задаёт поле avatar. */
export const LOOKS: Record<string, string> = {
  lead: "Business_Male_06", sales: "Business_Female_01", copy: "Male_Adult_08", research: "Female_Adult_09", support: "Male_Adult_04", recruiter: "Female_Adult_05",
  monitor: "Male_Adult_12", assistant: "Female_Adult_15", custom: "Male_Adult_02", analyst: "Female_Adult_07", planner: "Female_Adult_14", editor: "Male_Adult_14",
};
export const lookOf = (avatar: string | null | undefined) => LOOKS[avatar ?? ""] ?? null;

export interface Floor { id: string; label: string; n: number; kind: "ai" | "human"; people: Person[] }
/** Этажи: ИИ по девять на этаж в порядке найма, люди компании — на своём. bought — сколько этажей оплачено, пустые тоже видны. */
export function floorsOf(staff: Person[], bought = 1): Floor[] {
  const ai = staff.filter((p) => p.kind === "ai"), human = staff.filter((p) => p.kind === "human");
  const out: Floor[] = [];
  const cut = (list: Person[], kind: Floor["kind"], least = 1) => {
    for (let i = 0; i < least * SEATS_PER_FLOOR || i < list.length; i += SEATS_PER_FLOOR) out.push({ id: `${kind}${i / SEATS_PER_FLOOR + 1}`, label: kind === "ai" ? "Этаж {n}" : "Люди", n: i / SEATS_PER_FLOOR + 1, kind, people: list.slice(i, i + SEATS_PER_FLOOR) });
  };
  cut(ai, "ai", bought);
  if (human.length) cut(human, "human");
  return out;
}
