"use client";

import { useState } from "react";
import { Cpu, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { PROVIDERS, type Provider } from "@/shared/catalog";
import { useT } from "@/shared/i18n";
import { Button, Confirm, Empty, Field, IconButton, Input, Modal, Ready, Select } from "@/ui/kit";
import { Patch } from "./wiring";
import { useAct, useChannel, useConnections, useMe, useOverview, type Connection } from "../app/data";

const label = (p: string) => PROVIDERS[p as Provider]?.label ?? p;

export function Models() {
  const t = useT(), q = useConnections(), demo = useMe().data?.demo;
  const [add, setAdd] = useState(false);
  return (
    <>
      <p className="max-w-2xl text-ink-2">{t("ИИ-сотрудники работают на вашем ключе. Мы шифруем его и больше никому не показываем: в интерфейсе видны только последние символы.")}</p>
      <Patch />
      <Ready q={q}>{(list) => demo ? <p className="text-ink-2">{t("Свой ключ можно подключить после регистрации.")}</p> : list.length ? <ul className="space-y-2">{list.map((c) => <Row key={c.id} c={c} />)}</ul> : <Empty icon={Cpu} title="Модель не подключена" text="Без неё сотрудники не могут работать. Нужен ключ Claude, OpenAI, Gemini или другого сервиса" />}</Ready>
      {!demo && <Button onClick={() => setAdd(true)}><Plus size={20} />{t("Подключить модель")}</Button>}
      <Modal open={add} onClose={() => setAdd(false)} title="Подключить модель"><Form close={() => setAdd(false)} /></Modal>
    </>
  );
}

function Row({ c }: { c: Connection }) {
  const t = useT();
  const [p, setP] = useState({ i: c.priceIn?.toString() ?? "", o: c.priceOut?.toString() ?? "" });
  const test = useAct(() => api.post<{ ok: boolean; message: string }>(`/connections/${c.id}/test`, {}), (r) => void (r.ok ? toast.success(t(r.message)) : toast.error(t(r.message))));
  const prices = useAct(() => api.post(`/connections/${c.id}/prices`, { priceIn: p.i === "" ? null : Number(p.i), priceOut: p.o === "" ? null : Number(p.o) }), "Сохранено");
  const del = useAct(() => api.del(`/connections/${c.id}`));
  return (
    <li className="rounded-lg bg-paper p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="head text-[27px]">{c.label}</p><p className="text-ink-2">{label(c.provider)} · {c.defaultModel} · <span className="tnum">…{c.keyHint}</span></p><p className="text-sm text-ink-3">{t("Сотрудников на этом ключе: {n}", { n: c.used })}</p></div>
        <div className="flex gap-1"><Button look="soft" busy={test.isPending} onClick={() => test.mutate()}>{t("Проверить")}</Button><Confirm title="Отключить модель?" text="Ключ удалится. Сотрудники, которые на нём работают, остановятся." action="Отключить" onYes={() => del.mutateAsync().catch(() => {})}>{(ask) => <IconButton label="Отключить" onClick={ask}><Trash2 size={18} /></IconButton>}</Confirm></div>
      </div>
      <form className="mt-4 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); prices.mutate(); }}>
        <Field label="$ за 1 млн токенов на вход" className="w-52">{(x) => <Input {...x} type="number" min={0} max={10000} step="any" value={p.i} onChange={(e) => setP({ ...p, i: e.target.value })} />}</Field>
        <Field label="на выход" className="w-36">{(x) => <Input {...x} type="number" min={0} max={10000} step="any" value={p.o} onChange={(e) => setP({ ...p, o: e.target.value })} />}</Field>
        <Button look="ghost" type="submit" busy={prices.isPending}>{t("Сохранить цены")}</Button>
        <p className="basis-full text-sm text-ink-3">{t("Цены нужны, чтобы считать расходы в долларах и останавливать работу по бюджету.")}</p>
      </form>
    </li>
  );
}

function Form({ close }: { close: () => void }) {
  const t = useT();
  const [v, set] = useState({ provider: "anthropic" as Provider, label: "Claude", key: "", baseUrl: "", model: PROVIDERS.anthropic.models[0] as string });
  const save = useAct(() => api.post("/connections", { ...v, baseUrl: v.provider === "compatible" ? v.baseUrl : null }), () => close());
  return (
    <form className="space-y-4" autoComplete="off" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Сервис" hint={PROVIDERS[v.provider].hint}>{(p) => <Select {...p} value={v.provider} onChange={(e) => { const x = e.target.value as Provider; set({ ...v, provider: x, label: { anthropic: "Claude", openai: "OpenAI", gemini: "Gemini", compatible: "" }[x], model: PROVIDERS[x].models[0] ?? "" }); }}>{Object.entries(PROVIDERS).map(([k, x]) => <option key={k} value={k}>{t(x.label)}</option>)}</Select>}</Field>
      <Field label="Как назвать">{(p) => <Input {...p} required maxLength={60} value={v.label} onChange={(e) => set({ ...v, label: e.target.value })} />}</Field>
      {v.provider === "compatible" && <Field label="Адрес API">{(p) => <Input {...p} type="url" required placeholder="https://…/v1" value={v.baseUrl} onChange={(e) => set({ ...v, baseUrl: e.target.value })} />}</Field>}
      <Field label="Ключ API">{(p) => <Input {...p} type="password" required autoComplete="off" value={v.key} onChange={(e) => set({ ...v, key: e.target.value })} />}</Field>
      <Field label="Модель">{(p) => <><Input {...p} required list="new-models" maxLength={100} value={v.model} onChange={(e) => set({ ...v, model: e.target.value })} /><datalist id="new-models">{PROVIDERS[v.provider].models.map((m) => <option key={m} value={m} />)}</datalist></>}</Field>
      <div className="flex justify-end"><Button look="go" type="submit" busy={save.isPending}>{t("Проверить и подключить")}</Button></div>
    </form>
  );
}

export function Telegram() {
  const t = useT(), q = useChannel(), staff = (useOverview().data?.staff ?? []).filter((c) => c.kind === "ai");
  const [v, set] = useState({ token: "", staffId: "" });
  const on = useAct(() => api.post("/channels", { token: v.token.trim(), staffId: v.staffId || staff[0]?.id }), () => { set({ token: "", staffId: "" }); toast.success(t("Бот подключён")); });
  const off = useAct(() => api.del("/channels"));
  return (
    <Ready q={q}>
      {([bot]) => bot ? (
        <div className="rounded-lg bg-paper p-6"><p className="head text-[40px]">@{bot.botName}</p><p className="mt-1">{t("Отвечает {name}. Каждый ответ уходит клиенту только после вашего разрешения.", { name: bot.staffName })}</p><Confirm title="Отключить бота?" text="Новые сообщения перестанут приходить. Старые переписки останутся." action="Отключить" onYes={() => off.mutateAsync().catch(() => {})}>{(ask) => <Button look="soft" className="mt-5" onClick={ask}>{t("Отключить")}</Button>}</Confirm></div>
      ) : (
        <div className="grid items-center gap-10 rounded-lg bg-paper p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_260px]">
          <form className="space-y-4" autoComplete="off" onSubmit={(e) => { e.preventDefault(); on.mutate(); }}>
            <p className="text-ink-2">{t("Клиенты пишут вашему боту, сообщения приходят в раздел «Сообщения». ИИ готовит ответ, отправляете его вы.")}</p>
            <Field label="Токен бота" hint="Создайте бота у @BotFather в Telegram и вставьте токен, который он пришлёт">{(p) => <Input {...p} type="password" required autoComplete="off" value={v.token} onChange={(e) => set({ ...v, token: e.target.value })} />}</Field>
            <Field label="Кто отвечает">{(p) => <Select {...p} required value={v.staffId || staff[0]?.id} onChange={(e) => set({ ...v, staffId: e.target.value })}>{staff.map((c) => <option key={c.id} value={c.id}>{c.name}, {t(c.title)}</option>)}</Select>}</Field>
            <Button look="go" type="submit" busy={on.isPending} disabled={!staff.length}>{t("Подключить бота")}</Button>
          </form>
        </div>
      )}
    </Ready>
  );
}
