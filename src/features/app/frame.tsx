"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, LogOut, Menu as Burger, Plus, UserRound, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { api } from "@/shared/api";
import { LANGS, useI18n } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { initials } from "@/ui/person";
import { Button, Field, IconButton, Input, Modal } from "@/ui/kit";
import { Logo, Mark } from "@/ui/logo";
import { roomIndex, roomOf, ROOMS, type RoomId } from "@/ui/rooms";
import { ComposerProvider, useComposer } from "../tasks/composer";
import { useAct, useMe, useOverview } from "./data";

/** Сколько решений ждут человека: число горит на окне офиса. */
function useWaiting() {
  const { data } = useOverview();
  return (data?.approvals.length ?? 0) + (data?.tasks.filter((x) => x.status === "review" && !x.parentId).length ?? 0);
}

/** Вечерний фасад: в пустых комнатах темно, под курсором зажигается свет и выезжает вывеска, открытая комната горит и сливается со страницей. */
function Facade() {
  const { t } = useI18n(), compose = useComposer(), here = roomOf(usePathname()), wait = useWaiting();
  return (
    <div className="flex h-full flex-col">
      <Link href="/app" data-room="office" aria-label={t("Офис")} className="grid h-[64px] shrink-0 place-items-center bg-ground text-ink"><Mark size={34} /></Link>
      <nav aria-label={t("Разделы")} className="flex min-h-0 flex-1 flex-col">
        {ROOMS.map(({ id, href, label, icon: Icon }) => {
          const n = id === "office" ? wait : 0;
          return (
            <Link key={id} href={href} data-room={id} aria-current={id === here ? "page" : undefined} className="group relative min-h-0 flex-1 outline-offset-[-4px] hover:z-10 focus-visible:z-10">
              <span className="absolute inset-y-0 left-0 flex w-full items-center overflow-hidden bg-[color-mix(in_oklab,var(--wall)_16%,#130c09)] text-[color-mix(in_oklab,#f6ecdd_80%,#130c09)] transition-[width,background-color,color] duration-[380ms] ease-out-soft group-hover:w-[330px] group-hover:bg-ground group-hover:text-ink group-focus-visible:w-[330px] group-focus-visible:bg-ground group-focus-visible:text-ink group-aria-[current]:!w-full group-aria-[current]:bg-ground group-aria-[current]:text-ink"><i aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-[color-mix(in_oklab,var(--wall)_82%,#fff)] group-aria-[current]:hidden" />
                <span className="relative flex w-[88px] shrink-0 flex-col items-center gap-1 text-xs font-medium leading-none"><Icon size={22} strokeWidth={1.7} /><span className="transition-opacity duration-200 group-hover:opacity-0 group-focus-visible:opacity-0 group-aria-[current]:!opacity-100 group-aria-[current]:font-bold">{t(label)}</span>{n > 0 && <b className="tnum absolute -top-1.5 right-4 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-xs font-bold text-ground">{n}</b>}</span>
                <span aria-hidden className="sign -translate-x-3 whitespace-nowrap text-[68px] opacity-0 transition-[opacity,transform] duration-300 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 group-aria-[current]:hidden">{t(label)}</span>
              </span>
            </Link>
          );
        })}
      </nav>
      <button type="button" data-room="office" title={t("Новая задача")} aria-label={t("Новая задача")} onClick={() => compose()} className="grid h-[64px] shrink-0 place-items-center bg-ink text-ground outline-offset-[-4px] transition-colors hover:bg-sun"><Plus size={28} strokeWidth={1.8} /></button>
      <div data-room="office" className="grid h-[56px] shrink-0 place-items-center bg-ground text-ink"><Account /></div>
    </div>
  );
}

function Account({ wide }: { wide?: boolean }) {
  const { t, lang, setLang } = useI18n();
  const { data: me } = useMe(), [open, setOpen] = useState(false);
  const item = "flex h-10 cursor-pointer items-center gap-2.5 rounded-sm px-3 font-semibold outline-none data-[highlighted]:bg-ground-2";
  return (
    <>
    <Menu.Root modal={false}>
      <Menu.Trigger className={clsx("flex min-w-0 shrink-0 items-center gap-2.5 text-left", wide ? "mx-2 h-12 flex-1 rounded-md px-2" : "rounded-full outline-offset-2")} title={me?.userName} aria-label={t("Меню аккаунта")}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-2 bg-ground-2 text-xs font-bold">{initials(me?.userName ?? "")}</span>
        {wide && <span className="min-w-0 flex-1 leading-tight"><b className="block truncate text-sm">{me?.userName}</b><span className="block truncate text-xs text-ink-3">{me?.orgName}</span></span>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content data-room="office" side={wide ? "top" : "right"} align="end" sideOffset={10} collisionPadding={12} className="z-[60] w-60 rounded-md border border-line-2 bg-paper p-1.5 text-ink shadow-[0_16px_40px_rgb(0_0_0/0.5)] motion-safe:animate-arrive">
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-ink-3">{me?.orgName}</p>
          <div className="mb-1.5 flex rounded-sm bg-ground p-1">
            {LANGS.map((l) => <button key={l.id} type="button" aria-pressed={lang === l.id} onClick={() => setLang(l.id)} className={clsx("h-8 flex-1 rounded-sm text-sm font-semibold", lang === l.id ? "bg-ground-2" : "text-ink-2")}>{l.short}</button>)}
          </div>
          {(me?.orgs.length ?? 0) > 1 && me!.orgs.filter((o) => o.id !== me!.orgId).map((o) => <Menu.Item key={o.id} className={item} onSelect={() => void api.post("/auth/switch", { orgId: o.id }).then(() => openFresh("/app"))}>{o.name}</Menu.Item>)}
          <Menu.Item asChild><Link href="/app/settings?s=me" className={item}><UserRound size={18} />{t("Мой аккаунт")}</Link></Menu.Item>
          {me && !me.demo && <Menu.Item className={item} onSelect={() => setOpen(true)}><Building2 size={18} />{t("Новая компания")}</Menu.Item>}
          <Menu.Item className={item} onSelect={() => void api.post("/auth/logout").finally(() => openFresh("/"))}><LogOut size={18} />{t("Выйти")}</Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
    <Modal open={open} onClose={() => setOpen(false)} title="Новая компания">{open && <NewCompany />}</Modal>
    </>
  );
}

/** Вторая компания того же человека: отдельный офис, свои люди, ключи и данные. */
function NewCompany() {
  const { t } = useI18n(), paid = useMe().data?.paid, [name, set] = useState("");
  const make = useAct(() => api.post("/org", { company: name.trim() }), () => openFresh("/app"));
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); make.mutate(); }}><p className="text-ink-2">{t("Отдельный офис со своими людьми, ключами и данными. Переключаться можно в этом меню.")}{paid && ` ${t("Тариф у каждой компании свой.")}`}</p><Field label="Название компании">{(p) => <Input {...p} required autoFocus maxLength={80} value={name} onChange={(e) => set(e.target.value)} />}</Field><div className="flex justify-end"><Button type="submit" busy={make.isPending}>{t("Создать компанию")}</Button></div></form>;
}

/** На телефоне фасад открывается во весь экран: девять окон с вывесками. */
function TopBar({ room }: { room: RoomId }) {
  const { t } = useI18n();
  const compose = useComposer(), path = usePathname(), wait = useWaiting();
  // меню открыто только для той страницы, где его открыли: переход закрывает его сам
  const [at, setAt] = useState<string | null>(null);
  return (
    <header data-room={room} className="sticky top-0 z-30 flex h-14 items-center gap-1 bg-ground px-2 text-ink lg:hidden">
      <Dialog.Root open={at === path} onOpenChange={(v) => setAt(v ? path : null)}>
        <Dialog.Trigger asChild><IconButton label="Меню"><Burger size={24} /></IconButton></Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Content aria-describedby={undefined} data-room="office" className="fixed inset-0 z-50 flex flex-col bg-ground text-ink">
            <Dialog.Title className="sr-only">{t("Меню")}</Dialog.Title>
            <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2"><Logo size={28} /><Dialog.Close asChild><IconButton label="Закрыть"><X size={24} /></IconButton></Dialog.Close></div>
            <nav aria-label={t("Разделы")} className="flex min-h-0 flex-1 flex-col">
              {ROOMS.map(({ id, href, label }, i) => (
                <Link key={id} href={href} data-room={id} aria-current={id === room ? "page" : undefined} className="flex min-h-0 flex-1 items-center justify-between bg-ground px-4 text-ink motion-safe:animate-[unfold_.45s_var(--ease-out-soft)_both]" style={{ animationDelay: `${i * 28}ms` }}>
                  <span className="sign text-[min(9.4dvh,72px)]">{t(label)}</span>{id === "office" && wait > 0 && <b className="tnum grid h-7 min-w-7 place-items-center rounded-full bg-sun px-2 text-sm text-ground">{wait}</b>}{id === room && id !== "office" && <i className="size-3 rounded-full bg-ink" />}
                </Link>
              ))}
            </nav>
            <div className="flex h-16 shrink-0 items-center"><Account wide /></div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Link href="/app"><Logo size={26} /></Link>
      <Button size="sm" className="ml-auto mr-1" onClick={() => compose()}><Plus size={18} />{t("Задача")}</Button>
    </header>
  );
}

/** Стены: прежняя остаётся сзади, новая раскрывается из своего окна на фасаде. */
function Walls({ room }: { room: RoomId }) {
  const [now, setNow] = useState(room), [was, setWas] = useState<RoomId | null>(null);
  if (room !== now) { setWas(now); setNow(room); }
  const cell = "(100dvh - 184px) / 9", i = roomIndex(now);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 lg:left-[88px]">
      {was && <div data-room={was} className="wall absolute inset-0 bg-ground" />}
      <div key={now} data-room={now} className={clsx("wall absolute inset-0 bg-ground", was && "motion-safe:animate-[door_.72s_cubic-bezier(.7,0,.15,1)_both]")} style={{ "--t": `calc(64px + ${cell} * ${i})`, "--b": `calc(120px + ${cell} * ${8 - i})` } as React.CSSProperties} />
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const room = roomOf(usePathname());
  useEffect(() => {
    // вернулись после оплаты: номер платежа в адресе больше не нужен
    if (new URLSearchParams(location.search).has("paid")) window.history.replaceState(null, "", location.pathname);
    // отметка «в сети» для людей
    const beat = () => document.visibilityState === "visible" && void api.post("/me/presence", {}).catch(() => {});
    beat();
    const id = setInterval(beat, 45_000);
    return () => clearInterval(id);
  }, []);
  return (
    <div data-room={room} className="text-ink lg:pl-[88px]">
      <Walls room={room} />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[88px] lg:block"><Facade /></aside>
      <TopBar room={room} />
      {/* офис занимает всё окно, остальные комнаты идут с полями */}
      <main key={room} className={clsx("relative z-[1] motion-safe:animate-[arrive_.55s_.26s_var(--ease-out-soft)_both]", room === "office" ? "min-w-0" : "mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-[2200px] flex-col px-4 pb-10 pt-3 sm:px-6 lg:min-h-dvh lg:px-10 lg:pt-9")}>{children}</main>
    </div>
  );
}
export const Frame = ({ children }: { children: React.ReactNode }) => <ComposerProvider><Shell>{children}</Shell></ComposerProvider>;
