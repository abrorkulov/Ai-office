"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Trash2 } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { DEPARTMENTS, AVATARS, isExternal, COLORS, PRESENCE, PROVIDERS, SKILLS, TEMPLATES, TOOLS, type Presence, type ToolName } from "@/shared/catalog";
import { compact, when } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Still, Who } from "@/ui/person";
import { Button, Confirm, Field, IconButton, Input, Loading, Panel, Ready, Select, Sign, Textarea, Toggle } from "@/ui/kit";
import { Paper } from "@/ui/paper";
import { useAct, useApprovals, useBoss, useChat, useConnections, useMember, useTasks, type Member } from "../app/data";
import { ApprovalPanel } from "../tasks/approval";
import { useComposer } from "../tasks/composer";
import { TaskLine } from "../tasks/page";
import { LIVE, plain } from "./status";

type Tab = "talk" | "tasks" | "rules" | "skills" | "settings";

export function MemberPage({ id }: { id: string }) {
  const q = useMember(id);
  return q.data ? <View key={q.data.id} c={q.data} /> : q.error ? <Ready q={q}>{() => null}</Ready> : <Loading rows={5} />;
}

function View({ c }: { c: Member }) {
  const t = useT(), compose = useComposer(), start = useSearchParams().get("tab");
  const boss = useBoss(), human = c.kind === "human";
  const [tab, setTab] = useState<Tab>(start === "settings" && c.settings ? "settings" : "talk");
  const items = ([["talk", "Чат"], ["tasks", "Задачи"], ...(human ? [] : [["rules", "Правила", c.rules.length], ["skills", "Что можно"]]), ...(c.settings || (human && boss) || c.me ? [["settings", "Настройки"]] : [])] as [Tab, string, number?][]).map(([id, label, count]) => ({ id, label, count }));
  const stats = ([["Задач за месяц", c.stats.total], ["Принято", c.stats.accepted], ["Возвращено", c.stats.returned], ...(human ? [] : [["Документов", c.stats.files]])] as [string, number][]);
  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="relative isolate flex flex-col justify-between gap-10 lg:-mt-8 lg:min-h-[min(44dvh,380px)] lg:pt-8">
        {!human && (
          <div className="overflow-hidden max-lg:-mx-4 max-lg:-mt-3 max-lg:h-[230px] sm:max-lg:-mx-6 lg:absolute lg:inset-y-0 lg:-right-9 lg:-z-10 lg:w-[50%]">
            <Still avatar={c.avatar} className="size-full object-[70%_36%] motion-safe:animate-[settle_1.2s_var(--ease-out-soft)_both]" />
            <span className="head absolute bottom-0 right-0 px-5 py-3 text-[26px] text-[#1d1512] max-lg:bottom-auto max-lg:right-0 max-lg:top-[179px]" style={{ background: COLORS[(c.color ?? 1) - 1]?.hex }}>{t(LIVE[c.status])}</span>
          </div>
        )}
        <div><Sign text={c.name} className="!text-[clamp(52px,6vw,96px)]" /><p className="mt-5 text-xl">{t(c.title)}{human && <span className="text-ink-2">, {t(LIVE[c.status]).toLowerCase()}</span>}</p></div>
        <div className={clsx("flex flex-wrap items-end gap-x-12 gap-y-6", !human && "lg:max-w-[42%]")}>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">{stats.map(([k, v]) => <div key={k}><dd className="sign tnum text-[clamp(34px,2.8vw,44px)]">{v}</dd><dt className="mt-2 text-sm text-ink-2">{t(k)}</dt></div>)}</dl>
          <Button size="lg" onClick={() => compose({ staffId: c.id })}>{t("Дать задачу")}</Button>
        </div>
      </header>
      <nav aria-label={t("Раздел")} className="no-bar -mx-4 flex shrink-0 gap-x-7 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:mt-4 lg:px-0">
        {items.map((x) => <button key={x.id} type="button" aria-pressed={x.id === tab} onClick={() => setTab(x.id)} className={clsx("head whitespace-nowrap py-1 text-[clamp(22px,1.8vw,28px)] transition-opacity", x.id !== tab && "opacity-50 hover:opacity-100")}>{t(x.label)}{!!x.count && <sup className="tnum ml-1 text-[0.45em]">{x.count}</sup>}</button>)}
      </nav>
      {tab === "talk" ? <Talk c={c} /> : tab === "tasks" ? <Tasks id={c.id} /> : tab === "rules" ? <Rules c={c} boss={boss} /> : tab === "skills" ? <Skills c={c} boss={boss} /> : <Settings c={c} />}
    </div>
  );
}

function Talk({ c }: { c: Member }) {
  const t = useT(), q = useChat(c.id);
  const approvals = (useApprovals().data ?? []).filter((s) => s.status === "pending" && s.staffId === c.id && !s.taskId);
  const [text, set] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const send = useAct(() => api.post(`/staff/${c.id}/chat`, { text: text.trim() }), () => set(""));
  const n = q.data?.messages.length ?? 0, busy = q.data?.busy;
  // листаем к новому сообщению, но не при открытии страницы
  const seen = useRef(0);
  useEffect(() => { if (n && seen.current && n !== seen.current) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); seen.current = n; }, [n]);
  const human = c.kind === "human";
  return (
    <div className="flex flex-1 flex-col rounded-lg bg-paper">
      <div className="flex-1 p-4 sm:p-6">
        <Ready q={q}>
          {(d) => (
            <div className="mx-auto max-w-3xl space-y-4" aria-live="polite">
              {!d.messages.length && <p className="py-8 text-center text-ink-2">{t(human ? "Напишите сообщение: человек увидит его на этой странице." : "Спросите что-нибудь. Для работы с результатом лучше поставить задачу: у неё есть план и готовый документ.")}</p>}
              {d.messages.map((m) => {
                const own = m.author === "user";
                return (
                  <div key={m.id} className={clsx("flex gap-3", own && "justify-end")}>
                    {!own && <Who p={c} size={34} className="mt-0.5" />}
                    <div className={clsx("max-w-[min(620px,86%)] rounded-lg px-4 py-3", own ? "rounded-br-[4px] bg-ground-2" : "rounded-tl-[4px] border border-line bg-ground")}>
                      <p className={clsx("mb-0.5 text-xs", "text-ink-3")}>{m.authorName}, {when(m.at)}</p>
                      <Paper text={m.author === "system" ? plain(t, m.text) : m.text} />
                    </div>
                  </div>
                );
              })}
              {approvals.map((s) => <div key={s.id} className="max-w-xl "><ApprovalPanel ask={s} /></div>)}
              {busy && busy !== "waiting" && <div className="flex items-center gap-3"><Who p={{ ...c}} size={34} /><p className="text-ink-3">{t("Отвечает")}</p></div>}
            </div>
          )}
        </Ready>
        <div ref={end} />
      </div>
      <form className="sticky bottom-3 mx-3 mb-3 flex items-end gap-2 rounded-lg border border-line-2 bg-paper p-1.5 pl-2 focus-within:border-ink sm:mx-6 sm:mb-5" onSubmit={(e) => { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); }}>
        <textarea aria-label={t("Сообщение")} rows={1} maxLength={6000} placeholder={t("Напишите сообщение")} value={text} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} className="field-sizing-content max-h-48 min-h-11 flex-1 resize-none bg-transparent px-2.5 py-2.5 placeholder:text-ink-3 focus:outline-none" />
        <IconButton label="Отправить" type="submit" disabled={!text.trim() || send.isPending} className="!size-11 !bg-ink !text-ground"><ArrowUp size={20} strokeWidth={2.6} /></IconButton>
      </form>
    </div>
  );
}

function Tasks({ id }: { id: string }) {
  const t = useT(), q = useTasks();
  return (
    <Ready q={q}>
      {(all) => {
        const list = all.filter((x) => x.staffId === id);
        return <div className="rounded-lg bg-paper p-2">{list.length ? <ul>{list.map((x) => <li key={x.id}><TaskLine x={x} own /></li>)}</ul> : <p className="px-3 py-8 text-center text-ink-3">{t("Задач ещё не было")}</p>}</div>;
      }}
    </Ready>
  );
}

function Rules({ c, boss }: { c: Member; boss: boolean }) {
  const t = useT();
  const [text, set] = useState("");
  const add = useAct(() => api.post(`/staff/${c.id}/rules`, { text: text.trim() }), () => set(""));
  const del = useAct((id: string) => api.del(`/staff/${c.id}/rules/${id}`));
  return (
    <Panel title="Правила">
      <p className="mb-4 max-w-2xl text-ink-2">{t("Действуют в каждой задаче. Новое правило можно добавить здесь или прямо при возврате работы.")}</p>
      {boss && <form className="mb-5 flex max-w-3xl items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) add.mutate(); }}><Textarea aria-label={t("Новое правило")} rows={1} maxLength={500} className="!min-h-11" placeholder={t("Например: обращайся к клиентам на «вы»")} value={text} onChange={(e) => set(e.target.value)} /><Button type="submit" busy={add.isPending} disabled={!text.trim()}>{t("Добавить")}</Button></form>}
      <ol className="max-w-3xl">
        {c.rules.map((r) => (
          <li key={r.id} className="flex items-start gap-4 border-t border-line py-3">
            <div className="min-w-0 flex-1"><p className="font-semibold [overflow-wrap:anywhere]">{r.text}</p><p className="mt-0.5 text-sm text-ink-3">{r.createdBy}, {when(r.at)}{r.taskId && <>, <Link href={`/app/tasks/${r.taskId}`} className="underline underline-offset-2">{t("из задачи")}</Link></>}</p></div>
            {boss && <IconButton label="Удалить правило" disabled={del.isPending} onClick={() => del.mutate(r.id)}><Trash2 size={17} /></IconButton>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Skills({ c, boss }: { c: Member; boss: boolean }) {
  const t = useT();
  const save = useAct((v: { tools?: ToolName[]; autonomy?: "ask" | "auto" }) => api.patch(`/staff/${c.id}`, v));
  const can = boss && !save.isPending;
  const group = (title: string, hint: string, list: ToolName[]) => (
    <Panel title={title}>
      <p className="-mt-1.5 mb-5 text-ink-2">{t(hint)}</p>
      <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">{list.map((k) => <Toggle key={k} disabled={!can} checked={c.tools.includes(k)} label={TOOLS[k].label} hint={TOOLS[k].hint} onChange={(on) => save.mutate({ tools: on ? [...c.tools, k] : c.tools.filter((x) => x !== k) })} />)}</div>
    </Panel>
  );
  return (
    <div className="space-y-4">
      <section className="rounded-lg bg-paper p-5"><Toggle disabled={!can} checked={c.autonomy === "ask"} label="Спрашивать перед каждым изменением" hint="Если выключить, сам меняет клиентов, сделки и задачи. Ответы клиентам всё равно проходят через вас" onChange={(on) => save.mutate({ autonomy: on ? "ask" : "auto" })} /></section>
      {group("Смотрит", "Ничего не меняет, поэтому не спрашивает", SKILLS.filter((k) => !TOOLS[k].write))}
      {group("Меняет", "Перед действием спросит вас, если это включено выше", SKILLS.filter((k) => TOOLS[k].write && !isExternal(k)))}
      {group("Выходит наружу", "Всегда только после вашего разрешения", SKILLS.filter((k) => isExternal(k)))}
    </div>
  );
}

function Settings({ c }: { c: Member }) {
  const t = useT(), router = useRouter(), s = c.settings;
  const conns = useConnections(!!s).data ?? [];
  const [v, set] = useState({ name: c.name, title: c.title, department: c.department as string, avatar: c.avatar as string, color: c.color ?? 0, instructions: s?.instructions ?? "", connectionId: s?.connectionId ?? "", model: s?.model ?? "", effort: s?.effort ?? "medium", dailyRunLimit: s?.dailyRunLimit ?? 25 });
  const save = useAct((x: Record<string, unknown>) => api.patch(`/staff/${c.id}`, x), "Сохранено");
  const presence = useAct((p: Presence) => api.post("/me/presence", { presence: p }), "Сохранено");
  const fire = useAct(() => api.del(`/staff/${c.id}`), () => router.push("/app/team"));
  const conn = conns.find((x) => x.id === v.connectionId);
  const body = { name: v.name, title: v.title, department: v.department, ...(s ? { avatar: v.avatar, color: v.color, instructions: v.instructions, connectionId: v.connectionId || null, model: v.model, effort: v.effort, dailyRunLimit: Number(v.dailyRunLimit) } : {}) };
  return (
    <form className="space-y-6 rounded-lg bg-paper p-5 sm:p-7" onSubmit={(e) => { e.preventDefault(); save.mutate(body); }}>
      {c.me && <Field label="Где вы сейчас">{(p) => <Select {...p} defaultValue={c.status in PRESENCE ? c.status : "available"} onChange={(e) => presence.mutate(e.target.value as Presence)}>{Object.entries(PRESENCE).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</Select>}</Field>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Имя">{(p) => <Input {...p} required maxLength={60} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field>
        <Field label="Должность">{(p) => <Input {...p} required maxLength={80} value={v.title} onChange={(e) => set({ ...v, title: e.target.value })} />}</Field>
        <Field label="Отдел">{(p) => <Select {...p} value={v.department} onChange={(e) => set({ ...v, department: e.target.value })}>{Object.entries(DEPARTMENTS).map(([k, d]) => <option key={k} value={k}>{t(d.label)}</option>)}</Select>}</Field>
      </div>
      {s && (
        <>
          <Field label="Кто он и как работает" hint="Пишите как новому сотруднику: за что отвечает, чего не делать">{(p) => <Textarea {...p} rows={8} maxLength={12000} value={v.instructions} onChange={(e) => set({ ...v, instructions: e.target.value })} />}</Field>
          <fieldset><legend className="mb-2 text-sm font-semibold">{t("Внешность")}</legend><div className="flex flex-wrap gap-2">{AVATARS.filter((e) => e !== "human").map((e) => <button key={e} type="button" aria-label={t(TEMPLATES.find((x) => x.avatar === e)?.title ?? e)} title={t(TEMPLATES.find((x) => x.avatar === e)?.title ?? e)} aria-pressed={v.avatar === e} onClick={() => set({ ...v, avatar: e })} className={clsx("size-[72px] overflow-hidden rounded-md outline-offset-2", v.avatar === e && "outline-2 outline-ink")}><Who p={{ avatar: e }} size={72} /></button>)}</div></fieldset>
          <fieldset><legend className="mb-2 text-sm font-semibold">{t("Свет рабочего места")}</legend><div className="flex flex-wrap gap-2">{COLORS.map((x, i) => <button key={x.name} type="button" aria-label={t(x.name)} title={t(x.name)} aria-pressed={v.color === i + 1} onClick={() => set({ ...v, color: i + 1 })} className={clsx("size-10 rounded-full outline-offset-2", v.color === i + 1 && "outline-2 outline-ink")} style={{ background: x.hex }} />)}</div></fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Подключение" hint={conns.length ? undefined : <Link href="/app/settings?s=models" className="underline underline-offset-2">{t("Сначала подключите модель")}</Link>}>{(p) => <Select {...p} value={v.connectionId} onChange={(e) => { const x = conns.find((k) => k.id === e.target.value); set({ ...v, connectionId: e.target.value, model: x?.defaultModel ?? v.model }); }}><option value="">{t("Не выбрано")}</option>{conns.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>}</Field>
            <Field label="Модель">{(p) => <><Input {...p} required list="models" maxLength={100} value={v.model} onChange={(e) => set({ ...v, model: e.target.value })} /><datalist id="models">{(conn ? PROVIDERS[conn.provider as keyof typeof PROVIDERS]?.models ?? [] : []).map((m) => <option key={m} value={m} />)}</datalist></>}</Field>
            <Field label="Насколько тщательно думает">{(p) => <Select {...p} value={v.effort} onChange={(e) => set({ ...v, effort: e.target.value as typeof v.effort })}><option value="low">{t("Быстро")}</option><option value="medium">{t("Обычно")}</option><option value="high">{t("Тщательно")}</option></Select>}</Field>
            <Field label="Запусков в сутки, не больше" hint={t("Сегодня: {n}. Токенов за месяц: {k}", { n: c.stats.today, k: compact(c.stats.tokens) })}>{(p) => <Input {...p} type="number" min={1} max={500} required value={v.dailyRunLimit} onChange={(e) => set({ ...v, dailyRunLimit: Number(e.target.value) })} />}</Field>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="lg" busy={save.isPending}>{t("Сохранить")}</Button>
        {s && <Button look="soft" size="lg" busy={save.isPending} onClick={() => save.mutate({ enabled: !s.enabled })}>{t(s.enabled ? "Поставить на паузу" : "Снять с паузы")}</Button>}
        {s && <Confirm title="Уволить сотрудника?" text="Работы остановятся, расписание отключится. Сделанные задачи и документы останутся." action="Уволить" onYes={() => fire.mutateAsync().catch(() => {})}>{(open) => <Button look="ghost" size="lg" className="ml-auto !text-stop" onClick={open}>{t("Уволить")}</Button>}</Confirm>}
      </div>
    </form>
  );
}
