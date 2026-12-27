"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useInView, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowRight, CheckCheck, LockKeyhole, RotateCcw } from "lucide-react";
import clsx from "clsx";
import { COLORS, DEAL_STAGES, TEMPLATES, type DealStage } from "@/shared/catalog";
import { clock, money } from "@/shared/format";
import type { Interval } from "@/shared/plan";
import { LangSwitch, useI18n, useT } from "@/shared/i18n";
import { buttonClass } from "@/ui/button-class";
import { useNow, useSize } from "@/ui/hooks";
import { Button } from "@/ui/kit";
import { Logo } from "@/ui/logo";
import { Still, Who } from "@/ui/person";
import { Tower } from "@/ui/tower";
import type { RoomId } from "@/ui/rooms";
import type { Deal, Person } from "../app/data";
import { River } from "../clients/deals";
import { LINE, reached } from "../clients/flow";
import { Every, Floors, Price } from "../billing/floors";
import { LiveOffice } from "../office/live";
import type { SceneProps } from "../office/scene";
import { DemoButton } from "./demo-button";

export function Landing({ demo }: { demo: boolean }) {
  return (
    <div data-room="office" className="overflow-x-clip bg-ground text-ink">
      <Tour demo={demo} />
      <main>
        <Hire />
        <Working />
        <Talk />
        <Money />
        <Papers />
        <Hours />
        <Grow />
        <Rules />
      </main>
      <Final demo={demo} />
    </div>
  );
}

/** Команда на первом экране. Первый сидит по центру: к его экрану и летит камера. */
const TEAM: [avatar: string, name: string, task: string, steps: string[]][] = [
  ["sales", "Вера", "Письмо клиенту о новых условиях", ["Сделки без движения", "Черновик письма", "Отправка клиенту"]],
  ["copy", "Марк", "Письмо клиентам о новых ценах", ["Факты", "Черновик", "Правка"]],
  ["research", "Алина", "Сравнить нас с двумя конкурентами", ["Наши условия", "Цены конкурентов", "Таблица сравнения"]],
  ["support", "Тимур", "Разобрать вопросы за неделю", ["Вопросы клиентов", "Ответы", "Частые темы"]],
  ["recruiter", "Рита", "Вакансия специалиста поддержки", ["Кого ищем", "Текст вакансии", "Вопросы к интервью"]],
  ["monitor", "Глеб", "", []],
  ["assistant", "Ася", "Сводка дня", ["Задачи", "Сделки", "Итог"]],
  ["lead", "Максим", "", []],
];
type Said = "yes" | "no" | null;

/** Данные для сцены: команда работает по-настоящему похоже, шаги идут по очереди. */
function useCast(ask: boolean, said: Said, run: boolean): Pick<SceneProps, "people" | "data"> {
  const t = useT(), [tick, set] = useState(0);
  useEffect(() => {
    if (!run) return;
    const id = setInterval(() => set((x) => x + 1), 3800);
    return () => clearInterval(id);
  }, [run]);
  return useMemo(() => {
    const people = TEAM.map(([avatar, name], i) => ({ id: `p${i}`, kind: "ai", name: t(name), title: t(TEMPLATES.find((x) => x.avatar === avatar)?.title ?? ""), avatar, color: i + 1, model: null, lead: false, me: false, status: i === 0 && ask && !said ? "waiting" : TEAM[i][2] ? "working" : "idle" }) as unknown as Person);
    const tasks = TEAM.flatMap(([, , title, steps], i) => {
      if (!title) return [];
      const at = i === 0 ? (said === "yes" ? 3 : said === "no" ? 1 : ask ? 2 : tick % 2) : (tick + i) % 3;
      return [{ id: `t${i}`, number: i, title: t(title), staffId: `p${i}`, parentId: null, trouble: "", status: at > 2 ? "review" : "running", plan: steps.map((x, k) => ({ title: t(x), note: "", at: null, state: k < at ? "done" : k === at ? "now" : "todo" })) }];
    });
    const approvals = ask && !said ? [{ id: "a", staffId: "p0", taskId: "t0", summary: t("Отправить письмо клиенту") }] : [];
    return { people, data: { tasks, approvals, readyToday: 4 } as unknown as SceneProps["data"] };
  }, [t, tick, ask, said]);
}

/** Ширина заголовка в долях от размера букв: по ней он встаёт одной строкой от края до края зала. */
const WIDE = { en: 7.86, ru: 7.6, uz: 6.1 } as const;

/** Первый экран: прокрутка ведёт камеру через зал к одному рабочему месту. */
function Tour({ demo }: { demo: boolean }) {
  const { t, lang } = useI18n(), ref = useRef<HTMLElement>(null), path = useRef(0);
  const [stage, setStage] = useState(0), [said, say] = useState<Said>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const flight = useSpring(scrollYProgress, { stiffness: 90, damping: 24, mass: 0.6 });
  useMotionValueEvent(flight, "change", (v) => { path.current = Math.min(1, Math.max(0, (v - 0.05) / 0.8)); });
  useMotionValueEvent(scrollYProgress, "change", (v) => setStage(v < 0.14 ? 0 : v < 0.42 ? 1 : v < 0.72 ? 2 : 3));
  const cast = useCast(stage === 3, said, useInView(ref));
  const view = useMemo(() => ({ mode: "hall" }) as const, []);
  const note = "absolute bottom-[8dvh] left-0 max-w-[760px]";
  const show = { initial: { opacity: 0, y: 26 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -18 }, transition: { duration: 0.45, ease: [0.2, 0.75, 0.2, 1] as const } };
  return (
    <header ref={ref} className="relative h-[460dvh]">
      <div className="sticky top-0 h-dvh overflow-hidden">
        <LiveOffice {...cast} company="" view={view} path={path} />
        {/* тень под текстом: стены за ним бывают светлыми */}
        <div className={clsx("pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgb(16_11_9/0.94),transparent_52%)] transition-opacity duration-500", stage === 0 && "opacity-60")} />
        <div className="pointer-events-none absolute inset-0 mx-auto flex max-w-[1680px] flex-col px-5 sm:px-10">
          <div className="pointer-events-auto flex items-center justify-between gap-3 py-5"><Logo /><div className="flex items-center gap-2"><LangSwitch /><Link href="/login" className={buttonClass("paper", "md", "max-sm:!px-4")}>{t("Войти")}</Link></div></div>
          <div className="relative flex-1">
            <AnimatePresence initial={false}>
              {stage === 0 && (
                <motion.div key="0" {...show} className="absolute inset-0 flex flex-col justify-between pb-[7dvh]">
                  <h1 aria-label={t("Офис, где работает ИИ")} className="sign flex flex-wrap gap-x-[0.14em] pt-[1dvh] text-[clamp(84px,21vw,150px)] !leading-[0.84] lg:flex-nowrap lg:text-[length:min(30dvh,calc((min(100vw,1680px)-80px)/var(--wide)))]" style={{ "--wide": WIDE[lang] } as React.CSSProperties}>{t("Офис, где работает ИИ").split(" ").map((x, i) => <span key={i} aria-hidden className="-mb-[0.1em] overflow-hidden pb-[0.14em]"><span className="inline-block motion-safe:animate-[letter_1s_var(--ease-out-soft)_both]" style={{ animationDelay: `${150 + i * 90}ms` }}>{x}</span></span>)}</h1>
                  <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
                    <p className="max-w-[430px] text-[clamp(18px,1.5vw,23px)] leading-snug">{t("Наймите ИИ-сотрудников, дайте им задачи и смотрите, как они работают. Важное они согласуют с вами.")}</p>
                    <div className="pointer-events-auto flex flex-wrap items-start gap-2.5"><Link href="/register" className={buttonClass("ink", "lg")}>{t("Создать компанию")}</Link>{demo && <DemoButton look="paper" />}</div>
                  </div>
                </motion.div>
              )}
              {stage === 1 && <motion.div key="1" {...show} className={note}><h2 className={H2}>{t("У каждого своё место")}</h2><p className="mt-4 max-w-[460px] text-[19px]">{t("Свет горит там, где идёт работа. Свободные ждут у общего стола.")}</p></motion.div>}
              {stage === 2 && <motion.div key="2" {...show} className={note}><h2 className={H2}>{t("Работа видна на экране")}</h2><p className="mt-4 max-w-[460px] text-[19px]">{t("План, текущий шаг и то, что уже готово. Можно вмешаться в любой момент.")}</p></motion.div>}
              {stage === 3 && (
                <motion.div key="3" {...show} className="absolute inset-x-0 bottom-[6dvh] flex flex-wrap items-end justify-between gap-6">
                  <div className="max-w-[760px]"><h2 className={H2}>{t("Последнее слово за вами")}</h2><p className="mt-4 text-[19px]" aria-live="polite">{t(said === "yes" ? "Одобрено. Вера отправила письмо." : said === "no" ? "Отклонено. Вера переделывает черновик." : "Вера написала письмо клиенту. Без вас оно не уйдёт.")}</p></div>
                  <div className="pointer-events-auto flex gap-2.5">{said ? <Button size="lg" look="paper" onClick={() => say(null)}><RotateCcw size={18} />{t("Ещё раз")}</Button> : <><Button size="lg" look="go" onClick={() => say("yes")}>{t("Одобрить")}</Button><Button size="lg" look="paper" onClick={() => say("no")}>{t("Отклонить")}</Button></>}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
}

const H2 = "sign text-[clamp(56px,8.4vw,136px)] !leading-[0.86]";
const wrap = "mx-auto w-full max-w-[1680px] px-5 sm:px-10";
const soft = [0.2, 0.75, 0.2, 1] as const;

/**
 * Комната на лендинге: своя стена, вывеска и живой кусок продукта. На большом экране комнаты
 * стоят на месте, и следующая стена наезжает на предыдущую.
 */
function Room({ id, sign, text, children }: { id: RoomId; sign: string; text?: string; children: React.ReactNode }) {
  const t = useT(), word = t(sign);
  return (
    <section data-room={id} className="wall relative flex min-h-dvh flex-col overflow-hidden bg-ground text-ink lg:[@media(min-height:720px)]:sticky lg:[@media(min-height:720px)]:top-0 lg:[@media(min-height:720px)]:h-dvh">
      <motion.header initial="off" whileInView="on" viewport={{ once: true, amount: 0.4 }} className={clsx(wrap, "flex flex-wrap items-end justify-between gap-x-10 gap-y-4 pt-12 lg:pt-[5dvh]")}>
        <h2 aria-label={word} className="sign -mb-[0.13em] flex overflow-hidden pb-[0.19em] pt-[0.06em] text-[clamp(84px,min(17vw,30dvh),300px)]">{[...word].map((c, i) => <motion.span key={i} aria-hidden variants={{ off: { y: "110%" }, on: { y: 0 } }} transition={{ duration: 0.75, delay: i * 0.035, ease: soft }} className="inline-block whitespace-pre">{c}</motion.span>)}</h2>
        {text && <p className="max-w-[440px] pb-[1.2vw] text-[clamp(17px,1.4vw,21px)] leading-snug">{t(text)}</p>}
      </motion.header>
      {children}
    </section>
  );
}

/** Роли крупным списком: выбранная показана за своим столом. */
function Hire() {
  const t = useT(), list = TEMPLATES.filter((x) => x.id !== "custom");
  const [id, set] = useState(list[1].id), on = list.find((x) => x.id === id) ?? list[0];
  return (
    <Room id="team" sign="Наймите" text="Готовые роли и одна ваша: опишите, что сотрудник делает, чего не делает и что ему можно.">
      <div className={clsx(wrap, "mt-8 grid flex-1 gap-8 pb-12 lg:min-h-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:pb-[6dvh]")}>
        <ul className="flex flex-col justify-between self-stretch max-lg:order-last">
          {list.map((x) => <li key={x.id} className="border-t border-line-2"><button type="button" aria-pressed={x.id === id} onClick={() => set(x.id)} onMouseEnter={() => set(x.id)} onFocus={() => set(x.id)} className={clsx("head w-full py-[0.16em] text-left text-[clamp(32px,min(3.5vw,5.8dvh),62px)] transition-[opacity,transform] duration-300 ease-out-soft", x.id === id ? "translate-x-5" : "opacity-55 hover:opacity-100")}>{t(x.title)}</button></li>)}
        </ul>
        <div className="relative isolate flex min-h-[380px] items-end overflow-hidden">
          <AnimatePresence initial={false}><motion.div key={on.id} initial={{ clipPath: "inset(0 0 0 100%)" }} animate={{ clipPath: "inset(0 0 0 0%)" }} exit={{ opacity: 0.99 }} transition={{ duration: 0.55, ease: [0.7, 0, 0.15, 1] }} className="absolute inset-0 -z-10"><Still avatar={on.avatar} className="size-full object-[70%_30%]" /></motion.div></AnimatePresence>
          <p className="max-w-[560px] bg-ground px-6 pb-1 pt-5 text-[clamp(17px,1.4vw,21px)] leading-snug lg:pr-10">{t(on.pitch)}</p>
        </div>
      </div>
    </Room>
  );
}

const WORK = [["sales", 8, 1], ["copy", 46, 2], ["research", 20, 3], ["support", 63, 4], ["recruiter", 33, 5]] as const;
/** Время знает только браузер: заранее готовая страница отдаёт нули. */
const still = () => () => {};
function Clock() {
  const live = useSyncExternalStore(still, () => true, () => false);
  return live ? <Ticking /> : <>00:00:00</>;
}
const Ticking = () => <>{clock(useNow(1000), true)}</>;

/** Полосы работ уходят за правый край стены. */
function Working() {
  const t = useT();
  return (
    <Room id="tasks" sign="Поручите" text="Одна строка, и работа пошла. Видно, кто чем занят, какой шаг идёт и где нужно ваше решение.">
      <div className="relative mt-8 flex flex-1 flex-col pb-10 pl-5 sm:pl-10 lg:min-h-0 2xl:pl-[max(40px,calc((100vw-1600px)/2))]">
        <div aria-hidden className="absolute inset-y-0 right-0 w-[32%] bg-paper" />
        <div aria-hidden className="absolute inset-y-0 right-[32%] w-0.5 bg-ink" />
        <p className="sign relative mr-[32%] [font-variant-numeric:tabular-nums] pr-4 text-right text-[clamp(48px,7vw,120px)]"><Clock /></p>
        <ul className="relative mt-6 flex flex-1 flex-col justify-around gap-2">
          {WORK.map(([a, from, color], i) => { const [, name, task] = TEAM.find((x) => x[0] === a)!, ask = a === "sales"; return (
            <li key={a} className="flex items-center border-t border-line pt-2">
              <span className="flex w-[52px] shrink-0 items-center gap-3 lg:w-[190px]"><Who p={{ avatar: a }} size={48} /><b className="head text-[30px] max-lg:hidden">{t(name)}</b></span>
              <span className="relative h-[clamp(44px,7dvh,68px)] flex-1">
                <motion.span initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1, delay: 0.25 + i * 0.12, ease: soft }} className="absolute inset-y-0 origin-left" style={{ left: `${from * 0.66}%`, right: "calc(32vw)", background: ask ? "var(--color-sun)" : COLORS[color].hex }} />
                <motion.span initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 0.9 + i * 0.12 }} className="absolute inset-y-0 left-[calc(68%+4px)] right-0 flex items-center truncate px-4 font-semibold max-lg:left-[60%] max-lg:text-sm"><span className="truncate">{t(ask ? "Ждёт вас" : task)}</span></motion.span>
              </span>
            </li>
          ); })}
        </ul>
      </div>
    </Room>
  );
}

const FLOW = ([["won", 5200], ["won", 1900], ["negotiation", 4300], ["proposal", 2600], ["proposal", 1500], ["qualified", 3100], ["lost", 2100], ["new", 900]] as [DealStage, number][]).map(([stage, sum], i) => {
  const to = stage === "lost" ? 3 : LINE.indexOf(stage as (typeof LINE)[number]) + 1;
  return { id: `f${i}`, stage, amount: sum * 1000, currency: "USD", createdAt: "2026-01-01", path: [...LINE.slice(0, to).map((s) => ({ stage: s, at: "2026-01-01" })), ...(stage === "lost" ? [{ stage, at: "2026-01-02" }] : [])] } as unknown as Deal;
});
/** Река сделок во всю ширину: та же, что внутри продукта. */
function Money() {
  const { t, lang } = useI18n(), [box, { w, h }] = useSize<HTMLDivElement>(), [hot, setHot] = useState<string | null>(null);
  return (
    <Room id="deals" sign="Продайте" text="Каждая сделка — поток, толщина — сумма. ИИ находит те, что застряли, и готовит письмо, чтобы сдвинуть их.">
      <div className={clsx(wrap, "mt-8 grid grid-cols-5 gap-2")}>{LINE.map((s) => <p key={s} className="head text-[clamp(17px,3vw,48px)]">{t(DEAL_STAGES[s].label)}<span className="tnum mt-1 block text-[clamp(15px,1.7vw,26px)]">{money(FLOW.filter((d) => reached(d) >= LINE.indexOf(s)).reduce((n, d) => n + d.amount, 0), "USD", lang)}</span></p>)}</div>
      <div ref={box} className="min-h-[320px] flex-1">{w > 0 && <River rows={FLOW} w={w} h={h} hot={hot} onHot={setHot} onOpen={() => {}} />}</div>
    </Room>
  );
}

/** Переписка: черновик ИИ дописывается на глазах, отправляет человек. */
function Talk() {
  const t = useT(), ref = useRef<HTMLDivElement>(null), seen = useInView(ref, { once: true, amount: 0.5 }), [sent, send] = useState(false), [n, set] = useState(0);
  const draft = t("Здравствуйте! Да, при оплате за год скидка 15%. Могу сразу подготовить счёт, пришлите реквизиты."), done = n >= draft.length;
  useEffect(() => {
    if (!seen || done) return;
    const id = setInterval(() => set((x) => x + 2), 38);
    return () => clearInterval(id);
  }, [seen, done]);
  const big = "text-[clamp(20px,2.3vw,34px)] leading-[1.25]";
  return (
    <Room id="messages" sign="Ответьте" text="Клиент пишет в Telegram. ИИ читает прайс и историю, предлагает ответ, а отправляете его вы.">
      <div ref={ref} className={clsx(wrap, "flex flex-1 flex-col justify-center gap-5 py-10")}>
        <motion.p initial={{ opacity: 0, x: -60 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, ease: soft }} className={clsx(big, "max-w-[820px] self-start bg-paper px-7 py-5")}>{t("Здравствуйте! Можно оплатить сразу за год? Есть скидка?")}</motion.p>
        <motion.div initial={{ opacity: 0, x: 60 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ duration: 0.6, delay: 0.35, ease: soft }} className="w-full max-w-[960px] self-end bg-ink text-ground">
          <div className="flex items-center gap-3 px-7 pt-5"><Who p={{ avatar: "support" }} size={40} /><b>{t("Тимур")}</b><span className="opacity-75">{t(sent ? "отправлено вами" : "предлагает ответ")}</span></div>
          <p aria-label={draft} className={clsx(big, "min-h-[5em] px-7 pt-4 lg:min-h-[3.4em]")}>{draft.slice(0, n)}{!done && <i className="ml-0.5 inline-block h-[0.9em] w-[3px] translate-y-[0.12em] bg-ground motion-safe:animate-[beacon_1s_linear_infinite]" />}</p>
          <div className="flex items-center gap-4 px-7 pb-6 pt-3">
            {sent ? <p className="flex h-13 items-center gap-2 text-[17px] font-semibold"><CheckCheck size={20} />{t("Клиент получил ответ")}</p> : <button type="button" disabled={!done} onClick={() => send(true)} className="flex h-13 items-center gap-2 rounded-md bg-ground px-6 text-[17px] font-semibold text-ink outline-offset-4 transition-[opacity,transform] active:scale-[0.98] disabled:opacity-40">{t("Отправить клиенту")}<ArrowRight size={19} /></button>}
          </div>
        </motion.div>
      </div>
    </Room>
  );
}

const SHEETS = [["Письмо клиентам", "copy", -5, "3%", 0], ["Таблица сравнения", "research", 3, "23%", 7], ["Текст вакансии", "recruiter", -2, "42%", 1], ["Сводка дня", "assistant", 5, "61%", 9], ["Тарифы и скидки", "sales", -4, "79%", 3]] as const;
/** Листы приколоты к стене: их можно взять и перевесить. */
function Papers() {
  const t = useT(), wall = useRef<HTMLDivElement>(null);
  return (
    <Room id="docs" sign="Сохраните" text="Письма, таблицы и отчёты остаются на стене рядом с вашими прайсами и правилами. Листы можно двигать.">
      <div ref={wall} className="relative mt-6 min-h-[440px] flex-1">
        {SHEETS.map(([name, a, turn, left, top], i) => (
          <motion.div
            key={name} drag dragConstraints={wall} dragElastic={0.08} whileDrag={{ scale: 1.05, rotate: 0, zIndex: 5 }} initial={{ y: -520, rotate: turn * 4 }} whileInView={{ y: 0, rotate: turn }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 90, damping: 15, delay: i * 0.09 }}
            className="sheet absolute aspect-[1/1.3] w-[clamp(170px,19vw,320px)] cursor-grab touch-pan-y select-none p-[1.6vw] shadow-[0_2px_2px_#2c080255,0_26px_34px_-12px_#2c0802bb] active:cursor-grabbing max-sm:p-4" style={{ left, top: `${top}%` }}
          >
            <i className="absolute left-1/2 top-2.5 size-3.5 -translate-x-1/2 rounded-full bg-[#1a2f70]" />
            <b className="head mt-3 block text-[clamp(26px,2.8vw,46px)] !leading-[0.92]">{t(name)}</b>
            {[92, 100, 84, 96, 60, 0, 98, 88, 40].map((k, x) => <i key={x} className="mt-[4.4%] block h-1.5 bg-line" style={{ width: `${k}%`, opacity: k ? 1 : 0 }} />)}
            <span className="absolute bottom-[7%] left-[8%] flex items-center gap-2.5 text-sm font-semibold"><Who p={{ avatar: a }} size={34} />{t(TEAM.find((x) => x[0] === a)![1])}</span>
          </motion.div>
        ))}
      </div>
    </Room>
  );
}

const DAY: [from: number, len: number, ring: number, color: number][] = [[0.36, 0.05, 0, 1], [0.44, 0.07, 0, 1], [0.38, 0.03, 1, 2], [0.47, 0.06, 1, 2], [0.58, 0.05, 1, 2], [0.35, 0.02, 2, 3], [0.5, 0.09, 2, 3], [0.4, 0.05, 3, 4], [0.56, 0.06, 3, 4], [0.65, 0.04, 3, 4], [0.42, 0.04, 4, 5], [0.61, 0.07, 4, 5], [0.02, 0.012, 5, 6], [0.19, 0.012, 5, 6], [0.35, 0.012, 5, 6], [0.52, 0.012, 5, 6], [0.69, 0.012, 5, 6]];
/** Сутки компании на циферблате: он выходит за край и поворачивается вместе с прокруткой. */
function Hours() {
  const t = useT(), ref = useRef<HTMLDivElement>(null), { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const turn = useSpring(useTransform(scrollYProgress, [0, 1], [-70, 50]), { stiffness: 60, damping: 20 });
  const list = [["Ночью", "Проверяет сайты и пишет, если что-то упало"], ["Утром", "Собирает сводку: задачи, сделки, что ждёт вас"], ["По пятницам", "Обновляет цены конкурентов в таблице"]];
  return (
    <Room id="summary" sign="Отдохните" text="Повторяющаяся работа идёт по расписанию, даже когда офис пустой. Утром весь день виден на одном круге.">
      <div ref={ref} className={clsx(wrap, "relative flex flex-1 items-end pb-[8dvh] pt-10 max-lg:pb-[90vw]")}>
        <dl className="relative z-10 w-full max-w-[560px]">{list.map(([a, b], i) => <motion.div key={a} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 + i * 0.14, duration: 0.5 }} className="border-t border-line-2 py-4"><dt className="head text-[clamp(30px,3.2vw,52px)]">{t(a)}</dt><dd className="mt-1 text-[17px] text-ink-2">{t(b)}</dd></motion.div>)}</dl>
        <motion.svg aria-hidden viewBox="-300 -300 600 600" style={{ rotate: turn }} className="absolute left-[46%] top-[2%] w-[min(1080px,76vw)] max-lg:left-[8%] max-lg:top-auto max-lg:bottom-[-30vw] max-lg:w-[110vw]">
          <circle r={298} fill="var(--color-paper)" />
          {Array.from({ length: 24 }, (_, i) => <g key={i} transform={`rotate(${i * 15})`}><line y1={-298} y2={i % 6 ? -286 : -272} stroke="var(--color-ink)" strokeWidth={i % 6 ? 1.2 : 3} />{i % 3 === 0 && <text y={-246} textAnchor="middle" className="head tnum" fontSize={30} fill="var(--color-ink)">{i}</text>}</g>)}
          {DAY.map(([from, len, ring, color], i) => { const r = 214 - ring * 21, C = 2 * Math.PI * r; return <motion.circle key={i} r={r} fill="none" stroke={COLORS[color].hex} strokeWidth={14} strokeDasharray={`${len * C} ${C}`} transform={`rotate(${from * 360 - 90})`} initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: 0.3 + from * 0.9 }} />; })}
          <circle r={84} fill="var(--color-ground)" />
        </motion.svg>
      </div>
    </Room>
  );
}

/** Цена — это здание: добавляете этаж, и он опускается на место. */
function Grow() {
  const t = useT(), [n, set] = useState(2), [every, setEvery] = useState<Interval>("month");
  return (
    <Room id="clients" sign="Растите">
      <div className={clsx(wrap, "grid flex-1 gap-x-14 gap-y-8 pb-10 pt-6 lg:min-h-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:pb-[4dvh] lg:pt-0")}>
        <div className="flex min-w-0 flex-col justify-center gap-7 lg:gap-[3dvh]">
          <p className="max-w-[440px] text-[clamp(17px,1.4vw,21px)] leading-snug">{t("Платите за этажи. На каждом девять мест для ИИ, а люди в команде бесплатны.")}</p>
          <Floors n={n} set={set} />
          <Every every={every} set={setEvery} />
          <Price n={n} every={every} />
          <div><Link href="/register" className={buttonClass("ink", "lg")}>{t("Создать компанию")}</Link><p className="mt-4 max-w-[430px] text-ink-2">{t("Модели ИИ вы оплачиваете сами по своему ключу. Тариф можно отменить в любой день.")}</p></div>
        </div>
        <Tower floors={n} onPick={set} pickLabel={(x) => t("Взять этажей: {n}", { n: x })} className="max-lg:h-[110vw] lg:-mt-[31dvh] max-lg:max-h-[620px]" />
      </div>
    </Room>
  );
}

const KEYS = [["Claude", "sk-ant-", "4f2a"], ["OpenAI", "sk-proj-", "9c71"], ["Свой сервер", "https://", "/v1"]] as const;
/** Модель меняется в один щелчок, от ключа видны только края. */
function KeyRing() {
  const t = useT(), [n, set] = useState(0), [, head, tail] = KEYS[n];
  return (
    <div>
      {KEYS.map(([name], i) => (
        <button key={name} type="button" aria-pressed={i === n} onClick={() => set(i)} className="head flex w-full items-center gap-3 py-1 text-left text-[clamp(30px,2.6vw,44px)]">
          <span className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-ink">{i === n && <motion.i layoutId="model" transition={{ type: "spring", stiffness: 420, damping: 32 }} className="size-2.5 rounded-full bg-ink" />}</span>
          <span className={clsx("transition-opacity", i !== n && "opacity-65")}>{t(name)}</span>
        </button>
      ))}
      <p className="mt-4 flex h-11 items-center overflow-hidden whitespace-nowrap rounded-md bg-ink px-3.5 font-mono text-sm text-ground"><motion.span key={n} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }}>{head}{"•".repeat(10)}{tail}</motion.span></p>
    </div>
  );
}

/** Рычаг одобрения: его можно потянуть, но он вернётся. */
function Lock() {
  const t = useT(), [tries, pull] = useState(0);
  return (
    <button type="button" aria-label={t("Выключить одобрение")} onClick={() => pull((x) => x + 1)} className="block w-full text-left">
      <span className="flex h-[clamp(92px,8vw,124px)] w-[min(100%,250px)] items-center justify-end rounded-full bg-go p-2.5 shadow-[inset_0_4px_14px_#0006]">
        <motion.span key={tries} animate={tries ? { x: [0, -104, -96, 0] } : undefined} transition={{ duration: 0.75, times: [0, 0.35, 0.5, 1], ease: "easeInOut" }} className="grid aspect-square h-full place-items-center rounded-full bg-paper text-ink shadow-[0_6px_14px_#0007]"><LockKeyhole size={30} strokeWidth={1.8} /></motion.span>
      </span>
      <span role="status" className="head mt-4 block text-[30px]">{t(tries ? "Не выйдет" : "Включено")}</span>
    </button>
  );
}

const SPENT = 28;
/** Предел расходов: сдвинули ниже потраченного, и работа встала. */
function Limit() {
  const { t, lang } = useI18n(), [max, set] = useState(60), over = max <= SPENT;
  return (
    <div>
      <p className="sign text-[clamp(84px,8vw,132px)]">{money(max * 100, "USD", lang)}</p>
      <div className="relative mt-3 h-11">
        <div className="absolute inset-x-0 top-4 h-3 overflow-hidden rounded-full bg-line-2"><div className={clsx("h-full origin-left transition-[scale,background-color] duration-200", over ? "bg-stop" : "bg-go")} style={{ scale: `${Math.min(max, SPENT) / 100} 1` }} /></div>
        <input type="range" min={10} max={100} step={5} value={max} aria-label={t("Предел на месяц")} aria-valuetext={money(max * 100, "USD", lang)} onChange={(e) => set(+e.target.value)} className="peer absolute inset-0 w-full cursor-grab opacity-0 active:cursor-grabbing" />
        <i aria-hidden className="pointer-events-none absolute top-0 h-11 w-2.5 -translate-x-1/2 rounded-full bg-ink outline-offset-2 peer-focus-visible:outline-2 peer-focus-visible:outline-ink" style={{ left: `${max}%` }} />
      </div>
      <p role="status" className={clsx("head mt-3 text-[30px]", over && "text-stop")}>{over ? t("ИИ остановлен") : t("Потрачено {sum}", { sum: money(SPENT * 100, "USD", lang) })}</p>
    </div>
  );
}

const LOG = [["10:02", "Вы дали задачу"], ["10:04", "Марк написал письмо"], ["10:11", "Вы поправили цену"], ["10:12", "Вы одобрили"], ["10:12", "Письмо ушло"]] as const;
function Record() {
  const t = useT();
  return (
    <ol className="relative border-l-2 border-ink">
      {LOG.map(([at, text], i) => <motion.li key={text} initial={{ opacity: 0, x: -16 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.5 + i * 0.28, duration: 0.4, ease: soft }} className="relative flex gap-3 py-[clamp(5px,0.9dvh,10px)] pl-5"><i className="absolute -left-[6px] top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-ink" /><span className="tnum text-ink-2">{at}</span><b className="font-semibold">{t(text)}</b></motion.li>)}
    </ol>
  );
}

function Rules() {
  const t = useT();
  const list = [["Ваш ключ, ваша модель", "Подключите Claude, OpenAI, Gemini или другой сервис. Ключ хранится зашифрованным.", KeyRing], ["Клиенту без вас не пишет", "Любой ответ клиенту уходит только после вашего одобрения. Это нельзя выключить.", Lock], ["Не тратит лишнего", "Задайте предел на месяц: когда он закончится, ИИ остановится.", Limit], ["Всё записано", "Кто поставил задачу, кто одобрил и что изменилось, видно в журнале.", Record]] as const;
  return (
    <Room id="settings" sign="Управляйте" text="Правила задаёте вы: какая модель, сколько она тратит и что ей можно без вас.">
      <ul className={clsx(wrap, "grid flex-1 gap-x-8 gap-y-14 pb-12 pt-10 sm:grid-cols-2 lg:grid-cols-4 lg:pb-[6dvh] lg:pt-[6dvh]")}>
        {list.map(([a, b, Thing], i) => (
          <motion.li key={a} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.55, delay: i * 0.1, ease: soft }} className="flex min-w-0 flex-col gap-7 border-t-2 border-ink pt-6">
            <div className="flex-1"><Thing /></div>
            <div className="lg:min-h-[168px]"><h3 className="text-[clamp(36px,3vw,52px)] !leading-[0.92]">{t(a)}</h3><p className="mt-3 max-w-[420px] leading-snug text-ink-2">{t(b)}</p></div>
          </motion.li>
        ))}
      </ul>
    </Room>
  );
}

function Final({ demo }: { demo: boolean }) {
  const t = useT();
  return (
    <footer data-room="office" className="relative isolate flex min-h-dvh flex-col justify-between overflow-hidden bg-ground text-ink">
      <Still className="absolute inset-0 -z-20 size-full" />
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(rgb(23_16_13/.9),rgb(23_16_13/.55)_38%,rgb(23_16_13/.3)_60%,rgb(23_16_13/.92))]" />
      <h2 className={clsx(wrap, "sign pt-[7dvh] text-[clamp(84px,15.5vw,300px)] !leading-[0.8]")}>{t("Займите этаж")}</h2>
      <div className={clsx(wrap, "flex flex-wrap items-end justify-between gap-x-10 gap-y-6 pb-8 pt-16")}>
        <div><p className="max-w-[500px] text-[clamp(18px,1.6vw,24px)] leading-snug">{t("Назовите компанию, подключите модель и посадите за стол первого сотрудника.")}</p><div className="mt-7 flex flex-wrap gap-2.5"><Link href="/register" className={buttonClass("ink", "lg")}>{t("Создать компанию")}</Link>{demo && <DemoButton look="paper" />}</div></div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3"><nav aria-label={t("Документы сервиса")} className="flex gap-5 font-semibold [&_a]:underline-offset-4 hover:[&_a]:underline"><Link href="/security">{t("Безопасность")}</Link><Link href="/privacy">{t("Конфиденциальность")}</Link><Link href="/terms">{t("Условия")}</Link></nav><Logo size={30} /><LangSwitch /></div>
      </div>
    </footer>
  );
}
