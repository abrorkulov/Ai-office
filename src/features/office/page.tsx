"use client";

import { T, useT } from "@/shared/i18n";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Eye, ListTree, Maximize, Plus, UserPlus, X } from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import { api } from "@/shared/api";
import clsx from "clsx";
import { DEPARTMENTS, FLOORS, MAX_FLOORS, type Floor } from "@/shared/catalog";
import { Button, buttonClass, IconButton, Portrait, StatusText } from "@/ui/kit";
import { useAction, useApprovals, useFloors, useMe, useStaff, type Card } from "../app/data";
import { ChatPanel } from "../staff/chat";
import { Hire } from "../staff/hire";
import { ApprovalCard } from "../tasks/approval";
import type { View } from "./scene";

const Scene = dynamic(() => import("./scene"), { ssr: false });
const NONE: Card[] = [];

export function OfficePage() {
  const params = useSearchParams();
  const staff = useStaff().data ?? NONE, me = useMe().data, t = useT();
  const floors = useFloors().data;
  // номер этажа в здании; планировку берём из списка этажей компании (1 и 2 известны сразу)
  const [floor, setFloor] = useState<number>(() => {
    const n = Number(params.get("floor"));
    return Number.isInteger(n) && n >= 1 && n <= MAX_FLOORS ? n : 1;
  });
  const layout: Floor = floors?.find((f) => f.n === floor)?.layout ?? (floor === 1 ? 1 : 2);
  const [view, setView] = useState<View>(() => {
    const raw = params.get("seat"), s = Number(raw);
    return raw !== null && Number.isInteger(s) && s >= 0 && s < FLOORS[1].seats ? { mode: "room", seat: s } : { mode: "all" };
  });
  const go = (f: number) => {
    setFloor(f);
    setView({ mode: "all" });
    setReady(false);
  };
  const [ready, setReady] = useState(false), [list, setList] = useState(false), [hire, setHire] = useState<number | null>(null);
  const seat = view.mode === "all" ? null : view.seat;
  const who = seat === null ? undefined : staff.find((s) => s.seat === seat && (s.floor ?? 1) === floor);
  const pick = useCallback((s: number) => setView({ mode: "room", seat: s }), []);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector("[role=dialog]") && setView((v) => (v.mode === "eyes" ? { mode: "room", seat: v.seat } : { mode: "all" }));
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, []);

  return (
    <div className="absolute inset-0 bg-[#f4f4f1]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/office/map-floor${layout}.webp`} alt="" className={clsx("absolute inset-0 size-full bg-[#f4f4f1] object-contain transition-opacity duration-700", ready && "opacity-0")} />
      <div className={clsx("absolute inset-0 transition-opacity duration-700", ready ? "opacity-100" : "opacity-0")}><Scene key={floor} staff={staff} floor={layout} level={floor} company={me?.orgName ?? ""} view={view} onPick={pick} onReady={onReady} /></div>
      {!ready && <p className="absolute bottom-24 left-1/2 -translate-x-1/2 rounded-md bg-panel px-4 py-2 text-sm shadow-lg lg:bottom-6" role="status"><T>Открываем офис</T></p>}

      <div className="absolute left-4 top-4 flex flex-wrap gap-2">
        <div role="tablist" aria-label="Этаж" className="flex max-w-[calc(100vw-2rem)] overflow-x-auto rounded-md border border-line-2 bg-panel p-0.5 shadow-sm">
          {(floors ?? [{ n: 1, layout: 1 as const, seats: 20, taken: 0 }, { n: 2, layout: 2 as const, seats: 24, taken: 0 }]).map((f) => (
            <button key={f.n} role="tab" type="button" aria-selected={floor === f.n} onClick={() => floor !== f.n && go(f.n)} className={clsx("h-8 shrink-0 rounded px-3 text-[13px] font-medium", floor === f.n ? "bg-ink text-white" : "text-ink-2 hover:text-ink")} title={t("{taken} из {seats} мест занято", { taken: f.taken, seats: f.seats })}>
              {t("{n} этаж", { n: f.n })}<span className={clsx("ml-1.5 font-normal", floor === f.n ? "text-white/65" : "text-ink-3")}>{t(FLOORS[f.layout].title)}</span>
            </button>
          ))}
        </div>
        {me?.role !== "member" && (floors?.length ?? 2) < MAX_FLOORS && <AddFloor onAdded={go} />}
        {view.mode !== "all" && <Button onClick={() => setView({ mode: "all" })}><Maximize size={16} /> <T>Весь этаж</T></Button>}
        {view.mode === "all" && <Button onClick={() => setList(!list)} aria-expanded={list}><ListTree size={16} /> <T>Кто где</T></Button>}
      </div>
      {list && view.mode === "all" && (
        <ul className="absolute left-4 top-16 max-h-[60dvh] w-72 overflow-y-auto rounded-lg border border-line bg-panel py-1.5 shadow-xl">
          {staff.filter((s) => (s.floor ?? 1) === floor).map((s) => (
            <li key={s.id}><button type="button" disabled={s.seat === null} onClick={() => { setList(false); pick(s.seat!); }} className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-sunk"><Portrait avatar={s.avatar} name={s.name} size={32} department={s.department} /><span className="min-w-0 flex-1 truncate text-sm">{s.name}</span><StatusText status={s.status} /></button></li>
          ))}
        </ul>
      )}

      {seat !== null && (
        <aside key={seat} className="absolute inset-x-3 bottom-18 flex max-h-[52dvh] flex-col overflow-hidden rounded-lg border border-line bg-panel shadow-2xl sm:inset-x-auto sm:right-4 sm:w-96 lg:bottom-4 lg:top-4 lg:max-h-none">
          {who ? <Side who={who} eyes={view.mode === "eyes"} onEyes={() => setView({ mode: view.mode === "eyes" ? "room" : "eyes", seat })} onClose={() => setView({ mode: "all" })} /> : (
            <div className="p-6">
              <div className="flex items-start justify-between"><h2 className="text-xl font-semibold">{t(layout === 1 ? "Свободный кабинет" : "Свободный стол")}</h2><IconButton label="Закрыть" onClick={() => setView({ mode: "all" })}><X size={18} /></IconButton></div>
              <p className="mt-2 text-sm text-ink-2">{t(layout === 1 ? "Здесь может работать новый ИИ-сотрудник." : "Стол займёт разработчик, когда войдёт по ссылке команды. Ссылку выдаёт администратор в настройках.")}</p>
              {me?.role !== "member" && layout === 1 && <Button look="primary" className="mt-5" onClick={() => setHire(seat)}><UserPlus size={17} /> <T>Нанять сюда</T></Button>}
            </div>
          )}
        </aside>
      )}
      {hire !== null && <Hire seat={hire} floor={floor} onClose={() => setHire(null)} />}
    </div>
  );
}

/** Новый этаж: копия кабинетов ИИ или открытого пространства. Появляется сверху здания. */
function AddFloor({ onAdded }: { onAdded: (n: number) => void }) {
  const [open, setOpen] = useState(false), t = useT();
  const add = useAction((layout: Floor) => api.post<{ n: number }>("/floors", { layout }), { done: (r) => { setOpen(false); onAdded(r.n); }, refresh: ["floors"] });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild><Button aria-label="Добавить этаж"><Plus size={16} /> <T>Этаж</T></Button></Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} className="z-30 w-72 rounded-lg border border-line bg-panel p-1.5 shadow-xl">
          <p className="px-2.5 pt-1.5 pb-2 text-[12px] text-ink-3"><T>Новый этаж появится над верхним. Его можно убрать, пока он пустой.</T></p>
          {([1, 2] as const).map((l) => (
            <button key={l} type="button" disabled={add.isPending} onClick={() => add.mutate(l)} className="flex w-full flex-col rounded-md px-2.5 py-2 text-left hover:bg-sunk disabled:opacity-50">
              <span className="text-[13px] font-medium">{t(FLOORS[l].title)}</span>
              <span className="text-[12px] text-ink-3">{l === 1 ? t("{c} кабинетов для ИИ-сотрудников", { c: FLOORS[1].seats }) : t("{c} стола для людей", { c: FLOORS[2].seats })}</span>
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function Side({ who, eyes, onEyes, onClose }: { who: Card; eyes: boolean; onEyes: () => void; onClose: () => void }) {
  const wait = useApprovals(who.id).data?.filter((a) => a.status === "pending") ?? [];
  return (
    <>
      <header className="flex gap-4 border-b border-line p-4">
        <Portrait avatar={who.avatar} name={who.name} size={64} department={who.department} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold leading-tight">{who.name}</h2>
          <p className="truncate text-sm text-ink-2">{who.title}, {DEPARTMENTS[who.department].label.toLowerCase()}</p>
          <StatusText status={who.status} />
        </div>
        <IconButton label="Закрыть" onClick={onClose}><X size={18} /></IconButton>
      </header>
      <div className="flex gap-2 border-b border-line p-3">
        <Link href={`/app/team/${who.id}`} className={buttonClass("primary", "md", "flex-1")}><T>Открыть панель</T></Link>
        {who.status !== "offline" && <Button onClick={onEyes} aria-pressed={eyes}><Eye size={16} /> <T>{eyes ? "Выйти" : "Глазами сотрудника"}</T></Button>}
      </div>
      {wait.length > 0 && <div className="max-h-[45%] shrink-0 divide-y divide-line overflow-y-auto border-b border-line bg-warn-soft/50">{wait.map((a) => <ApprovalCard key={a.id} a={a} compact />)}</div>}
      <ChatPanel who={who} className="min-h-0 flex-1" />
    </>
  );
}
