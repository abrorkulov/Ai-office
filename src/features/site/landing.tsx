"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Building2, Check, ChevronDown, Globe2, KeyRound, Layers, Lock, MessageCircle, ScrollText, ShieldCheck, Sparkles, Users } from "lucide-react";
import clsx from "clsx";
import { LangSwitch, useT } from "@/shared/i18n";
import { buttonClass } from "@/ui/button-class";
import { DemoButton } from "./actions";
import { Logo } from "./logo";

const ease = [0.2, 0.7, 0.2, 1] as const;
/** Появление при прокрутке: один раз, мягко снизу. */
function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const still = useReducedMotion();
  return (
    <motion.div className={className} initial={still ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.6, delay, ease }}>
      {children}
    </motion.div>
  );
}

/** Скриншот настоящего приложения в рамке окна. */
function Shot({ src, alt, priority }: { src: string; alt: string; priority?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl bg-panel shadow-[0_0_0_1px_rgb(10_10_11/0.08),0_40px_100px_-40px_rgb(10_10_11/0.45)]">
      <div className="flex h-8 items-center gap-1.5 border-b border-line bg-page px-3" aria-hidden>
        <i className="size-2.5 rounded-full bg-line-2" /><i className="size-2.5 rounded-full bg-line-2" /><i className="size-2.5 rounded-full bg-line-2" />
        <span className="mx-auto rounded bg-panel px-10 py-0.5 font-mono text-[10.5px] text-ink-3 ring-1 ring-line">shtat.app</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={2400} height={1500} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} className="block w-full" />
    </div>
  );
}

// ───── Герой: офис и живые события поверх него ─────

function HeroStage() {
  const t = useT();
  const still = useReducedMotion();
  const cards = [
    { pos: "left-[3%] top-[14%]", d: 0.9, body: (
      <><p className="text-[11px] text-ink-3">{t("Вера просит разрешения")}</p><p className="mt-0.5 text-[12.5px] font-medium">{t("Письмо клиенту: следующий шаг")}</p><span className="mt-2 inline-flex h-6 items-center gap-1 rounded bg-ink px-2 text-[11px] font-medium text-white"><Check size={11} />{t("Одобрить")}</span></>
    ) },
    { pos: "right-[4%] top-[8%]", d: 1.3, body: (
      <div className="flex items-center gap-2.5"><span className="grid size-7 place-items-center rounded-full bg-ok-soft text-ok"><Check size={14} /></span><div><p className="text-[11px] text-ink-3">{t("Задача готова")}</p><p className="text-[12.5px] font-medium">{t("Сравнение тарифов конкурентов")}</p></div></div>
    ) },
    { pos: "right-[7%] bottom-[12%]", d: 1.7, body: (
      <div className="flex items-start gap-2.5"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e8f2fd] text-[#2481cc]"><MessageCircle size={14} /></span><div><p className="text-[11px] text-ink-3">Telegram · {t("Анна")}</p><p className="text-[12.5px] font-medium">{t("Можно оплатить сразу за год?")}</p></div></div>
    ) },
    { pos: "left-[8%] bottom-[10%]", d: 2.1, body: (
      <div className="flex items-center gap-2.5"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-ok" /></span><p className="text-[12.5px]"><b className="font-medium">{t("Илья")}</b> <span className="text-ink-3">{t("в фокусе · спринт 14")}</span></p></div>
    ) },
  ];
  return (
    <div className="relative mx-auto mt-14 max-w-[1120px]">
      <motion.div initial={still ? false : { opacity: 0, y: 40, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 1, delay: 0.35, ease }}>
        <div className="relative overflow-hidden rounded-2xl bg-[#f4f4f1] shadow-[0_0_0_1px_rgb(10_10_11/0.06),0_50px_120px_-50px_rgb(10_10_11/0.5)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/office/map-floor1.webp" alt={t("3D-офис компании: кабинеты сотрудников")} width={1920} height={1080} fetchPriority="high" className="block w-full" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#f4f4f1]/40 via-transparent to-transparent" />
        </div>
      </motion.div>
      {cards.map((c, i) => (
        <motion.div key={i} className={clsx("absolute hidden w-60 rounded-xl border border-line bg-panel/95 p-3 shadow-[0_18px_50px_-18px_rgb(10_10_11/0.35)] backdrop-blur sm:block", c.pos)}
          initial={still ? false : { opacity: 0, y: 14, scale: 0.96 }} animate={still ? undefined : { opacity: 1, y: [0, -6, 0], scale: 1 }}
          transition={{ opacity: { delay: c.d, duration: 0.5 }, scale: { delay: c.d, duration: 0.5 }, y: { delay: c.d + 0.5, duration: 5 + i, repeat: Infinity, ease: "easeInOut" } }}>
          {c.body}
        </motion.div>
      ))}
    </div>
  );
}

// ───── Вкладки с настоящими экранами, листаются сами ─────

const TOUR = [
  { id: "today", label: "Сегодня", title: "Утро начинается с одного экрана", text: "Что ждёт вашего решения, что сдали на проверку, кто в сети и сколько денег в сделках. Одобрить можно прямо из списка.", shot: "/office/shots/today.webp" },
  { id: "lead", label: "Руководитель", title: "Одна задача — и вся команда при деле", text: "Руководитель смотрит, кто свободен, делит задачу на части, раздаёт и собирает общий итог. Вы видите, кому что поручено и сколько готово.", shot: "/office/shots/ceo.webp" },
  { id: "dev", label: "Разработка", title: "Спринты для тех, кто пишет код", text: "Бэклог, ошибки и функции, оценка в очках, график сгорания. Разработчик сам входит по ссылке команды и получает стол.", shot: "/office/shots/dev.webp" },
  { id: "control", label: "Решения", title: "Ничего не меняется без вашего «да»", text: "Новый клиент, сделка, задача или сообщение клиенту — сначала вопрос вам. Отклоните с комментарием, и сотрудник учтёт его.", shot: "/office/shots/approvals.webp" },
  { id: "usage", label: "Расходы", title: "Сколько стоит каждая работа", text: "Свои ключи Claude, OpenAI и совместимых сервисов. Расход по сотрудникам, моделям и дням, без наценки сверху.", shot: "/office/shots/usage.webp" },
] as const;

function Tour() {
  const t = useT();
  const still = useReducedMotion();
  const [at, setAt] = useState(0), [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || still) return;
    const id = setTimeout(() => setAt((i) => (i + 1) % TOUR.length), 7000);
    return () => clearTimeout(id);
  }, [at, paused, still]);
  const cur = TOUR[at];
  return (
    <div onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div role="tablist" aria-label={t("Разделы продукта")} className="mx-auto flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line bg-page p-1 sm:w-fit">
        {TOUR.map((x, i) => (
          <button key={x.id} role="tab" type="button" aria-selected={i === at} onClick={() => setAt(i)} className={clsx("relative h-9 shrink-0 overflow-hidden rounded-lg px-4 text-[13.5px] font-medium transition-colors", i === at ? "bg-panel text-ink shadow-sm ring-1 ring-line" : "text-ink-3 hover:text-ink")}>
            {t(x.label)}
            {i === at && !paused && !still && <motion.span key={at} className="absolute inset-x-3 bottom-1 h-px origin-left bg-signal" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 7, ease: "linear" }} />}
          </button>
        ))}
      </div>
      <div className="mt-10 grid items-center gap-10 lg:grid-cols-[360px_1fr]">
        <AnimatePresence mode="wait">
          <motion.div key={cur.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.35, ease }}>
            <p className="font-mono text-[11.5px] tracking-[0.12em] text-signal uppercase">{String(at + 1).padStart(2, "0")} / {String(TOUR.length).padStart(2, "0")}</p>
            <h3 className="mt-3 text-[30px] font-semibold leading-[1.1] tracking-[-0.03em]">{t(cur.title)}</h3>
            <p className="mt-4 text-[15.5px] leading-relaxed text-ink-2">{t(cur.text)}</p>
          </motion.div>
        </AnimatePresence>
        <div className="relative">
          <AnimatePresence mode="wait">
            <motion.div key={cur.id} initial={{ opacity: 0, y: 16, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.99 }} transition={{ duration: 0.45, ease }}>
              <Shot src={cur.shot} alt={t(cur.title)} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

// ───── Переписка с клиентом: сообщение → черновик → одобрение → отправлено ─────

function ChatDemo() {
  const t = useT();
  const still = useReducedMotion();
  const [step, setStep] = useState(still ? 4 : 0);
  useEffect(() => {
    if (still) return;
    const id = setTimeout(() => setStep((s) => (s + 1) % 6), step === 5 ? 2600 : 1500);
    return () => clearTimeout(id);
  }, [step, still]);
  const show = (n: number) => step >= n;
  return (
    <div className="rounded-2xl border border-line bg-panel p-5 shadow-[0_30px_80px_-40px_rgb(10_10_11/0.35)]">
      <div className="flex items-center gap-2.5 border-b border-line pb-3">
        <span className="grid size-8 place-items-center rounded-full bg-[#e8f2fd] text-[13px] font-semibold text-[#2481cc]">А</span>
        <div><p className="text-[13.5px] font-medium">{t("Анна Котова")}</p><p className="text-[11.5px] text-ink-3">Telegram</p></div>
      </div>
      <div className="flex min-h-[230px] flex-col gap-2.5 pt-4">
        <AnimatePresence>
          {show(1) && <motion.p key="in" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-[80%] self-start rounded-2xl rounded-bl-md border border-line bg-page px-3.5 py-2 text-[13px]">{t("Здравствуйте! Можно оплатить сразу за год? Есть скидка?")}</motion.p>}
          {show(2) && (
            <motion.div key="draft" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={clsx("max-w-[85%] self-end rounded-2xl rounded-br-md px-3.5 py-2 text-[13px] transition-colors duration-500", show(4) ? "bg-ink text-white" : "border border-dashed border-warn/60 bg-warn-soft text-ink")}>
              {t("Да, при оплате за год скидка 15%. Пришлите реквизиты — подготовим счёт.")}
              <span className={clsx("mt-1 flex items-center gap-1 text-[11px]", show(4) ? "text-white/60" : "text-warn")}>{show(4) ? <><Check size={11} />{t("отправлено")}</> : t("черновик Тимура ждёт одобрения")}</span>
            </motion.div>
          )}
          {show(3) && !show(4) && (
            <motion.div key="ask" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="mt-1 flex items-center justify-between gap-3 self-stretch rounded-lg border border-line bg-page px-3 py-2">
              <span className="text-[12px] text-ink-2">{t("Ответ сверен с базой знаний «Тарифы и скидки»")}</span>
              <span className="inline-flex h-7 items-center gap-1 rounded-md bg-ink px-2.5 text-[12px] font-medium text-white"><Check size={12} />{t("Одобрить")}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ───── Этажи растут вместе с компанией ─────

function FloorStack() {
  const t = useT();
  const still = useReducedMotion();
  const floors = [
    { n: 4, title: "ИИ-отдел", note: "20 кабинетов" },
    { n: 3, title: "Разработка", note: "24 стола" },
    { n: 2, title: "Разработка", note: "24 стола" },
    { n: 1, title: "ИИ-отдел", note: "20 кабинетов" },
  ];
  return (
    <div className="mx-auto w-full max-w-sm" aria-hidden>
      {floors.map((f, i) => (
        <motion.div key={f.n} initial={still ? false : { opacity: 0, y: -24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (floors.length - 1 - i) * 0.18, duration: 0.5, ease }}
          className={clsx("-mt-px flex items-center justify-between border border-white/12 px-4 py-3.5", i === 0 ? "rounded-t-lg border-dashed bg-white/[0.03]" : "bg-white/[0.06]", i === floors.length - 1 && "rounded-b-lg")}>
          <span className="flex items-center gap-3"><b className="font-mono text-[12px] text-white/45">{f.n}F</b><span className="text-[13.5px] font-medium text-white">{t(f.title)}</span></span>
          <span className="text-[12px] text-white/45">{i === 0 ? t("+ новый этаж") : t(f.note)}</span>
        </motion.div>
      ))}
    </div>
  );
}

const FAQ = [
  ["Нужны ли свои ключи моделей?", "Да, если хотите, чтобы сотрудники думали сами. Подключите Claude, OpenAI или совместимый сервис — оплата идёт напрямую провайдеру. Без ключа можно посмотреть продукт в пробной компании."],
  ["Может ли сотрудник что-то сделать без меня?", "Только то, что вы разрешили. Любое изменение данных проходит через одобрение, а сообщения клиентам — всегда, даже у самостоятельных сотрудников."],
  ["Где хранятся данные?", "В вашей базе Postgres (Neon или Railway). Данные компаний разделены на уровне базы, ключи моделей и токены ботов хранятся зашифрованными."],
  ["Сколько людей и сотрудников поместится?", "На старте два этажа: 20 кабинетов и 24 стола. Новые этажи добавляются одной кнопкой — до десяти."],
  ["На каких языках работает интерфейс?", "На узбекском, русском и английском. Язык переключается в любой момент."],
] as const;

function Faq() {
  const t = useT();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-line border-y border-line">
      {FAQ.map(([q, a], i) => (
        <div key={q}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-6 py-5 text-left text-[16px] font-medium">
            {t(q)}<ChevronDown size={18} className={clsx("shrink-0 text-ink-3 transition-transform duration-300", open === i && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
                <p className="max-w-2xl pb-5 text-[15px] leading-relaxed text-ink-2">{t(a)}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}

export function Landing({ demo }: { demo: boolean }) {
  const t = useT();
  const still = useReducedMotion();
  const words = t("Вся компания в одном живом офисе").split(" ");
  return (
    <div className="overflow-x-clip bg-panel">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-panel/80 backdrop-blur-xl">
        <div className="mx-auto flex h-15 max-w-[1200px] items-center gap-6 px-5 sm:px-8">
          <Link href="/" aria-label={t("Штат, на главную")}><Logo /></Link>
          <nav className="hidden items-center gap-6 text-[13.5px] text-ink-2 md:flex">
            <a href="#product" className="hover:text-ink">{t("Продукт")}</a>
            <a href="#clients" className="hover:text-ink">{t("Клиенты")}</a>
            <a href="#office" className="hover:text-ink">{t("Офис")}</a>
            <a href="#security" className="hover:text-ink">{t("Безопасность")}</a>
            <a href="#faq" className="hover:text-ink">{t("Вопросы")}</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LangSwitch className="hidden sm:flex" />
            <Link href="/login" className={buttonClass("ghost", "md")}>{t("Войти")}</Link>
            <Link href="/register" className={buttonClass("primary", "md")}>{t("Начать")}</Link>
          </div>
        </div>
      </header>

      <main>
        {/* Герой */}
        <section className="relative px-5 pt-16 pb-24 sm:px-8 sm:pt-24">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[620px] bg-[radial-gradient(60%_55%_at_50%_0%,rgb(255_91_31/0.10),transparent_70%)]" />
          <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,rgb(10_10_11/0.045)_1px,transparent_1px),linear-gradient(to_bottom,rgb(10_10_11/0.045)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(70%_60%_at_50%_10%,black,transparent)]" />
          <div className="relative mx-auto max-w-[920px] text-center">
            <motion.p initial={still ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="mx-auto inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1 text-[12.5px] text-ink-2 shadow-sm">
              <span className="size-1.5 rounded-full bg-signal" />{t("CRM, задачи, команда и офис — вместе")}
            </motion.p>
            <h1 className="mt-6 text-[clamp(38px,6.4vw,76px)] font-semibold leading-[1.02] tracking-[-0.05em]">
              {words.map((w, i) => (
                <motion.span key={`${w}${i}`} className="inline-block" initial={still ? false : { opacity: 0, y: 24, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.08 + i * 0.07, duration: 0.6, ease }}>
                  {w}{i < words.length - 1 ? " " : ""}
                </motion.span>
              ))}
            </h1>
            <motion.p initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.6, ease }} className="mx-auto mt-6 max-w-[640px] text-[clamp(16px,1.6vw,19px)] leading-relaxed text-ink-2">
              {t("Клиенты, сделки, задачи и разработка на одной площадке. Цифровые сотрудники берут рутину на себя, а решения остаются за вами.")}
            </motion.p>
            <motion.div initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.6, ease }} className="mt-9 flex flex-wrap items-start justify-center gap-3">
              <Link href="/register" className={buttonClass("primary", "lg", "group")}>{t("Создать компанию")}<ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></Link>
              {demo && <DemoButton size="lg" />}
            </motion.div>
            <p className="mt-4 text-[13px] text-ink-3">{t("Бесплатно на старте. Свои модели и ключи — когда будете готовы.")}</p>
          </div>
          <HeroStage />
        </section>

        {/* Факты */}
        <section className="border-y border-line bg-page px-5 sm:px-8">
          <div className="mx-auto grid max-w-[1200px] grid-cols-2 divide-line lg:grid-cols-4 lg:divide-x">
            {[
              [Globe2, "3 языка", "узбекский, русский, английский"],
              [Layers, "до 10 этажей", "офис растёт вместе с командой"],
              [ShieldCheck, "изоляция данных", "на уровне базы, а не только кода"],
              [Check, "каждое действие", "проходит через ваше одобрение"],
            ].map(([Icon, a, b], i) => {
              const I = Icon as typeof Globe2;
              return (
                <Reveal key={i} delay={i * 0.08} className="px-2 py-8 sm:px-6">
                  <I size={18} className="text-signal" />
                  <p className="mt-3 text-[20px] font-semibold tracking-[-0.02em]">{t(a as string)}</p>
                  <p className="mt-1 text-[13.5px] text-ink-3">{t(b as string)}</p>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* Продукт */}
        <section id="product" className="scroll-mt-16 px-5 py-28 sm:px-8">
          <div className="mx-auto max-w-[1200px]">
            <Reveal className="mx-auto max-w-[720px] text-center">
              <h2 className="text-[clamp(30px,4vw,48px)] font-semibold leading-[1.05] tracking-[-0.04em]">{t("Всё, чем живёт компания, на своих местах")}</h2>
              <p className="mt-4 text-[17px] leading-relaxed text-ink-2">{t("Не набор вкладок, а рабочее место: каждый раздел знает про остальные.")}</p>
            </Reveal>
            <Reveal delay={0.1} className="mt-12"><Tour /></Reveal>
          </div>
        </section>

        {/* Как это работает */}
        <section className="border-t border-line bg-page px-5 py-24 sm:px-8">
          <div className="mx-auto max-w-[1200px]">
            <Reveal><h2 className="max-w-xl text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.08] tracking-[-0.035em]">{t("Три шага до работающего офиса")}</h2></Reveal>
            <div className="mt-12 grid gap-4 md:grid-cols-3">
              {[
                [Building2, "Создайте компанию", "Название, ваш аккаунт — и пустой офис на два этажа готов."],
                [Users, "Соберите команду", "Наймите цифровых сотрудников под задачи и пригласите людей по ссылке."],
                [Sparkles, "Управляйте результатом", "Ставьте задачи, одобряйте действия, смотрите отчёты и расходы."],
              ].map(([Icon, a, b], i) => {
                const I = Icon as typeof Globe2;
                return (
                  <Reveal key={i} delay={i * 0.12} className="group relative rounded-2xl border border-line bg-panel p-7 transition-shadow hover:shadow-[0_20px_50px_-30px_rgb(10_10_11/0.4)]">
                    <span className="font-mono text-[12px] text-ink-3">0{i + 1}</span>
                    <I size={22} className="mt-6 text-ink transition-transform duration-300 group-hover:-translate-y-0.5" />
                    <h3 className="mt-4 text-[19px] font-semibold tracking-[-0.02em]">{t(a as string)}</h3>
                    <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">{t(b as string)}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Клиенты и мессенджеры */}
        <section id="clients" className="scroll-mt-16 px-5 py-28 sm:px-8">
          <div className="mx-auto grid max-w-[1200px] items-center gap-14 lg:grid-cols-2">
            <Reveal>
              <p className="font-mono text-[11.5px] tracking-[0.12em] text-signal uppercase">{t("Клиенты")}</p>
              <h2 className="mt-3 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.08] tracking-[-0.035em]">{t("Клиент пишет в Telegram — ответ готов через минуту")}</h2>
              <p className="mt-5 text-[16px] leading-relaxed text-ink-2">{t("Сотрудник поддержки сверяется с базой знаний и готовит ответ. Вы читаете, правите при необходимости и отправляете. Переписка одной кнопкой превращается в карточку клиента.")}</p>
              <ul className="mt-7 space-y-3 text-[14.5px]">
                {["Воронка сделок с перетаскиванием", "База знаний: прайсы, регламенты, ответы", "Выгрузка клиентов и сделок в Excel"].map((x) => (
                  <li key={x} className="flex items-center gap-2.5"><span className="grid size-5 place-items-center rounded-full bg-ink text-white"><Check size={12} /></span>{t(x)}</li>
                ))}
              </ul>
            </Reveal>
            <Reveal delay={0.15}><ChatDemo /></Reveal>
          </div>
        </section>

        {/* Офис */}
        <section id="office" className="relative scroll-mt-16 overflow-hidden bg-[#0b0b0d] px-5 py-28 text-white sm:px-8">
          <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-signal/20 blur-[140px]" />
          <div className="relative mx-auto max-w-[1200px]">
            <div className="grid items-center gap-14 lg:grid-cols-[1fr_420px]">
              <Reveal>
                <p className="font-mono text-[11.5px] tracking-[0.12em] text-signal uppercase">{t("Офис")}</p>
                <h2 className="mt-3 text-[clamp(30px,4vw,50px)] font-semibold leading-[1.04] tracking-[-0.04em]">{t("Зайдите в кабинет и посмотрите глазами сотрудника")}</h2>
                <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-white/65">{t("Офис живой: кто работает, кто ждёт решения, кто на созвоне. Нажмите на человека, чтобы написать ему, или сядьте за его стол — на мониторе видно, чем он занят.")}</p>
                <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-white/65">{t("Команда выросла — добавьте этаж. Кабинеты для цифровых сотрудников или открытое пространство для людей, до десяти этажей.")}</p>
              </Reveal>
              <Reveal delay={0.15}><FloorStack /></Reveal>
            </div>
            <Reveal delay={0.1} className="mt-16">
              <div className="overflow-hidden rounded-2xl ring-1 ring-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/office/shots/office.webp" alt={t("Кабинет сотрудника в 3D-офисе")} width={2400} height={1500} loading="lazy" className="block w-full" />
              </div>
            </Reveal>
          </div>
        </section>

        {/* Безопасность */}
        <section id="security" className="scroll-mt-16 px-5 py-28 sm:px-8">
          <div className="mx-auto max-w-[1200px]">
            <Reveal className="max-w-2xl">
              <p className="font-mono text-[11.5px] tracking-[0.12em] text-signal uppercase">{t("Безопасность")}</p>
              <h2 className="mt-3 text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.08] tracking-[-0.035em]">{t("Данные компаний не смешиваются")}</h2>
            </Reveal>
            <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
              {[
                [Layers, "Изоляция в базе", "Политики строк Postgres: забытый фильтр в коде не покажет чужие данные."],
                [KeyRound, "Ключи зашифрованы", "Ключи моделей и токены ботов хранятся в AES-256-GCM, ключ свой у каждой компании."],
                [Lock, "Двухфакторный вход", "Коды из приложения и одноразовые резервные коды для владельцев и команды."],
                [ShieldCheck, "Одобрение действий", "Сообщения клиентам уходят только после человека — без исключений."],
                [ScrollText, "Журнал аудита", "Кто что сделал и когда. Записи нельзя изменить или удалить из приложения."],
                [Globe2, "Защита ссылок", "Сотрудник открывает только ссылки, которые дал человек: подсказки со страниц не уведут данные."],
              ].map(([Icon, a, b], i) => {
                const I = Icon as typeof Globe2;
                return (
                  <Reveal key={i} delay={(i % 3) * 0.08} className="bg-panel p-7">
                    <I size={20} className="text-ink" />
                    <h3 className="mt-4 text-[16px] font-semibold">{t(a as string)}</h3>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{t(b as string)}</p>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* Вопросы */}
        <section id="faq" className="scroll-mt-16 border-t border-line bg-page px-5 py-28 sm:px-8">
          <div className="mx-auto grid max-w-[1200px] gap-12 lg:grid-cols-[360px_1fr]">
            <Reveal><h2 className="text-[clamp(28px,3.4vw,42px)] font-semibold leading-[1.08] tracking-[-0.035em]">{t("Частые вопросы")}</h2></Reveal>
            <Reveal delay={0.1}><Faq /></Reveal>
          </div>
        </section>

        {/* Призыв */}
        <section className="px-5 py-24 sm:px-8">
          <Reveal className="relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl bg-ink px-8 py-16 text-center text-white sm:px-16">
            <div aria-hidden className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-[700px] -translate-x-1/2 rounded-full bg-signal/30 blur-[120px]" />
            <h2 className="relative text-[clamp(28px,4vw,48px)] font-semibold leading-[1.05] tracking-[-0.04em]">{t("Откройте свой офис сегодня")}</h2>
            <p className="relative mx-auto mt-4 max-w-lg text-[16px] text-white/65">{t("Пять минут на настройку. Первый сотрудник выйдет на работу сразу после.")}</p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/register" className={buttonClass("plain", "lg", "group border-transparent")}>{t("Создать компанию")}<ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></Link>
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-6 text-[13px] text-ink-3">
          <Logo />
          <span>© 2026 {t("Штат")}</span>
          <span className="hidden sm:inline">{t("Люди: Microsoft Rocketbox (MIT). Мебель и материалы: Poly Haven (CC0).")}</span>
          <LangSwitch className="ml-auto" />
        </div>
      </footer>
    </div>
  );
}
