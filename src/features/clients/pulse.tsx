"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "motion/react";

/** Кардиограмма общения. beats: место от 0 до 1 и сила удара от 0 до 1. Чем ровнее линия, тем дольше молчали. */
export function Pulse({ beats, w, h, end = 1, color = "var(--color-ink)", stroke = 2 }: { beats: { at: number; force: number }[]; w: number; h: number; /** Докуда линия сплошная: дальше будущее. */ end?: number; color?: string; stroke?: number }) {
  const calm = useReducedMotion(), id = useId(), base = h * 0.66, step = Math.max(9, w / 60), W = w * end;
  // близкие удары сливаются в один посильнее, иначе линия превратится в забор
  const slots = new Map<number, number>();
  for (const b of beats) { const k = Math.round((b.at * w) / step); slots.set(k, Math.min(1, (slots.get(k) ?? 0) + b.force)); }
  let d = `M0,${base}`;
  for (const [k, f] of [...slots].sort((a, b) => a[0] - b[0])) {
    const x = Math.min(W - 4, Math.max(5, k * step)), up = f * (base - stroke), q = step * 0.44;
    d += ` L${x - q},${base} L${x - q * 0.35},${base - up} L${x + q * 0.3},${base + f * (h - base - stroke)} L${x + q},${base}`;
  }
  d += ` L${W},${base}`;
  return (
    <svg aria-hidden width={w} height={h} className="block shrink-0 overflow-visible">
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={W} y1={0} y2={0}><stop offset="0" stopColor={color} stopOpacity={0.25} /><stop offset="0.7" stopColor={color} /></linearGradient></defs>
      {end < 1 && <line x1={W} x2={w} y1={base} y2={base} stroke="var(--color-line-2)" strokeWidth={stroke} strokeDasharray="3 6" />}
      <motion.path d={d} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round" initial={calm ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.4, 0.1, 0.2, 1] }} />
      <circle cx={W} cy={base} r={stroke * 1.6} fill={color}>{!calm && <animate attributeName="opacity" values="1;.3;1" dur="1.8s" repeatCount="indefinite" />}</circle>
    </svg>
  );
}
