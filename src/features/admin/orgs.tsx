"use client";

import { useDeferredValue, useState } from "react";
import { Building2, Search } from "lucide-react";
import clsx from "clsx";
import { api } from "@/shared/api";
import { PROVIDERS, ROLES } from "@/shared/catalog";
import { ago, day, num, usd } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { MAX_FLOORS } from "@/shared/plan";
import { Button, Confirm, Empty, Field, Input, Modal, Ready, Seg, Select, Tag, Toggle } from "@/ui/kit";
import { useAct, useMe } from "../app/data";
import { useOrg, useOrgs, useStats, type Org, type OrgFull } from "./data";

type Kind = "all" | "paid" | "gift" | "blocked" | "demo";
const KINDS: { id: Kind; label: string }[] = [{ id: "all", label: "Все" }, { id: "paid", label: "Платят" }, { id: "gift", label: "Без оплаты" }, { id: "blocked", label: "Закрыты" }, { id: "demo", label: "Пробные" }];

function State({ o, billing }: { o: Org; billing: boolean }) {
  const t = useT();
  if (o.blockedAt) return <Tag tone="stop">{t("Закрыта")}</Tag>;
  if (o.demoUntil) return <Tag>{t("Пробная")}</Tag>;
  if (!billing) return <Tag tone="go">{t("Работает")}</Tag>;
  if (o.status === "past_due") return <Tag tone="wait">{t("Платёж не прошёл")}</Tag>;
  if (o.status === "active" || o.status === "trialing") return <Tag tone="go">{t("Платит")}</Tag>;
  return o.gift ? <Tag tone="go">{t("Без оплаты")}</Tag> : <Tag>{t("Нет тарифа")}</Tag>;
}

export function Orgs() {
  const t = useT(), [text, setText] = useState(""), [kind, setKind] = useState<Kind>("all"), [open, setOpen] = useState<Org | null>(null);
  const billing = useStats().data?.service.billing, q = useOrgs(useDeferredValue(text.trim()), kind);
  const cols = "lg:grid-cols-[minmax(0,1.7fr)_90px_90px_110px_110px_180px_130px]";
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-72"><Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" /><Input type="search" className="!pl-11" aria-label={t("Искать компанию")} placeholder={t("Название или почта владельца")} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <Seg label="Какие показать" value={kind} onChange={setKind} items={KINDS.filter((x) => billing || !["paid", "gift"].includes(x.id))} />
      </div>
      <Ready q={q} rows={7}>
        {(list) => list.length ? (
          <div>
            <div className={clsx("hidden gap-4 border-b border-line-2 px-2 pb-2 text-sm text-ink-3 lg:grid", cols)}><span>{t("Компания")}</span><span className="text-right">{t("Людей")}</span><span className="text-right">{t("ИИ")}</span><span className="text-right">{t("Задач, 30 дн.")}</span><span className="text-right">{t("ИИ, 30 дн.")}</span><span className="pl-5">{t("Заходили")}</span><span>{t("Состояние")}</span></div>
            <ul>{list.map((o) => (
              <li key={o.id} className="border-b border-line">
                <button type="button" onClick={() => setOpen(o)} className={clsx("grid w-full items-center gap-x-4 gap-y-1 px-2 py-3 text-left transition-colors outline-offset-[-2px] hover:bg-ink/5 max-lg:grid-cols-[minmax(0,1fr)_auto]", cols)}>
                  <span className="min-w-0"><b className="block truncate">{o.name}</b><span className="block truncate text-sm text-ink-3">{o.demoUntil ? t("удалится {day}", { day: day(o.demoUntil) }) : o.email ?? t("владельца нет")}</span></span>
                  <span className="lg:order-last"><State o={o} billing={!!billing} /></span>
                  <span className="tnum text-right max-lg:hidden">{num(o.people)}</span><span className="tnum text-right max-lg:hidden">{num(o.ai)}</span><span className="tnum text-right max-lg:hidden">{num(o.tasks)}</span><span className="tnum text-right max-lg:hidden">{usd(o.cost)}</span>
                  <span className="pl-5 text-ink-2 max-lg:hidden">{o.seenAt ? ago(o.seenAt) : t("не заходили")}</span>
                </button>
              </li>
            ))}</ul>
            {list.length === 100 && <p className="px-2 py-4 text-sm text-ink-3">{t("Показаны первые 100. Уточните поиск.")}</p>}
          </div>
        ) : <Empty icon={Building2} title="Ничего не найдено" text={text ? "Попробуйте другое слово" : "Здесь появятся компании, когда они зарегистрируются"} />}
      </Ready>
      <Modal wide open={!!open} onClose={() => setOpen(null)} title={open?.name ?? "Компания"}>{open && <Card id={open.id} billing={!!billing} close={() => setOpen(null)} />}</Modal>
    </>
  );
}

function Card({ id, billing, close }: { id: string; billing: boolean; close: () => void }) {
  return <Ready q={useOrg(id)} rows={5}>{(o) => <Inside o={o} billing={billing} close={close} />}</Ready>;
}

function Inside({ o, billing, close }: { o: OrgFull; billing: boolean; close: () => void }) {
  const t = useT(), mine = useMe().data?.orgId === o.id, [gone, setGone] = useState(false);
  const save = useAct((x: Partial<{ blocked: boolean; gift: boolean; floors: number }>) => api.patch(`/admin/orgs/${o.id}`, x), "Сохранено");
  const facts: [string, string][] = [
    ["Создана", day(o.createdAt)], ["Заходили", o.seenAt ? ago(o.seenAt) : t("не заходили")], ["ИИ-сотрудников", num(o.ai)], ["Задач за 30 дней", num(o.tasks)],
    ["Клиентов", num(o.clients)], ["Сделок", num(o.deals)], ["Документов", num(o.docs)], ["ИИ за 30 дней", usd(o.cost)],
    ["Telegram", t(o.telegram ? "подключён" : "не подключён")], ["Модели ИИ", o.models.map((m) => PROVIDERS[m.provider].label).join(", ") || t("не подключены")],
  ];
  if (gone) return <Remove o={o} back={() => setGone(false)} done={close} />;
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center gap-3"><State o={o} billing={billing} /><span className="text-sm text-ink-3">{t("Содержимое компании здесь не видно: ни клиентов, ни переписки, ни ключей.")}</span></div>
      <dl className="grid gap-x-10 sm:grid-cols-2">{facts.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 border-b border-line py-2"><dt className="text-ink-2">{t(k)}</dt><dd className="tnum min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
      <section><h3 className="mb-2 text-[24px]">{t("Люди")}</h3><ul>{o.members.map((m) => <li key={m.id} className="flex items-baseline justify-between gap-4 border-b border-line py-2"><span className="min-w-0"><b className="mr-2">{m.name}</b><span className="text-sm text-ink-3 [overflow-wrap:anywhere]">{m.email}</span></span><span className="shrink-0 text-sm text-ink-2">{t(ROLES[m.role])}</span></li>)}</ul></section>
      {o.faults.length > 0 && <section><h3 className="mb-2 text-[24px]">{t("Последние сбои ИИ")}</h3><ul>{o.faults.map((f, i) => <li key={i} className="flex justify-between gap-4 border-b border-line py-2"><span className="min-w-0 [overflow-wrap:anywhere]">{t(f.error)}</span><span className="shrink-0 text-sm text-ink-3">{ago(f.at)}</span></li>)}</ul></section>}
      {!o.demoUntil && (
        <section className="space-y-4">
          <h3 className="text-[24px]">{t("Управление")}</h3>
          {!o.live && <Field label="Этажей" hint={t("На каждом девять мест для ИИ. Сейчас нужно не меньше {n}.", { n: o.least })} className="max-w-xs">{(p) => <Select {...p} value={o.floors} disabled={save.isPending} onChange={(e) => save.mutate({ floors: Number(e.target.value) })}>{Array.from({ length: MAX_FLOORS }, (_, i) => i + 1).map((n) => <option key={n} value={n} disabled={n < o.least}>{n}</option>)}</Select>}</Field>}
          {billing && !o.live && <Toggle label="Открыть офис без оплаты" hint="Компания работает бесплатно, пока вы это не выключите" checked={o.gift} disabled={save.isPending} onChange={(gift) => save.mutate({ gift })} />}
          {mine ? <p className="text-sm text-ink-3">{t("Вы сейчас в этой компании, поэтому закрыть или удалить её отсюда нельзя.")}</p> : (
            <div className="flex flex-wrap gap-2">
              {o.blockedAt ? <Button look="go" busy={save.isPending} onClick={() => save.mutate({ blocked: false })}>{t("Снова открыть")}</Button> : (
                <Confirm title="Закрыть компанию" text="Люди не смогут работать в офисе, ИИ остановится. Данные останутся, открыть можно в любой момент." action="Закрыть компанию" onYes={() => save.mutateAsync({ blocked: true })}>{(ask) => <Button look="paper" onClick={ask}>{t("Закрыть компанию")}</Button>}</Confirm>
              )}
              <Button look="ghost" className="text-stop" onClick={() => setGone(true)}>{t("Удалить навсегда")}</Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Remove({ o, back, done }: { o: OrgFull; back: () => void; done: () => void }) {
  const t = useT(), [v, set] = useState({ name: "", password: "" }), kill = useAct(() => api.del(`/admin/orgs/${o.id}`, v), done);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); kill.mutate(); }}>
      <p>{t("Исчезнут все данные «{name}»: сотрудники, задачи, клиенты и документы. Вернуть их нельзя. Подписка прекратится сразу.", { name: o.name })}</p>
      <Field label="Название компании" hint="Впишите точно, чтобы не удалить чужую">{(p) => <Input {...p} required autoFocus autoComplete="off" value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field>
      <Field label="Ваш пароль">{(p) => <Input {...p} type="password" required autoComplete="current-password" value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field>
      <div className="flex justify-end gap-2"><Button look="ghost" onClick={back}>{t("Отмена")}</Button><Button type="submit" look="stop" busy={kill.isPending} disabled={v.name.trim() !== o.name.trim() || !v.password}>{t("Удалить навсегда")}</Button></div>
    </form>
  );
}
