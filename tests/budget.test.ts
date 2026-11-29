import { afterAll, describe, expect, it } from "vitest";
import { call, company } from "./helpers";
import { closeDb, schema, tenant } from "@/server/db/client";
import * as budgetRoute from "@/app/api/org/budget/route";
import * as importRoute from "@/app/api/contacts/import/route";
import * as contactsRoute from "@/app/api/contacts/route";
import * as staffRoute from "@/app/api/staff/route";
import { enqueueRun, RunLimitError } from "@/server/agent/queue";
import { parseCsv } from "@/server/modules/import";

afterAll(closeDb);

describe("бюджет на ИИ", () => {
  it("исчерпанный месячный бюджет не даёт начать новую работу", async () => {
    const a = await company("Бюджет");
    const s = (await call(staffRoute.POST, { body: { template: "copy", name: "М", avatar: "Male_Adult_12" } })).data.id;
    expect((await call(budgetRoute.GET)).data).toEqual({ capMicros: null, spentMicros: 0 });
    expect((await call(budgetRoute.PUT, { method: "PUT", body: { usd: 0.5 } })).status).toBe(400);
    expect((await call(budgetRoute.PUT, { method: "PUT", body: { usd: 1 } })).status).toBe(200);
    const run = (prompt: string) => tenant(a.auth.orgId, (tx) => enqueueRun(tx, { orgId: a.auth.orgId, staffId: s, trigger: "chat", prompt, trusted: prompt }));
    await run("первая");
    // работа обошлась в $1.2 — больше бюджета
    await tenant(a.auth.orgId, (tx) => tx.update(schema.runs).set({ costMicros: 1_200_000 }));
    expect((await call(budgetRoute.GET)).data).toEqual({ capMicros: 1_000_000, spentMicros: 1_200_000 });
    await expect(run("вторая")).rejects.toThrow(RunLimitError);
    expect((await call(budgetRoute.PUT, { method: "PUT", body: { usd: null } })).status).toBe(200);
    await expect(run("третья")).resolves.toBeTruthy();
  });
});

describe("импорт клиентов", () => {
  it("CSV с ; и кавычками, заголовки на разных языках, дубли по email пропускаются", () => {
    expect(parseCsv('﻿Имя;Компания\r\n"Иванов; Иван";"ООО ""Ромашка"""\r\n')).toEqual([["Имя", "Компания"], ["Иванов; Иван", 'ООО "Ромашка"']]);
    expect(parseCsv("Name,Email\nA,a@x.uz\n\n")).toEqual([["Name", "Email"], ["A", "a@x.uz"]]);
  });

  it("добавляет новых, пропускает пустые и известные", async () => {
    await company("Импорт");
    await call(contactsRoute.POST, { body: { name: "Старый", email: "old@example.com" } });
    const csv = "Ism;Email;Telefon;Izoh\nAli;ali@example.com;+998 90 000;'=HYPERLINK(1)\n;nobody@example.com;;\nStaryi;OLD@example.com;;\nAli 2;ali@example.com;;\n";
    const r = (await call(importRoute.POST, { body: { csv } })).data;
    expect(r).toEqual({ added: 1, skipped: 3, truncated: false });
    const list = (await call(contactsRoute.GET, { path: "/api/contacts?q=" })).data as { name: string; phone: string; notes: string }[];
    const ali = list.find((c) => c.name === "Ali")!;
    expect(ali.phone).toBe("+998 90 000");
    // апостроф-защита от формул, добавленная нашей же выгрузкой, снимается
    expect(ali.notes).toBe("=HYPERLINK(1)");
    expect((await call(importRoute.POST, { body: { csv: "Компания\nРога" } })).status).toBe(400);
  });
});
