"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { colorOf } from "@/shared/catalog";
import { useI18n } from "@/shared/i18n";
import type { Overview, Person } from "../app/data";
import { POWER } from "./light";
import { AT, local, MONITOR, polar, RISE, rot, SEATS, TABLE, WALL_SCREEN } from "./plan";
import { jobOf } from "../team/status";

const CW = 1220, CH = 640;
type T = (s: string, v?: Record<string, string | number>) => string;
type Ctx2 = CanvasRenderingContext2D;
type Task = Overview["tasks"][number];
export type Mode = "work" | "ask" | "ready" | "idle" | "off" | "setup" | "trouble" | "empty";

/** Что на экране места прямо сейчас: только настоящее состояние задачи. */
export interface Desk { person?: Person; task?: Task; mode: Mode; ask?: string }
export function deskOf(p: Person | undefined, d: Pick<Overview, "tasks" | "approvals">): Desk {
  if (!p) return { mode: "empty" };
  const { task } = jobOf(p, d.tasks), ask = d.approvals.find((a) => a.staffId === p.id)?.summary;
  if (p.status === "offline" || p.status === "paused") return { person: p, task, mode: "off" };
  if (p.status === "setup") return { person: p, mode: "setup" };
  if (ask || p.status === "waiting") return { person: p, task, ask: ask ?? task?.title, mode: "ask" };
  if (task?.status === "running" || p.status === "working") return { person: p, task, mode: "work" };
  if (task?.trouble && task.status === "todo") return { person: p, task, mode: "trouble" };
  return { person: p, task, mode: task?.status === "review" ? "ready" : "idle" };
}
/** Сила света кабинета для каждого состояния. */
export const GLOW: Record<Mode, number> = { work: 1, ask: 1, ready: 0.62, trouble: 0.7, idle: 0.3, setup: 0.24, off: 0.05, empty: 0.045 };
export const TINT: Record<Mode, string> = { work: "#9cc7ff", ask: "#ffb347", ready: "#7fdcae", trouble: "#ff8a6b", idle: "#7d8896", setup: "#ffb347", off: "#3a4048", empty: "#3a4048" };

/** Свет рабочего места: пока ИИ работает, он в цвете сотрудника, остальные состояния у всех одинаковы. */
export const tintOf = (d: Desk) => (d.mode === "work" ? colorOf(d.person?.color) : TINT[d.mode]);

const clip = (g: Ctx2, s: string, w: number) => {
  if (g.measureText(s).width <= w) return s;
  let e = s.length;
  while (e > 1 && g.measureText(`${s.slice(0, e)}…`).width > w) e--;
  return `${s.slice(0, e).trimEnd()}…`;
};
function wrap(g: Ctx2, s: string, w: number, max: number) {
  const out: string[] = [];
  let line = "";
  for (const word of s.replace(/\s+/g, " ").trim().split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= w || !line) line = next;
    else { out.push(line); line = word; }
  }
  if (line) out.push(line);
  if (out.length > max) return [...out.slice(0, max - 1), clip(g, out.slice(max - 1).join(" "), w)];
  return out.map((l) => clip(g, l, w));
}

/** Рисует экран. time — секунды, пока место в этом состоянии: по ним печатается текст. */
function paint(g: Ctx2, s: Desk, font: string, t: T, time: number) {
  const f = (w: number, px: number) => { g.font = `${w} ${px}px ${font}`; };
  const text = (x: number, y: number, str: string, color: string) => { g.fillStyle = color; g.fillText(str, x, y); };
  const { person: p, task, mode } = s, tint = tintOf(s);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillStyle = mode === "ask" ? "#2a1a06" : mode === "off" || mode === "empty" ? "#050608" : "#0a0e14";
  g.fillRect(0, 0, CW, CH);
  if (mode === "empty") {
    f(500, 38);
    g.textAlign = "center";
    return text(CW / 2, CH / 2 - 60, t("Свободное место"), "#4b535e");
  }
  if (!p) return;
  if (mode === "off") {
    f(500, 38);
    g.textAlign = "center";
    return text(CW / 2, CH / 2 - 60, t(p.status === "paused" ? "На паузе" : "Не в сети"), "#434a54");
  }

  // шапка: кто и на какой модели
  g.fillStyle = tint;
  g.fillRect(0, 0, CW, 8);
  f(650, 30);
  text(48, 66, p.name, "#f2f4f7");
  const nw = g.measureText(p.name).width;
  f(450, 28);
  text(48 + nw + 18, 66, clip(g, t(p.title), 420), "#8d97a5");
  if (p.model) {
    f(500, 26);
    const m = clip(g, p.model, 380);
    g.textAlign = "right";
    text(CW - 48, 66, m, tint);
    g.textAlign = "left";
  }
  g.fillStyle = "rgb(255 255 255 / 0.09)";
  g.fillRect(48, 92, CW - 96, 2);

  if (mode === "idle" || mode === "setup") {
    f(600, 74);
    text(48, 210, t(mode === "idle" ? (p.kind === "ai" ? "Жду задачу" : "На месте") : "Нужна модель ИИ"), mode === "idle" ? "#c9d1db" : "#ffd08a");
    // спокойная волна: место живое, но не занято
    g.lineWidth = 3;
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = `rgb(156 199 255 / ${0.3 - k * 0.08})`;
      g.beginPath();
      for (let x = 0; x <= CW; x += 16) g.lineTo(x, 420 + Math.sin(x * 0.006 + time * 0.5 + k * 0.9) * (34 + k * 16) * Math.sin((x / CW) * Math.PI));
      g.stroke();
    }
    return;
  }
  if (mode === "ask") {
    f(600, 34);
    text(48, 156, t("Нужно ваше решение"), "#ffb347");
    f(650, 62);
    wrap(g, s.ask ?? "", CW - 96, 3).forEach((l, i) => text(48, 244 + i * 72, l, "#fff3df"));
    f(450, 32);
    if (task) text(48, 560, clip(g, task.title, 420), "#c79a5c");
    // бегущая отметка внизу зовёт человека
    const k = (Math.sin(time * 2.4) + 1) / 2;
    g.fillStyle = `rgb(255 179 71 / ${0.35 + k * 0.65})`;
    g.fillRect(0, CH - 14, CW, 14);
    return;
  }

  // рабочий экран: задача, шаги слева, ход работы справа
  f(650, 54);
  const head = wrap(g, task?.title ?? t("Отвечаю на вопрос"), CW - 96, 2);
  head.forEach((l, i) => text(48, 168 + i * 62, l, "#f2f4f7"));
  const top = 168 + head.length * 62 + 6;
  const plan = task?.plan ?? [], ready = mode === "ready", done = plan.filter((x) => x.state === "done").length;
  if (mode === "trouble") {
    f(500, 34);
    wrap(g, task?.trouble ?? "", CW - 96, 4).forEach((l, i) => text(48, top + 40 + i * 46, l, "#ffb09a"));
    return;
  }
  const rows = plan.slice(Math.max(0, Math.min(done - 2, plan.length - 5))).slice(0, 5);
  rows.forEach((x, i) => {
    const y = top + 40 + i * 58, on = x.state === "now" && !ready, ok = ready || x.state === "done";
    g.lineWidth = 4;
    g.strokeStyle = ok ? "#7fdcae" : on ? tint : "#3f4854";
    g.beginPath();
    if (ok) { g.moveTo(52, y - 11); g.lineTo(61, y - 2); g.lineTo(77, y - 21); } else g.arc(64, y - 11, 11, on ? time * 3 : 0, on ? time * 3 + 4.4 : 7);
    g.stroke();
    f(on ? 620 : 450, 32);
    text(98, y, clip(g, x.title, 390), on ? "#ffffff" : ok ? "#9aa5b3" : "#5d6875");
  });
  if (!plan.length) {
    f(500, 34);
    text(48, top + 40, `${t("Составляю план")}${".".repeat(1 + (Math.floor(time * 2) % 3))}`, tint);
  }
  // справа печатается то, что уже сделано
  const notes = plan.filter((x) => x.note).map((x) => x.note);
  const log = (ready ? [...notes, t("Готово. Проверьте результат")] : [...notes.slice(-3), plan.find((x) => x.state === "now")?.title ?? ""]).filter(Boolean);
  const X = 700, WD = CW - X - 48;
  f(450, 30);
  let budget = ready ? 1e6 : Math.floor(time * 26), y = top + 38;
  const lines = log.flatMap((l, i) => wrap(g, l, WD, 2).map((x) => ({ x, last: i === log.length - 1 })));
  const show = lines.slice(-6);
  // старые строки уже напечатаны, печатается последняя запись
  for (const [i, l] of show.entries()) {
    const part = l.last ? l.x.slice(0, Math.max(0, budget)) : l.x;
    if (l.last) budget -= l.x.length;
    text(X, y, part, l.last ? (ready ? "#7fdcae" : "#e3ebf5") : "#76818f");
    if (l.last && budget <= 0 && !ready && Math.floor(time * 2.5) % 2 === 0) { g.fillStyle = tint; g.fillRect(X + g.measureText(part).width + 6, y - 24, 14, 28); }
    if (l.last && budget <= 0) break;
    y += i < show.length - 1 && l.last !== show[i + 1].last ? 52 : 40;
  }
  g.fillStyle = "rgb(255 255 255 / 0.08)";
  g.fillRect(0, CH - 10, CW, 10);
  if (plan.length || ready) {
    g.fillStyle = ready ? "#7fdcae" : tint;
    g.fillRect(0, CH - 10, CW * (ready ? 1 : (done + 0.35) / plan.length), 10);
  }
}

const bent = (() => {
  let g: THREE.BufferGeometry | null = null;
  // один изогнутый экран в местных координатах места с углом 0
  return () => {
    if (g) return g;
    const n = 24, half = WALL_SCREEN.arc / 2 / AT.wall;
    g = new THREE.PlaneGeometry(1, 1, n, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = polar(AT.wall - 0.004, (p.getX(i) * 2) * half);
      p.setXYZ(i, x, WALL_SCREEN.y + p.getY(i) * WALL_SCREEN.h, z);
    }
    return g;
  };
})();

export function Screens({ desks, font }: { desks: Desk[]; font: string }) {
  const { t } = useI18n();
  const seats = useMemo(() => SEATS.map((o) => {
    const c = document.createElement("canvas");
    c.width = CW;
    c.height = CH;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    const [mx, mz] = local(o.a, AT.desk - MONITOR.back, MONITOR.x), turn = o.r + MONITOR.turn, [nx, nz] = rot(0, 0.0115, turn);
    return { o, g: c.getContext("2d", { alpha: false })!, tex, mat, monitor: [mx + nx, MONITOR.y, mz + nz] as const, turn };
  }), []);
  useEffect(() => () => seats.forEach((s) => { s.tex.dispose(); s.mat.dispose(); }), [seats]);

  // время входа в состояние: по нему печатается текст
  const state = useRef<{ key: string; since: number }[]>([]), next = useRef(0), dirty = useRef(true);
  useEffect(() => { dirty.current = true; }, [desks, t, font]);
  useFrame(({ clock }) => {
    const now = clock.elapsedTime;
    const draw = (i: number) => {
      const s = seats[i], d = desks[i];
      const step = d.task?.plan.find((x) => x.state === "now")?.title ?? "", key = `${d.person?.id}|${d.mode}|${d.task?.id}|${step}`;
      if (state.current[i]?.key !== key) state.current[i] = { key, since: now };
      paint(s.g, d, font, t, now - state.current[i].since);
      s.tex.needsUpdate = true;
    };
    if (dirty.current) {
      dirty.current = false;
      seats.forEach((_, i) => draw(i));
      return;
    }
    // за кадр перерисовываем не больше одного живого экрана
    if (now < next.current) return;
    const live = desks.flatMap((d, i) => (d.mode === "work" || d.mode === "ask" || d.mode === "idle" ? [i] : []));
    if (!live.length) return;
    next.current = now + Math.max(0.016, 0.16 / live.length);
    draw(live[Math.floor(now / next.current * 1e4 + now * 60) % live.length]);
  });
  useFrame(() => {
    // экран разгорается вместе со светом места
    seats.forEach((s) => s.mat.color.setScalar(0.5 + 0.42 * Math.min(1, POWER.value[s.o.bay] * 1.6)));
  });
  return seats.map((s) => (
    <group key={s.o.seat}>
      <mesh geometry={bent()} material={s.mat} rotation-y={s.o.r} />
      <mesh material={s.mat} position={s.monitor} rotation-y={s.turn}><planeGeometry args={[MONITOR.w, MONITOR.h]} /></mesh>
    </group>
  ));
}

/** Экран общего стола: сколько задач в работе и ход каждой. */
export function TableTop({ desks, company, ready, font }: { desks: Desk[]; company: string; ready: number; font: string }) {
  const { t } = useI18n();
  const { g, tex } = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 1024;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { g: c.getContext("2d")!, tex };
  }, []);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => {
    const C = 512;
    g.fillStyle = "#080c12";
    g.fillRect(0, 0, 1024, 1024);
    g.lineCap = "round";
    // сегмент напротив каждого места показывает долю готовых шагов
    for (const [i, o] of SEATS.entries()) {
      const d = desks[i], from = o.a - Math.PI / 2 - 0.17, plan = d.task?.plan ?? [];
      const part = d.mode === "ready" ? 1 : plan.length ? plan.filter((x) => x.state === "done").length / plan.length : 0;
      const arc = (r: number, k: number, color: string, w: number) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.arc(C, C, r, from, from + 0.34 * k); g.stroke(); };
      arc(440, 1, d.person ? "#26303c" : "#141a22", 26);
      if (d.mode === "work" || d.mode === "ready" || d.mode === "ask") arc(440, Math.max(0.04, part), tintOf(d), 26);
    }
    g.strokeStyle = "#1b2430";
    g.lineWidth = 3;
    for (const r of [370, 250]) { g.beginPath(); g.arc(C, C, r, 0, 7); g.stroke(); }
    const work = desks.filter((d) => d.mode === "work" || d.mode === "ask").length;
    g.textAlign = "center";
    g.fillStyle = "#e8eef6";
    g.font = `650 210px ${font}`;
    g.fillText(String(work), C, C + 40);
    g.font = `500 50px ${font}`;
    g.fillStyle = "#8d97a5";
    g.fillText(t("в работе"), C, C + 112);
    g.font = `600 44px ${font}`;
    g.fillStyle = "#c9d1db";
    g.fillText(clip(g, company, 440), C, C - 160);
    if (ready) { g.fillStyle = "#7fdcae"; g.font = `500 42px ${font}`; g.fillText(t("готово за сутки: {n}", { n: ready }), C, C + 190); }
    tex.needsUpdate = true;
  }, [desks, company, ready, font, g, tex, t]);
  return <mesh position-y={TABLE.y + 0.004} rotation-x={-Math.PI / 2}><circleGeometry args={[TABLE.r - 0.05, 96]} /><meshBasicMaterial map={tex} /></mesh>;
}
/** Точка над местом: сюда ставится подпись. */
export const plate = (seat: number): [number, number, number] => { const [x, z] = local(SEATS[seat].a, AT.desk - 0.62, 0); return [x, RISE + 0.36, z]; };
