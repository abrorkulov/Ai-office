"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeftRight, Building2, LogOut, Menu as Burger, PanelLeftClose, PanelLeftOpen, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { api } from "@/shared/api";
import { LANGS, useI18n } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { initials } from "@/ui/person";
import { Button, buttonClass, Field, IconButton, Input, Modal } from "@/ui/kit";
import { Logo, Mark } from "@/ui/logo";
import { ADMIN, roomOf, ROOMS, type RoomId } from "@/ui/rooms";
import { ComposerProvider, useComposer } from "../tasks/composer";
import { useAct, useEnter, useMe, useOverview } from "./data";

/** Сколько решений ждут человека: число горит у офиса. */
function useWaiting() {
  const { data } = useOverview();
  return (data?.approvals.length ?? 0) + (data?.tasks.filter((x) => x.status === "review" && !x.parentId).length ?? 0);
}

const GROUPS: RoomId[][] = [["office", "tasks", "team", "docs", "summary"], ["messages", "clients", "deals"], ["settings"]];
const KEY = "shtat-side";
const changed = new Set<() => void>();
const watch = (fn: () => void) => { changed.add(fn); addEventListener("storage", fn); return () => { changed.delete(fn); removeEventListener("storage", fn); }; };
const stored = () => { try { return localStorage.getItem(KEY) === "narrow"; } catch { return false; } };
/** Свёрнута ли панель: выбор помнит браузер, если ему это разрешено. */
function useNarrow() {
  const narrow = useSyncExternalStore(watch, stored, () => false);
  return [narrow, () => { try { localStorage.setItem(KEY, narrow ? "wide" : "narrow"); } catch { return; } changed.forEach((f) => f()); }] as const;
}

/** Разделы списком. Открытый раздел светится цветом своей комнаты и переходит в страницу без шва. */
function Rooms({ here, narrow, big }: { here: RoomId; narrow?: boolean; /** Крупные строки для телефона. */ big?: boolean }) {
  const { t } = useI18n(), wait = useWaiting();
  return (
    <nav aria-label={t("Разделы")} className={clsx("no-bar flex min-h-0 flex-1 flex-col overflow-y-auto", big ? "gap-1 px-3 py-2" : "pl-2.5 pt-3")}>
      {GROUPS.map((ids) => (
        <ul key={ids[0]} className={clsx("space-y-0.5 [&+ul]:mt-3 [&+ul]:border-t [&+ul]:border-line [&+ul]:pt-3", !big && "last:mb-3 last:mt-auto")}>
          {ROOMS.filter((r) => ids.includes(r.id)).map(({ id, href, label, icon: Icon }) => {
            const n = id === "office" ? wait : 0, on = id === here;
            return (
              <li key={id}>
                <Link href={href} data-room={on ? id : "office"} aria-current={on ? "page" : undefined} title={narrow ? t(label) : undefined} aria-label={narrow ? t(label) : undefined} className={clsx("relative flex items-center gap-3 font-semibold transition-colors outline-offset-[-2px]", big ? "h-12 rounded-md px-3 text-[17px]" : "h-10 rounded-l-md pl-3 pr-3.5 text-[15px]", on ? "bg-ground text-ink" : "text-ink-2 hover:bg-ink/7 hover:text-ink")}>
                  <Icon size={big ? 21 : 19} strokeWidth={1.8} className="shrink-0" />
                  {!narrow && <span className="min-w-0 truncate">{t(label)}</span>}
                  {n > 0 && <b title={t("Ждёт вашего решения")} className={clsx("tnum grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1.5 text-xs font-bold text-[#17100d]", narrow ? "absolute right-1.5 top-0.5 !h-4 !min-w-4 !px-1 text-[11px]" : "ml-auto")}>{n}</b>}
                </Link>
              </li>
            );
          })}
        </ul>
      ))}
    </nav>
  );
}

function Side({ here, narrow, flip }: { here: RoomId; narrow: boolean; flip: () => void }) {
  const { t } = useI18n(), compose = useComposer(), Flip = narrow ? PanelLeftOpen : PanelLeftClose;
  return (
    <div data-room="office" className="flex h-full flex-col border-r border-line bg-[#100a08] text-ink">
      <div className={clsx("flex h-16 shrink-0 items-center", narrow ? "justify-center" : "justify-between pl-5 pr-2.5")}>
        <Link href="/app" aria-label={t("Офис")}>{narrow ? <Mark size={30} /> : <Logo size={28} />}</Link>
        {!narrow && <IconButton label="Свернуть панель" onClick={flip}><Flip size={18} /></IconButton>}
      </div>
      <div className={narrow ? "px-3" : "px-4"}><button type="button" title={t("Новая задача")} aria-label={t("Новая задача")} onClick={() => compose()} className={buttonClass("ink", "md", clsx("w-full !h-10 text-[15px]", narrow && "!px-0"))}><Plus size={19} />{!narrow && t("Новая задача")}</button></div>
      <Rooms here={here} narrow={narrow} />
      {narrow && <div className="grid h-12 shrink-0 place-items-center"><IconButton label="Развернуть панель" onClick={flip}><Flip size={18} /></IconButton></div>}
      <div className={clsx("flex h-16 shrink-0 items-center border-t border-line", narrow && "justify-center")}><Account wide={!narrow} /></div>
    </div>
  );
}

function Account({ wide }: { wide?: boolean }) {
  const { t, lang, setLang } = useI18n();
  const { data: me } = useMe(), enter = useEnter(), [open, setOpen] = useState(false);
  const item = "flex h-10 cursor-pointer items-center gap-2.5 rounded-sm px-3 font-semibold outline-none data-[highlighted]:bg-ground-2";
  return (
    <>
    <Menu.Root modal={false}>
      <Menu.Trigger className={clsx("flex min-w-0 shrink-0 items-center gap-2.5 text-left", wide ? "mx-2 h-12 flex-1 rounded-md px-2 transition-colors hover:bg-ink/7" : "rounded-full outline-offset-2")} title={me?.userName} aria-label={t("Меню аккаунта")}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-line-2 bg-ground-2 text-xs font-bold">{initials(me?.userName ?? "")}</span>
        {wide && <span className="min-w-0 flex-1 leading-tight"><b className="block truncate text-sm">{me?.userName}</b><span className="block truncate text-xs text-ink-3">{me?.orgName}</span></span>}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content data-room="office" side={wide ? "top" : "right"} align="end" sideOffset={10} collisionPadding={12} className="z-[60] w-60 rounded-md border border-line-2 bg-paper p-1.5 text-ink shadow-[0_16px_40px_rgb(0_0_0/0.5)] motion-safe:animate-arrive">
          <p className="truncate px-3 pb-2 pt-1.5 text-sm text-ink-3">{me?.orgName}</p>
          <div className="mb-1.5 flex rounded-sm bg-ground p-1">
            {LANGS.map((l) => <button key={l.id} type="button" aria-pressed={lang === l.id} onClick={() => setLang(l.id)} className={clsx("h-8 flex-1 rounded-sm text-sm font-semibold", lang === l.id ? "bg-ground-2" : "text-ink-2")}>{l.short}</button>)}
          </div>
          {(me?.orgs.length ?? 0) > 1 && me!.orgs.filter((o) => o.id !== me!.orgId).map((o) => <Menu.Item key={o.id} className={item} onSelect={() => enter.mutate(o.id)}><ArrowLeftRight size={18} className="shrink-0" /><span className="truncate">{o.name}</span></Menu.Item>)}
          <Menu.Item asChild><Link href="/app/settings?s=me" className={item}><UserRound size={18} />{t("Мой аккаунт")}</Link></Menu.Item>
          {me && !me.demo && <Menu.Item className={item} onSelect={() => setOpen(true)}><Building2 size={18} />{t("Новая компания")}</Menu.Item>}
          {me?.superadmin && <Menu.Item asChild><Link href={ADMIN} className={item}><ShieldCheck size={18} />{t("Управление сервисом")}</Link></Menu.Item>}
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

function TopBar({ room }: { room: RoomId }) {
  const { t } = useI18n(), compose = useComposer(), path = usePathname();
  // меню открыто только для той страницы, где его открыли: переход закрывает его сам
  const [at, setAt] = useState<string | null>(null);
  return (
    <header data-room="office" className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-line bg-[#100a08] px-2 text-ink lg:hidden">
      <Dialog.Root open={at === path} onOpenChange={(v) => setAt(v ? path : null)}>
        <Dialog.Trigger asChild><IconButton label="Меню"><Burger size={22} /></IconButton></Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/65" />
          <Dialog.Content aria-describedby={undefined} data-room="office" className="fixed inset-y-0 left-0 z-50 flex w-[min(320px,86vw)] flex-col border-r border-line bg-[#100a08] text-ink motion-safe:animate-[slide-in_.28s_var(--ease-out-soft)]">
            <Dialog.Title className="sr-only">{t("Меню")}</Dialog.Title>
            <div className="flex h-14 shrink-0 items-center justify-between pl-5 pr-2"><Logo size={26} /><Dialog.Close asChild><IconButton label="Закрыть"><X size={22} /></IconButton></Dialog.Close></div>
            <Rooms here={room} big />
            <div className="flex h-16 shrink-0 items-center border-t border-line"><Account wide /></div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <Link href="/app" aria-label={t("Офис")}><Logo size={24} /></Link>
      <Button size="sm" className="ml-auto mr-1" onClick={() => compose()}><Plus size={17} />{t("Задача")}</Button>
    </header>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const room = roomOf(usePathname()), [narrow, flip] = useNarrow();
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
    <div data-app data-room={room} className="text-ink lg:pl-[var(--side)]" style={{ "--side": narrow ? "68px" : "232px" } as React.CSSProperties}>
      <div aria-hidden className="wall pointer-events-none fixed inset-0 z-0 bg-ground transition-colors duration-300 lg:left-[var(--side)]" />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--side)] lg:block"><Side here={room} narrow={narrow} flip={flip} /></aside>
      <TopBar room={room} />
      {/* офис занимает всё окно, остальные комнаты идут с полями */}
      <main key={room} className={clsx("relative z-[1] motion-safe:animate-arrive", room === "office" ? "min-w-0" : "mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-[2000px] flex-col px-4 pb-10 pt-5 sm:px-6 lg:min-h-dvh lg:px-9 lg:pt-8")}>{children}</main>
    </div>
  );
}
export const Frame = ({ children }: { children: React.ReactNode }) => <ComposerProvider><Shell>{children}</Shell></ComposerProvider>;
