"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/shared/api";
import { TEMPLATES } from "@/shared/catalog";
import { useT } from "@/shared/i18n";
import { Still } from "@/ui/person";
import { Button, Input, Modal } from "@/ui/kit";
import { useAct } from "../app/data";

const NAMES: Record<string, string> = { ceo: "Максим", sales: "Вера", monitor: "Глеб", research: "Алина", copy: "Марк", support: "Тимур", assistant: "Ася", recruiter: "Рита", custom: "" };

/** Найм: список ролей крупным набором, рядом тот, кто сядет за стол. Имя и кнопка тут же. */
export function HireDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT(), router = useRouter();
  const [pick, setPick] = useState("sales"), [typed, setName] = useState<string | null>(null);
  const role = TEMPLATES.find((x) => x.id === pick)!, name = typed ?? (NAMES[pick] ? t(NAMES[pick]) : "");
  const shut = () => { setName(null); onClose(); };
  const hire = useAct(() => api.post<{ id: string }>("/staff", { template: pick, name: name.trim() }), (r) => { shut(); router.push(`/app/team/${r.id}?tab=settings`); });
  return (
    <Modal open={open} onClose={shut} title="Кого нанять?" full>
      <div className="grid flex-1 gap-8 lg:min-h-0 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14">
        <ul className="flex flex-col justify-between">
          {TEMPLATES.map((x) => <li key={x.id} className="border-t border-line-2"><button type="button" aria-pressed={x.id === pick} onClick={() => { setPick(x.id); setName(null); }} className={clsx("head w-full py-[0.15em] text-left text-[clamp(26px,min(2.3vw,4.4dvh),38px)] transition-[opacity,transform] duration-300 ease-out-soft", x.id === pick ? "translate-x-4" : "opacity-55 hover:opacity-100")}>{t(x.title)}</button></li>)}
        </ul>
        <form className="relative isolate flex min-h-[460px] flex-col justify-end overflow-hidden" onSubmit={(e) => { e.preventDefault(); hire.mutate(); }}>
          <AnimatePresence initial={false}><motion.div key={role.id} initial={{ clipPath: "inset(0 0 0 100%)" }} animate={{ clipPath: "inset(0 0 0 0%)" }} exit={{ opacity: 0.99 }} transition={{ duration: 0.55, ease: [0.7, 0, 0.15, 1] }} className="absolute inset-0 -z-10"><Still avatar={role.avatar} className="size-full object-[70%_30%]" /></motion.div></AnimatePresence>
          <div className="max-w-[640px] bg-ground pt-5 sm:pr-8">
            <p className="text-[clamp(16px,1.3vw,20px)] leading-snug">{t(role.pitch)}</p>
            <div className="mt-5 flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-1 basis-52"><span className="mb-1 block text-sm font-semibold">{t("Имя")}</span><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="!h-14 !text-xl font-semibold" /></label>
              <Button type="submit" size="lg" className="!h-14 px-9" busy={hire.isPending} disabled={!name.trim()}>{t("Нанять")}</Button>
            </div>
          </div>
        </form>
      </div>
    </Modal>
  );
}
