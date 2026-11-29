import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { schema, tenant } from "../db/client";
import { HttpError } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { contacts } = schema;

export const importSchema = z.object({ csv: z.string().min(1).max(200_000) });
const MAX_ROWS = 2000;

/** Разбор CSV: разделитель ; или , (по первой строке), кавычки по RFC 4180, переносы строк внутри кавычек. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

// Заголовки на трёх языках и в вариантах, которые выдают популярные CRM и таблицы
const COLS: Record<"name" | "company" | "email" | "phone" | "notes", RegExp> = {
  name: /^(имя|фио|контакт|клиент|name|full ?name|contact|ism|f\.?i\.?sh)$/i,
  company: /^(компания|организация|company|organization|kompaniya|tashkilot)$/i,
  email: /^(e-?mail|почта|эл\.? ?почта|pochta)$/i,
  phone: /^(телефон|тел\.?|phone|mobile|telefon)$/i,
  notes: /^(заметки|комментарий|примечание|notes?|comment|izoh|eslatma)$/i,
};
const clean = (v: string | undefined, n: number) => (v ?? "").replace(/^'(?=[=+\-@])/, "").trim().slice(0, n);

/** Импорт клиентов. Строки без имени и уже известные email пропускаются. Возвращает, сколько добавлено. */
export async function importContacts(a: Auth, csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new HttpError(400, "В файле нет строк с клиентами");
  const head = rows[0].map((h) => h.trim());
  const idx = Object.fromEntries(Object.entries(COLS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))])) as Record<keyof typeof COLS, number>;
  if (idx.name < 0) throw new HttpError(400, "Нужен столбец «Имя» (или Name, Ism)");
  const body = rows.slice(1, MAX_ROWS + 1);
  return tenant(a.orgId, async (tx) => {
    const known = new Set((await tx.select({ email: contacts.email }).from(contacts).where(sql`${contacts.email} <> ''`)).map((r) => r.email.toLowerCase()));
    const add: (typeof contacts.$inferInsert)[] = [];
    let skipped = 0;
    for (const r of body) {
      const name = clean(r[idx.name], 120);
      const email = idx.email >= 0 ? clean(r[idx.email], 200).toLowerCase() : "";
      const validEmail = !email || z.email().safeParse(email).success;
      if (!name || (email && known.has(email))) { skipped++; continue; }
      if (email) known.add(email);
      add.push({ orgId: a.orgId, name, company: idx.company >= 0 ? clean(r[idx.company], 120) : "", email: validEmail ? email : "", phone: idx.phone >= 0 ? clean(r[idx.phone], 40) : "", notes: idx.notes >= 0 ? clean(r[idx.notes], 8000) : "" });
    }
    for (let i = 0; i < add.length; i += 500) await tx.insert(contacts).values(add.slice(i, i + 500));
    await logEvent(tx, { ...byUser(a), type: "contact.imported", subject: `Импорт клиентов: ${add.length}`, audit: true });
    return { added: add.length, skipped, truncated: rows.length - 1 > MAX_ROWS };
  });
}
