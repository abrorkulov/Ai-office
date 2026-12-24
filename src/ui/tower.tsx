"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { animate, AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Plus } from "lucide-react";
import clsx from "clsx";
import { MAX_FLOORS } from "@/shared/plan";
import { useSize } from "./hooks";

/** Кадр этажа 1520×640. Этажи стоят с шагом STEP от своей ширины, пустые контуры над ними — чаще. */
const RATIO = 640 / 1520, STEP = 0.372, GHOST = 0.13, SHOTS = ["a", "b", "c"];
const spring = { type: "spring", stiffness: 120, damping: 19 } as const;

/**
 * Здание компании из настоящих этажей. Купленный этаж опускается сверху тёмным, потом в нём включают свет.
 * Контуры над крышей — этажи, которые можно добавить.
 */
export function Tower({ floors, lit = floors, max = MAX_FLOORS, onPick, pickLabel, className }: { floors: number; /** На скольких этажах уже работают. */ lit?: number; max?: number; onPick?: (floors: number) => void; pickLabel?: (floors: number) => string; className?: string }) {
  const [ref, { w: W, h: H }] = useSize<HTMLDivElement>(), calm = useReducedMotion();
  const ghosts = Math.min(3, max - floors), tall = RATIO + STEP * (floors - 1) + (ghosts ? 0.1 + GHOST * ghosts : 0);
  const w = Math.min(W, H / tall), left = (W - w) / 2, foot = Math.max(0, (H - w * tall) / 2);
  return (
    <div ref={ref} className={clsx("relative", className)}>
      {w > 0 && (
        <>
          <AnimatePresence initial={false}>
            {Array.from({ length: floors }, (_, i) => {
              const at = { left, width: w, bottom: foot + STEP * w * i };
              return (
                <motion.div key={i} aria-hidden initial={{ ...at, y: calm ? 0 : -H * 0.55, opacity: 0 }} animate={{ ...at, y: 0, opacity: 1 }} exit={{ y: calm ? 0 : -H * 0.4, opacity: 0, transition: { duration: 0.35, ease: [0.5, 0, 0.8, 0.4] } }} transition={{ ...spring, opacity: { duration: 0.25 } }} className="absolute" style={{ aspectRatio: "1520 / 640", zIndex: i + 1 }}>
                  <Image unoptimized src="/office/floor/d.webp" alt="" width={1520} height={640} className="absolute inset-0 size-full" />
                  <motion.span initial={{ opacity: 0 }} animate={{ opacity: i < lit ? [0, 0.5, 0.15, 1] : 0 }} transition={{ delay: calm ? 0 : 0.55, duration: 0.7, times: [0, 0.15, 0.3, 1] }} className="absolute inset-0"><Image unoptimized src={`/office/floor/${SHOTS[i % 3]}.webp`} alt="" width={1520} height={640} className="size-full" /></motion.span>
                </motion.div>
              );
            })}
          </AnimatePresence>
          {Array.from({ length: ghosts }, (_, g) => {
            const n = floors + g + 1, at = { left, width: w, bottom: foot + w * (STEP * (floors - 1) + RATIO - 0.19 + GHOST * (g + 1)) };
            const ring = <svg aria-hidden viewBox="0 0 400 110" className="size-full overflow-visible"><ellipse cx="200" cy="55" rx="198" ry="53" stroke="currentColor" strokeWidth="1.5" strokeDasharray="5 6" vectorEffect="non-scaling-stroke" className={clsx("fill-current transition-[fill-opacity]", g ? "[fill-opacity:0]" : "[fill-opacity:.07] group-hover:[fill-opacity:.2]")} /></svg>;
            const box = "group absolute grid place-items-center text-ink outline-offset-4";
            return (
              <motion.div key={n} initial={at} animate={{ ...at, opacity: [1, 0.45, 0.2][g] }} transition={spring} className="absolute" style={{ aspectRatio: "400 / 110", zIndex: 0 }}>
                {onPick ? <button type="button" aria-label={pickLabel?.(n)} onClick={() => onPick(n)} className={clsx(box, "inset-0 [clip-path:ellipse(52%_54%)]")}>{ring}{g === 0 && <Plus aria-hidden size={Math.max(20, w * 0.055)} strokeWidth={1.6} className="absolute top-[34%] transition-transform duration-300 group-hover:rotate-90" />}</button> : <span className={clsx(box, "inset-0")}>{ring}</span>}
              </motion.div>
            );
          })}
        </>
      )}
    </div>
  );
}

/** Число, которое досчитывает до нового значения. */
export function Count({ value, show }: { value: number; show: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null), was = useRef(value), calm = useReducedMotion();
  useEffect(() => {
    if (was.current === value) return;
    const run = animate(was.current, value, { duration: calm ? 0 : 0.6, ease: [0.2, 0.75, 0.2, 1], onUpdate: (n) => { was.current = n; if (ref.current) ref.current.textContent = show(Math.round(n / 100) * 100); }, onComplete: () => { was.current = value; if (ref.current) ref.current.textContent = show(value); } });
    return () => run.stop();
  }, [value, show, calm]);
  return <span aria-hidden ref={ref}>{show(value)}</span>;
}
