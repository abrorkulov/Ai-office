"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { ago, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { Button, buttonClass, Confirm, Field, Input, Modal, Ready, Select, Toggle } from "@/ui/kit";
import { useAct, useLog, useMe, usePeople, useSessions, type Me as Myself } from "../app/data";
import { EVENT } from "../tasks/events";

export function Journal() {
  const t = useT(), q = useLog();
  return (
    <Ready q={q}>
      {(list) => <ul className="rounded-lg bg-paper px-5 py-2">{list.map((e) => { const verb = EVENT[e.type]; return <li key={e.id} className="grid gap-x-5 border-b border-line py-2.5 last:border-0 sm:grid-cols-[130px_minmax(0,1fr)]"><span className="tnum text-ink-3">{when(e.at)}</span><span className="min-w-0 [overflow-wrap:anywhere]"><b>{e.actorName}</b> {verb && t(verb)}{verb && e.subject && ": "}{e.taskId ? <Link href={`/app/tasks/${e.taskId}`} className="underline decoration-line-2 underline-offset-3 hover:decoration-ink">{e.subject}</Link> : e.subject}</span></li>; })}</ul>}
    </Ready>
  );
}

const device = (ua: string | null) => {
  if (!ua) return "";
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /YaBrowser/.test(ua) ? "Яндекс Браузер" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return [br, os].filter(Boolean).join(", ");
};

export function Me() {
  const t = useT(), sessions = useSessions(), me = useMe().data, demo = me?.demo;
  const two = useQuery({ queryKey: ["2fa"], queryFn: () => api.get<{ enabled: boolean; recoveryLeft: number }>("/me/2fa") });
  const [p, setP] = useState({ current: "", next: "" }), [modal, setModal] = useState<"on" | "off" | null>(null);
  const pass = useAct(() => api.post("/me/password", p), () => { setP({ current: "", next: "" }); toast.success(t("Пароль изменён, остальные устройства вышли")); });
  const out = useAct(() => api.del("/me/sessions"), "Остальные устройства вышли");
  return (
    <div className="space-y-4">
      {me && !demo && <Profile key={me.userName + me.email} me={me} />}
      {!demo && <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="mb-4 text-[27px]">{t("Пароль")}</h2><form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); pass.mutate(); }}><Field label="Текущий">{(x) => <Input {...x} type="password" required autoComplete="current-password" value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} />}</Field><Field label="Новый, от 10 символов">{(x) => <Input {...x} type="password" required minLength={10} autoComplete="new-password" value={p.next} onChange={(e) => setP({ ...p, next: e.target.value })} />}</Field><Button type="submit" busy={pass.isPending}>{t("Сменить")}</Button></form></section>}
      <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="text-[27px]">{t("Код при входе")}</h2>
        <p className="mb-4 mt-1 text-ink-2">{t(two.data?.enabled ? "Включён: кроме пароля нужен код из приложения. Осталось резервных кодов: {n}" : "Кроме пароля понадобится код из приложения вроде Google Authenticator. Даже с украденным паролем никто не войдёт.", { n: two.data?.recoveryLeft ?? 0 })}</p>
        {demo ? <p className="font-medium">{t("В пробной компании не включается.")}</p> : two.data && <Button look={two.data.enabled ? "soft" : "ink"} onClick={() => setModal(two.data!.enabled ? "off" : "on")}>{t(two.data.enabled ? "Выключить" : "Включить")}</Button>}
      </section>
      <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="mb-3 text-[27px]">{t("Где вы вошли")}</h2>
        <Ready q={sessions} rows={2}>{(l) => <><ul className="mb-4">{l.map((s, i) => <li key={i} className="flex justify-between gap-4 border-b border-line py-2.5"><span className="truncate font-medium">{device(s.userAgent) || t("Неизвестное устройство")}</span><span className="shrink-0 text-ink-3">{s.current ? t("это устройство") : ago(s.lastSeenAt)}</span></li>)}</ul>{l.length > 1 && <Button look="soft" busy={out.isPending} onClick={() => out.mutate()}>{t("Выйти на остальных")}</Button>}</>}</Ready>
      </section>
      {me && !demo && <Leave me={me} />}
      <Modal open={modal === "on"} onClose={() => setModal(null)} title="Код при входе">{modal === "on" && <TwoOn close={() => setModal(null)} />}</Modal>
      <Modal open={modal === "off"} onClose={() => setModal(null)} title="Выключить код при входе">{modal === "off" && <TwoOff close={() => setModal(null)} />}</Modal>
    </div>
  );
}

const card = "rounded-lg bg-paper p-5 sm:p-6";
/** Имя, почта и письма о том, что вас ждут. */
function Profile({ me }: { me: Myself }) {
  const t = useT(), [name, setName] = useState(me.userName), [mail, setMail] = useState<{ email: string; password: string } | null>(null);
  const save = useAct(() => api.patch("/me", { name: name.trim() }), "Сохранено"), notify = useAct((v: boolean) => api.patch("/me", { notifyEmail: v }));
  const move = useAct(() => api.put<{ sent: boolean }>("/me/email", mail), (r) => { toast.success(t(r.sent ? "Откройте ссылку в письме на новый адрес" : "Сохранено")); setMail(null); });
  return (
    <section className={card}>
      <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Ваше имя">{(p) => <Input {...p} required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field><Button type="submit" busy={save.isPending}>{t("Сохранить")}</Button></form>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4"><p className="min-w-0"><span className="block text-sm text-ink-3">Email</span><b className="[overflow-wrap:anywhere]">{me.email}</b></p><Button look="soft" size="sm" onClick={() => setMail({ email: "", password: "" })}>{t("Сменить почту")}</Button></div>
      {me.mail && <div className="mt-4 border-t border-line pt-4"><Toggle checked={notify.isPending ? !!notify.variables : me.notifyEmail} onChange={(v) => notify.mutate(v)} label="Писать мне, когда нужно решение" hint="Только если приложение закрыто, не чаще раза в полчаса" /></div>}
      <Modal open={!!mail} onClose={() => setMail(null)} title="Сменить почту">{mail && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); move.mutate(); }}>{me.mail && <p className="text-ink-2">{t("Пришлём ссылку на новый адрес. Пока вы её не откроете, вход остаётся со старым.")}</p>}<Field label="Новый email">{(p) => <Input {...p} type="email" required autoFocus autoComplete="email" value={mail.email} onChange={(e) => setMail({ ...mail, email: e.target.value })} />}</Field><Field label="Пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={mail.password} onChange={(e) => setMail({ ...mail, password: e.target.value })} />}</Field><div className="flex justify-end"><Button type="submit" busy={move.isPending}>{t("Сменить почту")}</Button></div></form>}</Modal>
    </section>
  );
}

/** Уйти из компании или удалить аккаунт. Владелец сначала передаёт компанию. */
function Leave({ me }: { me: Myself }) {
  const t = useT(), [del, setDel] = useState(false), [password, setPassword] = useState("");
  const leave = useAct(() => api.post<{ next: string }>("/org/leave"), (r) => openFresh(r.next)), kill = useAct(() => api.del("/me", { password }), () => openFresh("/"));
  return (
    <section className={card}><h2 className="text-[27px]">{t("Уйти")}</h2>
      <p className="mb-4 mt-1 max-w-[62ch] text-ink-2">{t(me.role === "owner" ? "Вы владелец. Чтобы уйти или удалить аккаунт, сначала передайте компанию или удалите её." : "Ваши задачи и документы останутся в компании.")}</p>
      <div className="flex flex-wrap gap-2">
        {me.role === "owner" ? <Link href="/app/settings?s=company" className={buttonClass("soft")}>{t("К настройкам компании")}</Link> : <Confirm title="Уйти из компании?" text="Доступ пропадёт сразу. Вернуться можно только по новому приглашению." action="Уйти" onYes={() => leave.mutateAsync().then(() => {}, () => {})}>{(ask) => <Button look="soft" onClick={ask}>{t("Уйти из компании")}</Button>}</Confirm>}
        <Button look="ghost" className="!text-stop" onClick={() => setDel(true)}>{t("Удалить аккаунт")}</Button>
      </div>
      <Modal open={del} onClose={() => setDel(false)} title="Удалить аккаунт"><form className="space-y-4" onSubmit={(e) => { e.preventDefault(); kill.mutate(); }}><p>{t("Аккаунт, вход и ваши места во всех компаниях исчезнут. Восстановить их не получится.")}</p><Field label="Пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field><div className="flex justify-end gap-2"><Button look="ghost" onClick={() => setDel(false)}>{t("Оставить")}</Button><Button look="stop" type="submit" busy={kill.isPending}>{t("Удалить насовсем")}</Button></div></form></Modal>
    </section>
  );
}

/** Передать компанию коллеге. */
function Transfer({ me }: { me: Myself }) {
  const t = useT(), people = (usePeople().data?.people ?? []).filter((p) => p.userId !== me.userId), [v, set] = useState({ userId: "", password: "" });
  const go = useAct(() => api.post("/org/transfer", v), "Компания передана");
  if (!people.length) return null;
  return (
    <section className={card}><h2 className="text-[27px]">{t("Передать компанию")}</h2><p className="mb-4 mt-1 text-ink-2">{t("Новый владелец получит все права, а вы останетесь администратором.")}</p>
      <form className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); go.mutate(); }}><Field label="Кому">{(p) => <Select {...p} required value={v.userId} onChange={(e) => set({ ...v, userId: e.target.value })}><option value="" disabled>{t("Выберите человека")}</option>{people.map((x) => <option key={x.userId} value={x.userId}>{x.name}</option>)}</Select>}</Field><Field label="Ваш пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field><Button type="submit" look="soft" busy={go.isPending}>{t("Передать")}</Button></form>
    </section>
  );
}

function TwoOn({ close }: { close: () => void }) {
  const t = useT();
  const [key, setKey] = useState<{ secret: string; uri: string } | null>(null), [codes, setCodes] = useState<string[] | null>(null), [code, setCode] = useState("");
  const begin = useAct(() => api.post<{ secret: string; uri: string }>("/me/2fa", { step: "setup" }), setKey);
  const enable = useAct(() => api.post<{ recovery: string[] }>("/me/2fa", { step: "enable", code: code.trim() }), (r) => setCodes(r.recovery));
  if (codes) return <><p>{t("Код включён. Сохраните резервные коды: каждый сработает один раз, если потеряете телефон.")}</p><pre className="tnum mt-4 grid grid-cols-2 gap-2 rounded-md bg-ground p-4 text-[17px] font-semibold">{codes.map((c) => <span key={c}>{c}</span>)}</pre><div className="mt-5 flex justify-end gap-2"><Button look="ghost" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => toast.success(t("Скопировано")), () => toast.error(t("Не удалось скопировать")))}>{t("Скопировать")}</Button><Button onClick={close}>{t("Коды сохранены")}</Button></div></>;
  if (!key) return <><p className="text-ink-2">{t("Понадобится приложение с кодами на телефоне: Google Authenticator, 1Password или другое.")}</p><div className="mt-5 flex justify-end"><Button busy={begin.isPending} onClick={() => begin.mutate()}>{t("Получить ключ")}</Button></div></>;
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); enable.mutate(); }}>
      <p>{t("Добавьте в приложение новый аккаунт и введите этот ключ вручную:")}</p>
      <p className="tnum rounded-md bg-ground p-4 text-center text-[19px] font-bold tracking-wider [overflow-wrap:anywhere]">{key.secret.replace(/(.{4})/g, "$1 ")}</p>
      <p><a href={key.uri} className="font-medium underline underline-offset-3">{t("Открыть в приложении на этом устройстве")}</a></p>
      <Field label="Код из приложения">{(p) => <Input {...p} required inputMode="numeric" autoComplete="one-time-code" maxLength={20} value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
      <div className="flex justify-end"><Button look="go" type="submit" busy={enable.isPending}>{t("Включить")}</Button></div>
    </form>
  );
}
function TwoOff({ close }: { close: () => void }) {
  const t = useT();
  const [v, set] = useState({ password: "", code: "" });
  const off = useAct(() => api.del("/me/2fa", v), () => close());
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); off.mutate(); }}><p className="text-ink-2">{t("После этого для входа хватит одного пароля.")}</p><Field label="Пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field><Field label="Код из приложения или резервный">{(p) => <Input {...p} required maxLength={20} autoComplete="one-time-code" value={v.code} onChange={(e) => set({ ...v, code: e.target.value })} />}</Field><div className="flex justify-end"><Button look="stop" type="submit" busy={off.isPending}>{t("Выключить")}</Button></div></form>;
}

/** Окно удаления компании: из настроек и с экрана оплаты. */
export function DeleteCompany({ me, open, onClose }: { me: Myself; open: boolean; onClose: () => void }) {
  const t = useT(), [password, setPassword] = useState(""), [account, setAccount] = useState(false), last = me.orgs.length < 2;
  const kill = useAct(() => api.del<{ next: string }>("/org", { password, account: last && account }), (r) => openFresh(r.next));
  return (
    <Modal open={open} onClose={onClose} title="Удалить компанию">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); kill.mutate(); }}>
        <p>{t("Компания «{name}» исчезнет сразу и насовсем, тариф прекратится. Подтвердите паролем.", { name: me.orgName })}</p>
        <Field label="Пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {last && <Toggle checked={account} onChange={setAccount} label="Удалить и мой аккаунт" hint="Иначе с ним можно будет открыть новую компанию" />}
        <div className="flex justify-end gap-2"><Button look="ghost" onClick={onClose}>{t("Оставить")}</Button><Button look="stop" type="submit" busy={kill.isPending}>{t("Удалить насовсем")}</Button></div>
      </form>
    </Modal>
  );
}
export function Company() {
  const t = useT(), { data: me } = useMe();
  const [name, setName] = useState(me?.orgName ?? ""), [del, setDel] = useState(false);
  const save = useAct(() => api.patch("/org", { name: name.trim() }), "Сохранено");
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-3 rounded-lg bg-paper p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Название компании" className="min-w-56 flex-1">{(p) => <Input {...p} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}</Field><Button type="submit" busy={save.isPending}>{t("Сохранить")}</Button></form>
      <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="text-[27px]">{t("Забрать данные")}</h2><p className="mb-4 mt-1 text-ink-2">{t("Таблицы открываются в Excel и Google Таблицах. «Все данные» — один файл JSON со всем, что есть у компании.")}</p><div className="flex flex-wrap gap-2">{([["contacts", "Клиенты"], ["deals", "Сделки"], ["tasks", "Задачи"]] as const).map(([k, l]) => <a key={k} href={`/api/export?what=${k}`} className={buttonClass("soft")}><Download size={18} />{t(l)}</a>)}{me?.role === "owner" && <a href="/api/export/all" className={buttonClass("ink")}><Download size={18} />{t("Все данные")}</a>}</div></section>
      {me?.role === "owner" && !me.demo && <Transfer me={me} />}
      {me?.role === "owner" && !me.demo && <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="text-[27px]">{t("Удалить компанию")}</h2><p className="mb-4 mt-1 text-ink-2">{t("Удалятся сотрудники, задачи, документы, клиенты и ключи. Восстановить их не получится.")}</p><Button look="stop" onClick={() => setDel(true)}>{t("Удалить компанию")}</Button></section>}
      {me && <DeleteCompany me={me} open={del} onClose={() => setDel(false)} />}
    </div>
  );
}
