import "server-only";
import { desc, eq, getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { schema, tenant } from "../db/client";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { contacts, deals, tasks, staff } = schema;

export const exportKind = z.enum(["contacts", "deals", "tasks"]);
export type ExportKind = z.infer<typeof exportKind>;

/**
 * Ячейка CSV. Значение в кавычках; начало с = + - @ или табуляции экранируем апострофом,
 * чтобы Excel и Google Таблицы не выполнили его как формулу (CSV-инъекция).
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}
export const csv = (head: string[], rows: unknown[][]) => "﻿" + [head, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";

const STATUS: Record<string, string> = { todo: "To do", running: "In progress", review: "In review", done: "Done", cancelled: "Cancelled" };

/** Выгрузка для владельца и администраторов. Каждая выгрузка попадает в журнал аудита. */
export async function exportCsv(a: Auth, kind: ExportKind) {
  return tenant(a.orgId, async (tx) => {
    let body: string;
    if (kind === "contacts") {
      const r = await tx.select().from(contacts).orderBy(desc(contacts.updatedAt)).limit(20_000);
      body = csv(["Name", "Company", "Email", "Phone", "Notes", "Created", "Updated"], r.map((c) => [c.name, c.company, c.email, c.phone, c.notes, c.createdAt, c.updatedAt]));
    } else if (kind === "deals") {
      const r = await tx
        .select({ title: deals.title, stage: deals.stage, amount: deals.amount, currency: deals.currency, contact: contacts.name, company: contacts.company, owner: staff.name, createdAt: deals.createdAt, closedAt: deals.closedAt })
        .from(deals).innerJoin(contacts, eq(contacts.id, deals.contactId)).leftJoin(staff, eq(staff.id, deals.ownerId))
        .orderBy(desc(deals.updatedAt)).limit(20_000);
      body = csv(["Deal", "Stage", "Amount", "Currency", "Client", "Company", "Owner", "Created", "Closed"], r.map((d) => [d.title, d.stage, (d.amount / 100).toFixed(2), d.currency, d.contact, d.company, d.owner ?? "", d.createdAt, d.closedAt]));
    } else {
      const r = await tx
        .select({ title: tasks.title, status: tasks.status, priority: tasks.priority, who: staff.name, kind: staff.kind, number: tasks.number, dueAt: tasks.dueAt, createdBy: tasks.createdBy, createdAt: tasks.createdAt, completedAt: tasks.completedAt })
        .from(tasks).innerJoin(staff, eq(staff.id, tasks.assigneeId))
        .orderBy(desc(tasks.createdAt)).limit(20_000);
      body = csv(["Number", "Task", "Status", "Priority", "Assignee", "Assignee type", "Due", "Created by", "Created", "Finished"], r.map((t) => [t.number, t.title, STATUS[t.status] ?? t.status, t.priority, t.who, t.kind === "ai" ? "AI" : "person", t.dueAt, t.createdBy, t.createdAt, t.completedAt]));
    }
    await logEvent(tx, { ...byUser(a), type: "export", subject: kind, audit: true });
    return body;
  });
}

/** Таблицы для полной выгрузки. Ключи, токены и внутренние диалоги с моделью в неё не попадают. */
const { connections, touches, schedules, rules, runs, approvals, messages, monitors, notes, docs, docVersions, threads, inbox, events, orgSettings } = schema;
const ALL = { connections, staff, contacts, touches, deals, tasks, notes, docs, docVersions, schedules, rules, runs, approvals, messages, threads, inbox, monitors, events, orgSettings };
const HIDDEN: Partial<Record<keyof typeof ALL, string[]>> = { connections: ["keyEnc"], runs: ["snapshot", "transcript", "pending", "lockedUntil"] };
const MAX_ROWS = 50_000;

/** Все данные компании одним файлом JSON. Доступно только владельцу. */
export async function exportAll(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const out: Record<string, unknown[]> = {}, cut: string[] = [];
    for (const [name, table] of Object.entries(ALL) as [keyof typeof ALL, (typeof ALL)[keyof typeof ALL]][]) {
      const cols = Object.fromEntries(Object.entries(getTableColumns(table)).filter(([k]) => !HIDDEN[name]?.includes(k)));
      const rows = await tx.select(cols).from(table).limit(MAX_ROWS + 1);
      if (rows.length > MAX_ROWS) cut.push(name);
      out[name] = rows.slice(0, MAX_ROWS);
    }
    await logEvent(tx, { ...byUser(a), type: "export.all", subject: "", audit: true });
    return JSON.stringify({ company: a.orgName, exportedAt: new Date(), ...(cut.length ? { truncated: cut } : {}), ...out }, null, 1);
  });
}
