"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { day, money } from "@/shared/format";
import { useI18n } from "@/shared/i18n";
import { DESKS, MAX_FLOORS, priceOf, restOf, type Interval } from "@/shared/plan";
import { buttonClass } from "@/ui/button-class";
import { Button, Modal, Ready, Seg } from "@/ui/kit";
import { Count, Tower } from "@/ui/tower";
import { useAct, usePlan } from "../app/data";

/** Сколько этажей брать: крупное число и две кнопки. */
export function Floors({ n, set, min = 1, className }: { n: number; set: (n: number) => void; min?: number; className?: string }) {
  const { t } = useI18n(), key = "grid size-14 place-items-center rounded-full border-2 border-ink transition-colors enabled:hover:bg-ink enabled:hover:text-ground disabled:opacity-30";
  return (
    <div role="group" aria-label={t("Этажи")} className={clsx("flex items-center gap-5", className)}>
      <button type="button" aria-label={t("Убрать этаж")} disabled={n <= min} onClick={() => set(n - 1)} className={key}><Minus size={24} /></button>
      <p aria-live="polite" className="flex items-end gap-3.5"><b key={n} className="sign tnum min-w-[0.52em] text-center text-[clamp(88px,9vw,140px)] motion-safe:animate-[arrive_.35s_var(--ease-out-soft)]">{n}</b><span className="pb-1 leading-tight"><b className="head block text-[30px]">{t(n === 1 ? "этаж" : n < 5 ? "этажа" : "этажей")}</b><span className="text-ink-2">{t("Мест для ИИ: {n}", { n: n * DESKS })}</span></span></p>
      <button type="button" aria-label={t("Добавить этаж")} disabled={n >= MAX_FLOORS} onClick={() => set(n + 1)} className={key}><Plus size={24} /></button>
    </div>
  );
}

export function Price({ n, every, className }: { n: number; every: Interval; className?: string }) {
  const { t, lang } = useI18n(), show = useCallback((x: number) => money(x, "USD", lang), [lang]), per = t(every === "year" ? "в год" : "в месяц");
  return <p className={clsx("flex items-end gap-3", className)}><span className="sr-only">{show(priceOf(n, every))} {per}</span><b aria-hidden className="sign text-[clamp(76px,8vw,128px)]"><Count value={priceOf(n, every)} show={show} /></b><span aria-hidden className="head pb-1 text-[30px]">{per}</span></p>;
}
export const Every = ({ every, set }: { every: Interval; set: (v: Interval) => void }) => <Seg label="Как платить" value={every} onChange={set} items={[{ id: "month", label: "За месяц" }, { id: "year", label: "За год −17%" }]} />;

/** Поменять число этажей: из офиса и из настроек. Цену и день списания показываем до нажатия. */
export function FloorsDialog({ open, onClose, start }: { open: boolean; onClose: () => void; start?: number }) {
  return <Modal wide open={open} onClose={onClose} title="Этажи компании">{open && <Change onClose={onClose} start={start} />}</Modal>;
}
function Change({ onClose, start }: { onClose: () => void; start?: number }) {
  const { t, lang } = useI18n(), q = usePlan(), [pick, set] = useState<number | null>(start ?? null);
  const save = useAct((floors: number) => api.put("/billing/floors", { floors }), () => onClose());
  return (
    <Ready q={q} rows={5}>{(d) => {
      const p = d.plan, base = p?.nextFloors ?? d.floors, n = Math.max(d.least, pick ?? base), more = n - d.floors, usd = (x: number) => money(x, "USD", lang);
      const stop = d.demo ? ["Это пробная компания. Создайте свою, чтобы выбрать тариф", "/register", "Создать компанию"] : !d.enabled ? null : !p?.mine ? ["Тарифом управляет тот, кто за него платит"] : p.ending ? ["Тариф отменён. Сначала возобновите его", "/app/settings?s=plan", "Открыть тариф"] : p.status === "past_due" ? ["Последний платёж не прошёл. Сначала обновите карту", "/app/settings?s=plan", "Открыть тариф"] : null;
      return (
        <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
          <Tower floors={n} lit={Math.ceil(d.used / DESKS)} onPick={set} pickLabel={(x) => t("Взять этажей: {n}", { n: x })} className="h-[300px] sm:h-[440px]" />
          <div className="flex flex-col">
            <Floors n={n} set={set} min={d.least} className="!gap-3 [&_b.sign]:!text-[92px] [&_button]:!size-12" />
            {d.least > 1 && n === d.least && <p className="mt-3 text-sm text-ink-2">{t("Меньше нельзя: этажи заняты ИИ-сотрудниками")}</p>}
            {d.enabled || d.demo ? <Price n={n} every={p?.every ?? "month"} className="mt-7 [&_b.sign]:!text-[76px]" /> : <p className="mt-7 text-ink-2">{t("Оплата на этом сервере не подключена, этажи бесплатны.")}</p>}
            <div className="mt-auto space-y-4 pt-7">
              {stop ? <><p>{t(stop[0])}</p>{stop[1] && <Link href={stop[1]} onClick={onClose} className={buttonClass("ink", "lg", "w-full")}>{t(stop[2])}</Link>}</> : (
                <>
                  {p && more > 0 && <p className="text-ink-2">{t("Сейчас спишется около {sum}: доля за дни до {day}. Дальше полная цена.", { sum: usd(restOf(more, p.every, p.periodEnd)), day: day(p.periodEnd) })}</p>}
                  {p && more < 0 && n !== p.nextFloors && <p className="text-ink-2">{t("Этажей станет меньше {day}, когда закончится оплаченный срок.", { day: day(p.periodEnd) })}</p>}
                  <Button size="lg" className="w-full" busy={save.isPending} disabled={n === base} onClick={() => save.mutate(n)}>{t(n === base ? "Уже ваши" : n > base ? (n === d.floors ? "Оставить все этажи" : d.enabled ? "Оплатить и добавить" : "Добавить") : "Уменьшить")}</Button>
                </>
              )}
            </div>
          </div>
        </div>
      );
    }}</Ready>
  );
}
