import { afterAll, describe, expect, it } from "vitest";
import { call, company, jar, PASSWORD } from "./helpers";
import { closeDb } from "@/server/db/client";
import * as floorsRoute from "@/app/api/floors/route";
import * as floorOne from "@/app/api/floors/[n]/route";
import * as staffRoute from "@/app/api/staff/route";
import * as invites from "@/app/api/org/invites/route";
import * as accept from "@/app/api/invites/accept/route";

afterAll(closeDb);

const hireAi = (name: string, extra: Record<string, unknown> = {}) => call(staffRoute.POST, { body: { template: "copy", name, avatar: "Male_Adult_12", ...extra } });

describe("этажи", () => {
  it("новый этаж — копия планировки; когда кабинеты кончились, ИИ садится выше", async () => {
    await company("Этажи");
    expect((await call(floorsRoute.GET)).data.map((f: { n: number; layout: number }) => [f.n, f.layout])).toEqual([[1, 1], [2, 2]]);
    for (let i = 0; i < 20; i++) expect((await hireAi(`ИИ ${i}`)).status).toBe(200);
    const full = await hireAi("Лишний");
    expect(full.status).toBe(409);
    expect(full.data.error).toContain("Добавьте этаж");

    // этаж для людей ИИ не поможет; этаж с кабинетами — поможет
    expect((await call(floorsRoute.POST, { body: { layout: 2 } })).data).toEqual({ n: 3, layout: 2 });
    expect((await hireAi("Всё ещё лишний")).status).toBe(409);
    expect((await call(floorsRoute.POST, { body: { layout: 1 } })).data).toEqual({ n: 4, layout: 1 });
    expect((await hireAi("На четвёртом")).status).toBe(200);
    const staff = (await call(staffRoute.GET)).data as { name: string; floor: number; seat: number }[];
    expect(staff.find((s) => s.name === "На четвёртом")).toMatchObject({ floor: 4, seat: 0 });
    // в конкретный кабинет: только на этаж с кабинетами и только в свободный
    expect((await hireAi("В открытое пространство", { floor: 3, seat: 5 })).status).toBe(400);
    expect((await hireAi("Занято", { floor: 4, seat: 0 })).status).toBe(409);
    expect((await hireAi("Сюда", { floor: 4, seat: 7 })).status).toBe(200);

    const list = (await call(floorsRoute.GET)).data as { n: number; taken: number; seats: number }[];
    expect(list.find((f) => f.n === 1)).toMatchObject({ taken: 20, seats: 20 });
    expect(list.find((f) => f.n === 4)).toMatchObject({ taken: 2, seats: 20 });

    // убрать можно только верхний и только пустой
    expect((await call(floorOne.DELETE, { method: "DELETE", params: { n: "3" } })).status).toBe(409);
    expect((await call(floorOne.DELETE, { method: "DELETE", params: { n: "4" } })).status).toBe(409);
    expect((await call(floorOne.DELETE, { method: "DELETE", params: { n: "2" } })).status).toBe(400);
  });

  it("не больше 10 этажей; сотрудник этажи не добавляет", async () => {
    await company("Небоскрёб");
    for (let i = 3; i <= 10; i++) expect((await call(floorsRoute.POST, { body: { layout: 2 } })).status).toBe(200);
    expect((await call(floorsRoute.POST, { body: { layout: 2 } })).status).toBe(409);
    expect((await call(floorOne.DELETE, { method: "DELETE", params: { n: "10" } })).status).toBe(200);
    const { data } = await call(invites.POST, { body: { email: "floor-dev@example.com", role: "member" } });
    jar.clear();
    await call(accept.POST, { body: { token: data.path.split("#")[1], name: "Дев", password: PASSWORD } });
    expect((await call(floorsRoute.POST, { body: { layout: 1 } })).status).toBe(403);
  });
});
