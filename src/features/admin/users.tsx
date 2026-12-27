"use client";

import { useDeferredValue, useState } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Search, UsersRound } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { ago, day } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Button, Empty, Field, Input, Modal, Ready, Seg, Tag } from "@/ui/kit";
import { useAct } from "../app/data";
import { CopyRow } from "../settings/people";
import { useUsers, type User } from "./data";

type Kind = "all" | "admins" | "blocked";
type Deed = "reset" | "signout" | "twofa" | "promote" | "demote" | "block" | "unblock";
/** Что сделает действие, словами до нажатия. Пароль спрашивает и сервер. */
const DEEDS: Record<Deed, { label: string; text: string; password?: boolean; stop?: boolean }> = {
  reset: { label: "Выдать ссылку для пароля", text: "Ссылка действует сутки и сработает один раз. Передайте её только самому человеку: по ней можно войти в его аккаунт.", password: true },
  signout: { label: "Завершить сеансы", text: "На всех устройствах человеку придётся войти заново." },
  twofa: { label: "Выключить вход по коду", text: "Нужно, если человек потерял телефон и резервные коды. Убедитесь, что пишет он сам.", password: true, stop: true },
  promote: { label: "Сделать управляющим", text: "Человек увидит все компании и аккаунты сервиса и сможет закрывать и удалять их.", password: true },
  demote: { label: "Снять права управляющего", text: "Страница управления сервисом для человека закроется сразу.", password: true, stop: true },
  block: { label: "Закрыть аккаунт", text: "Человек сразу выйдет на всех устройствах и не сможет войти. Компании и данные останутся.", stop: true },
  unblock: { label: "Снова открыть аккаунт", text: "Человек снова сможет войти со своим паролем." },
};
const deedsOf = (u: User): Deed[] => [...(u.blockedAt ? [] : (["reset", ...(u.devices ? ["signout"] : []), ...(u.twofa ? ["twofa"] : []), u.superadmin ? "demote" : "promote"] as Deed[])), u.blockedAt ? "unblock" : "block"];

export function Users() {
  const t = useT(), [text, setText] = useState(""), [kind, setKind] = useState<Kind>("all"), [ask, setAsk] = useState<{ u: User; deed: Deed } | null>(null);
  const q = useUsers(useDeferredValue(text.trim()), kind);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-72"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!pl-11" aria-label={t("Искать человека")} placeholder={t("Имя или почта")} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <Seg<Kind> label="Кого показать" value={kind} onChange={setKind} items={[{ id: "all", label: "Все" }, { id: "admins", label: "Управляющие" }, { id: "blocked", label: "Закрыты" }]} />
      </div>
      <Ready q={q} rows={7}>
        {(list) => list.length ? (
          <ul className="border-t border-line-2">{list.map((u) => (
            <li key={u.id} className="flex items-center gap-4 border-b border-line px-2 py-3">
              <div className="grid min-w-0 flex-1 items-center gap-x-6 gap-y-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_190px]">
                <span className="min-w-0"><b className={clsx("block truncate", u.blockedAt && "text-ink-3")}>{u.name}</b><span className="block truncate text-sm text-ink-3">{u.email}</span></span>
                <span className="truncate text-ink-2">{u.orgs.map((o) => o.name).join(", ") || t("без компании")}</span>
                <span className="text-sm text-ink-3">{u.seenAt ? t("заходили {when}", { when: ago(u.seenAt) }) : t("с нами с {day}", { day: day(u.createdAt) })}</span>
              </div>
              <span className="flex flex-wrap gap-1.5 empty:hidden lg:w-[250px] lg:shrink-0 lg:justify-end lg:empty:block max-sm:flex-col max-sm:items-end">{u.me && <Tag>{t("Вы")}</Tag>}{u.superadmin && <Tag tone="ink">{t("Управляющий")}</Tag>}{u.twofa && <Tag tone="go">{t("Вход по коду")}</Tag>}{u.blockedAt && <Tag tone="stop">{t("Закрыт")}</Tag>}</span>
              {u.me ? <span className="size-10 shrink-0" /> : (
                <Menu.Root modal={false}>
                  <Menu.Trigger aria-label={t("Действия: {name}", { name: u.name })} className="grid size-10 shrink-0 place-items-center rounded-md text-ink-2 hover:bg-ink/8 hover:text-ink"><Ellipsis size={20} /></Menu.Trigger>
                  <Menu.Portal><Menu.Content data-room="settings" align="end" sideOffset={4} collisionPadding={12} className="z-[60] w-64 rounded-md border border-line-2 bg-paper p-1.5 text-ink shadow-[0_16px_40px_rgb(0_0_0/0.5)]">
                    {deedsOf(u).map((deed) => <Menu.Item key={deed} onSelect={() => setAsk({ u, deed })} className={clsx("flex h-10 cursor-pointer items-center rounded-sm px-3 font-semibold outline-none data-[highlighted]:bg-ground-2", DEEDS[deed].stop && "text-stop")}>{t(DEEDS[deed].label)}</Menu.Item>)}
                  </Menu.Content></Menu.Portal>
                </Menu.Root>
              )}
            </li>
          ))}</ul>
        ) : <Empty icon={UsersRound} title="Никого не найдено" text={text ? "Попробуйте другое слово" : undefined} />}
      </Ready>
      <Modal open={!!ask} onClose={() => setAsk(null)} title={ask ? DEEDS[ask.deed].label : "Аккаунт"}>{ask && <Do key={ask.u.id + ask.deed} {...ask} close={() => setAsk(null)} />}</Modal>
    </>
  );
}

function Do({ u, deed, close }: { u: User; deed: Deed; close: () => void }) {
  const t = useT(), d = DEEDS[deed], secret = d.password || u.superadmin, [password, set] = useState(""), [link, setLink] = useState("");
  const at = `/admin/users/${u.id}`, sure = secret && deed !== "signout" ? { password } : {};
  const run = useAct(async () => {
    if (deed === "reset") return setLink(location.origin + (await api.post<{ path: string }>(`${at}/reset`, { password })).path);
    if (deed === "signout") await api.del(`${at}/sessions`);
    else await api.patch(at, { ...sure, ...{ twofa: { twofa: false }, promote: { superadmin: true }, demote: { superadmin: false }, block: { blocked: true }, unblock: { blocked: false } }[deed] });
    close();
  });
  if (link) return <><p>{t("Ссылка для {name} готова. Больше она не покажется.", { name: u.name })}</p><CopyRow text={link} /><div className="mt-6 flex justify-end"><Button onClick={close}>{t("Готово")}</Button></div></>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
      <p className="font-semibold">{u.name}<span className="ml-2 font-normal text-ink-3 [overflow-wrap:anywhere]">{u.email}</span></p>
      <p className="mt-2 text-ink-2">{t(d.text)}</p>
      {secret && deed !== "signout" && <Field label="Ваш пароль" className="mt-5">{(p) => <Input {...p} type="password" required autoFocus autoComplete="current-password" value={password} onChange={(e) => set(e.target.value)} />}</Field>}
      <div className="mt-6 flex justify-end gap-2"><Button look="ghost" onClick={close}>{t("Отмена")}</Button><Button type="submit" look={d.stop ? "stop" : "ink"} busy={run.isPending}>{t(d.label)}</Button></div>
    </form>
  );
}
