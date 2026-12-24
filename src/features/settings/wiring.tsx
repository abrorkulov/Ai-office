"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { PROVIDERS, paintOf, type Provider } from "@/shared/catalog";
import { compact, usd } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { useSize } from "@/ui/hooks";
import { Button, IconButton, Input, Ready } from "@/ui/kit";
import { Who } from "@/ui/person";
import { useAct, useConnections, useMe, useOverview, useWiring, type Connection, type Wire } from "../app/data";

const ROW = 68, SOCKET = 84, HEAD = 58, GAP = 12;
/** Чем модели Claude отличаются для дела. Остальные показываем как есть. */
const ABOUT: [RegExp, string][] = [[/opus|fable/, "Думает глубже всех, стоит дороже"], [/sonnet/, "Для большинства задач"], [/haiku/, "Быстрая и недорогая"]];
export const modelName = (id: string) => { const m = /^claude-(\w+)-(\d+)-(\d+)$/.exec(id); return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id; };

interface Socket { key: string; conn: Connection | null; model: string; y: number }
type Block = { conn: Connection | null; label: string; y: number; sockets: Socket[] };

/** Гнёзда справа: у каждого ключа свои модели. В пробной компании ключа нет, показываем модели Claude. */
function board(conns: Connection[], wires: Wire[], extra: Record<string, string[]>, demo: boolean) {
  const out: Block[] = [];
  let y = 0;
  for (const c of demo ? [null] : conns) {
    const id = c?.id ?? null, known: readonly string[] = PROVIDERS[(c?.provider ?? "anthropic") as Provider]?.models ?? [];
    const list = [...new Set([...known, ...(c ? [c.defaultModel] : []), ...wires.filter((w) => (demo || w.connectionId === id) && w.model).map((w) => w.model!), ...(extra[id ?? ""] ?? [])])];
    const block: Block = { conn: c, label: c?.label ?? "Claude", y, sockets: [] };
    y += HEAD;
    for (const model of list) { block.sockets.push({ key: `${id}|${model}`, conn: c, model, y: y + SOCKET / 2 }); y += SOCKET; }
    out.push(block); y += GAP;
  }
  return { blocks: out, sockets: out.flatMap((b) => b.sockets), h: y };
}

/** Коммутационная панель: провод от сотрудника к модели можно выдернуть и воткнуть в другое гнездо. */
export function Patch() {
  const q = useWiring(), conns = useConnections(), demo = !!useMe().data?.demo;
  return <Ready q={q}>{(wires) => (wires.length && (demo || conns.data?.length) ? <Panel wires={wires} conns={conns.data ?? []} demo={demo} /> : null)}</Ready>;
}

function Panel({ wires, conns, demo }: { wires: Wire[]; conns: Connection[]; demo: boolean }) {
  const t = useT(), calm = useReducedMotion(), staff = useOverview().data?.staff ?? [], [box, { w }] = useSize<HTMLDivElement>();
  const [extra, setExtra] = useState<Record<string, string[]>>({}), [held, setHeld] = useState<string | null>(null), [pull, setPull] = useState<{ id: string; x: number; y: number } | null>(null), [over, setOver] = useState<string | null>(null);
  const plug = useAct((v: { id: string; connectionId: string | null; model: string }) => api.patch(`/staff/${v.id}`, { connectionId: v.connectionId, model: v.model }), () => setHeld(null));
  const deep = useAct((v: { id: string; effort: Wire["effort"] }) => api.patch(`/staff/${v.id}`, { effort: v.effort }));
  const { blocks, sockets, h: right } = board(conns, wires, extra, demo), small = w > 0 && w < 700, L = small ? 118 : 330, R = small ? 158 : 330, height = Math.max(right, wires.length * ROW);
  // короче та сторона, что ниже: ставим её по центру
  const topL = Math.max(0, (height - wires.length * ROW) / 2), topR = Math.max(0, (height - right) / 2);
  const now = (x: Wire) => { const p = plug.isPending && plug.variables.id === x.id ? plug.variables : x; return demo ? sockets.find((s) => s.model === p.model) : sockets.find((s) => s.conn?.id === p.connectionId && s.model === p.model); };
  const same = (s: Socket) => wires.filter((x) => now(x)?.key === s.key);
  const near = (x: number, y: number) => (x < w - R - 40 ? null : sockets.find((s) => Math.abs(y - topR - s.y) < SOCKET / 2) ?? null);
  const put = (id: string, s: Socket) => { const x = wires.find((k) => k.id === id); if (x && now(x)?.key !== s.key) plug.mutate({ id, connectionId: s.conn?.id ?? null, model: s.model }); else setHeld(null); };
  const cable = (x1: number, y1: number, x2: number, y2: number) => { const dx = Math.max(30, (x2 - x1) * 0.42), sag = small ? 14 : 34; return `M${x1},${y1} C${x1 + dx},${y1 + sag} ${x2 - dx},${y2 + sag} ${x2},${y2}`; };
  return (
    <section>
      <header className="pb-5"><h2 className="text-[clamp(38px,4vw,60px)]">{t("Кто на какой модели работает")}</h2><p className="mt-0.5 text-ink-2">{t(held ? "Теперь выберите модель справа" : "Потяните провод к другой модели. Или нажмите на сотрудника, а потом на модель")}</p></header>
      <div>
        <div
          ref={box} className="relative select-none" style={{ height }}
          onPointerMove={(e) => { if (!pull) return; const b = e.currentTarget.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; setPull({ ...pull, x, y }); setOver(near(x, y)?.key ?? null); }}
          onPointerUp={() => { if (!pull) return; const s = near(pull.x, pull.y); setPull(null); setOver(null); if (s) put(pull.id, s); }} onPointerCancel={() => { setPull(null); setOver(null); }}
        >
          {w > 0 && (
            <>
              <div className="absolute left-0" style={{ width: L, top: topL }}>
                {wires.map((x) => (
                  <div key={x.id} className="flex items-center" style={{ height: ROW }}>
                    <div className={clsx("flex h-[58px] w-full items-center gap-3 rounded-l-md border border-r-0 pl-2 pr-5 transition-colors sm:pl-3", held === x.id ? "border-ink bg-ground-2" : "border-transparent bg-paper")}>
                      <button type="button" aria-pressed={held === x.id} onClick={() => setHeld(held === x.id ? null : x.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left max-sm:gap-2"><Who p={x} size={small ? 30 : 40} /><span className="min-w-0"><b className="block truncate max-sm:text-sm">{x.name}</b><span className="block truncate text-xs text-ink-3 max-sm:hidden">{t(x.title)}</span></span></button>
                      {!small && <Effort value={x.effort} busy={deep.isPending && deep.variables.id === x.id} onChange={(effort) => deep.mutate({ id: x.id, effort })} name={x.name} />}
                    </div>
                  </div>
                ))}
              </div>
              <div className="absolute right-0" style={{ width: R, top: topR }}>
                {blocks.map((b) => (
                  <div key={b.conn?.id ?? "demo"} style={{ paddingBottom: GAP }}>
                    <div className="flex items-center gap-2 pl-4" style={{ height: HEAD }}><p className="head min-w-0 flex-1 truncate text-[34px]">{b.label}{b.conn && <span className="tnum ml-2 text-sm font-medium text-ink-3">…{b.conn.keyHint}</span>}</p>{b.conn && <More onAdd={(m) => setExtra({ ...extra, [b.conn!.id]: [...(extra[b.conn!.id] ?? []), m] })} />}</div>
                    {b.sockets.map((s) => { const on = same(s), tokens = on.reduce((n, x) => n + x.tokens, 0), cost = on.reduce((n, x) => n + x.cost, 0), about = ABOUT.find(([re]) => re.test(s.model))?.[1]; return (
                      <div key={s.key} className="flex items-center" style={{ height: SOCKET }}>
                        <button type="button" disabled={!held} onClick={() => held && put(held, s)} aria-label={t("Подключить к модели {name}", { name: modelName(s.model) })} className={clsx("h-[74px] w-full rounded-r-md border border-l-0 pl-8 pr-3 text-left transition-colors max-sm:pl-6", over === s.key ? "border-ink bg-ground-2" : held ? "border-line-2 bg-paper hover:border-ink hover:bg-ground-2" : "border-transparent bg-paper")}>
                          <b className="block truncate">{modelName(s.model)}</b>{about && <span className="block truncate text-xs text-ink-2 max-sm:hidden">{t(about)}</span>}
                          <span className="tnum block truncate text-xs text-ink-3">{on.length ? `${t("{n} токенов за месяц", { n: compact(tokens) })}${cost ? `, ${usd(cost)}` : ""}` : t("Никого")}</span>
                        </button>
                      </div>
                    ); })}
                  </div>
                ))}
              </div>
              <svg width={w} height={height} className="pointer-events-none absolute inset-0 overflow-visible">
                {sockets.map((s) => <rect key={s.key} x={w - R - 13} y={topR + s.y - 29} width={26} height={58} rx={13} fill="var(--color-ink)" stroke={over === s.key || held ? "var(--color-ink)" : "var(--color-line-2)"} strokeWidth={3} />)}
                {wires.map((x, i) => {
                  const s = now(x), x1 = L, y1 = topL + i * ROW + ROW / 2, drag = pull?.id === x.id, mates = s ? same(s) : [], k = mates.findIndex((m) => m.id === x.id) - (mates.length - 1) / 2;
                  const x2 = drag ? pull.x : s ? w - R : L + 34, y2 = drag ? pull.y : s ? topR + s.y + k * Math.min(15, 42 / Math.max(1, mates.length - 1)) : y1 + 22, d = cable(x1, y1, x2, y2), tint = paintOf(x.color), live = staff.find((p) => p.id === x.id)?.status === "working", dim = !!held && held !== x.id;
                  return (
                    <g key={x.id} opacity={!x.enabled || dim ? 0.3 : 1} className="transition-opacity">
                      <motion.path initial={calm ? false : { pathLength: 0, d }} animate={{ pathLength: 1, d }} transition={{ d: drag || calm ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 17 }, pathLength: { duration: 0.8, delay: i * 0.06 } }} fill="none" stroke="#000" strokeOpacity={0.13} strokeWidth={7} transform="translate(0 9)" />
                      <motion.path initial={calm ? false : { pathLength: 0, d }} animate={{ pathLength: 1, d }} transition={{ d: drag || calm ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 17 }, pathLength: { duration: 0.8, delay: i * 0.06 } }} fill="none" stroke={tint} strokeWidth={small ? 4 : 5.5} strokeLinecap="round" />
                      {live && !drag && !calm && <circle r={3.5} fill="#fff"><animateMotion dur="1.9s" repeatCount="indefinite" path={d} /></circle>}
                      <circle cx={x1} cy={y1} r={small ? 6 : 8} fill={tint} stroke="var(--color-paper)" strokeWidth={2.5} />
                      <motion.g initial={false} animate={{ x: x2, y: y2 }} transition={drag || calm ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 17 }}>
                        <rect x={-20} y={-5} width={24} height={10} rx={3.5} fill="#f4f1ea" stroke="#1c1b18" strokeWidth={1.5} /><rect x={-15} y={-2.5} width={2.5} height={5} rx={1} fill="#8d887c" /><rect x={-10} y={-2.5} width={2.5} height={5} rx={1} fill="#8d887c" />
                        <rect x={-60} y={-7} width={72} height={14} fill="transparent" className="pointer-events-auto cursor-grab touch-none active:cursor-grabbing" onPointerDown={(e) => { e.preventDefault(); const b = e.currentTarget.ownerSVGElement!.getBoundingClientRect(); setPull({ id: x.id, x: e.clientX - b.left, y: e.clientY - b.top }); }} />
                      </motion.g>
                    </g>
                  );
                })}
              </svg>
            </>
          )}
        </div>
      </div>
      {demo && <p className="pt-5 text-sm text-ink-2">{t("Пробная компания: переставлять провода можно, но отвечают сотрудники по готовому сценарию, без настоящей модели.")}</p>}
    </section>
  );
}

const LEVELS = [["low", "Быстро"], ["medium", "Обычно"], ["high", "Тщательно"]] as const;
/** Ручка «насколько тщательно думает»: каждый щелчок переводит на следующее деление. */
function Effort({ value, busy, onChange, name }: { value: Wire["effort"]; busy: boolean; onChange: (v: Wire["effort"]) => void; name: string }) {
  const t = useT(), i = LEVELS.findIndex(([k]) => k === value), next = LEVELS[(i + 1) % LEVELS.length];
  return (
    <button type="button" disabled={busy} onClick={() => onChange(next[0])} aria-label={t("{name} думает: {level}. Переключить", { name, level: t(LEVELS[i][1]).toLowerCase() })} title={t("Насколько тщательно думает")} className="group flex w-[62px] shrink-0 flex-col items-center gap-0.5">
      <svg width={34} height={30} viewBox="0 0 34 30">{[-60, 0, 60].map((a, k) => { const r = (a * Math.PI) / 180; return <circle key={a} cx={17 + 15 * Math.sin(r)} cy={17 - 15 * Math.cos(r)} r={1.6} fill={k <= i ? "var(--color-ink)" : "var(--color-line-2)"} />; })}<circle cx={17} cy={17} r={10} fill="var(--color-ground-2)" stroke="var(--color-line-2)" className="transition-colors group-hover:stroke-ink-3" /><g style={{ transform: `rotate(${(i - 1) * 60}deg)`, transformOrigin: "17px 17px" }} className="transition-transform duration-300 ease-out-soft"><line x1={17} y1={9.5} x2={17} y2={14.5} stroke="var(--color-ink)" strokeWidth={2.4} strokeLinecap="round" /></g></svg>
      <span className="text-xs leading-none text-ink-3">{t(LEVELS[i][1])}</span>
    </button>
  );
}

function More({ onAdd }: { onAdd: (model: string) => void }) {
  const t = useT(), [v, set] = useState<string | null>(null);
  if (v === null) return <IconButton label="Добавить модель" onClick={() => set("")}><Plus size={18} /></IconButton>;
  return <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onAdd(v.trim()); set(null); }}><Input autoFocus maxLength={100} aria-label={t("Название модели")} placeholder={t("Название модели")} className="!h-9 !w-36 !text-sm" value={v} onChange={(e) => set(e.target.value)} onKeyDown={(e) => e.key === "Escape" && set(null)} /><Button size="sm" type="submit">{t("ОК")}</Button></form>;
}
