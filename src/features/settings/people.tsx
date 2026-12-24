"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, KeyRound, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/shared/api";
import { ROLES } from "@/shared/catalog";
import { day } from "@/shared/format";
import { useT } from "@/shared/i18n";
import { Button, Confirm, Field, IconButton, Input, Modal, Ready, Select } from "@/ui/kit";
import { useAct, useMe, usePeople } from "../app/data";

type Link = { path: string; emailed?: boolean };

export function PeopleTab() {
  const t = useT(), q = usePeople(), { data: me } = useMe();
  const boss = me?.role !== "member", owner = me?.role === "owner";
  const [v, set] = useState({ email: "", role: "member" }), [link, setLink] = useState<(Link & { title: string }) | null>(null);
  const invite = useAct(() => api.post<Link>("/org/invites", v), (r) => { set({ ...v, email: "" }); setLink({ ...r, title: "Приглашение" }); });
  const role = useAct((x: { id: string; role: string }) => api.patch(`/org/people/${x.id}`, { role: x.role }), "Сохранено");
  const out = useAct((id: string) => api.del(`/org/people/${id}`)), revoke = useAct((id: string) => api.del(`/org/invites/${id}`));
  const reset = useAct((id: string) => api.post<Link>(`/org/people/${id}/reset`, {}), (r) => setLink({ ...r, title: "Новый пароль" }));
  return (
    <Ready q={q}>
      {(d) => (
        <div className="space-y-4">
          <ul className="divide-y divide-line overflow-hidden rounded-lg bg-paper">
            {d.people.map((p) => (
              <li key={p.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <div className="min-w-0 flex-1 basis-52"><p className="truncate font-bold">{p.name}</p><p className="truncate text-ink-3">{(!me?.demo && p.email) || t("в команде с {day}", { day: day(p.since) })}</p></div>
                {owner && p.role !== "owner" ? <Select aria-label={t("Роль")} className="!w-44" value={p.role} onChange={(e) => role.mutate({ id: p.userId, role: e.target.value })}><option value="member">{t(ROLES.member)}</option><option value="admin">{t(ROLES.admin)}</option></Select> : <span className="font-medium text-ink-2">{t(ROLES[p.role])}</span>}
                {owner && p.role !== "owner" && <IconButton label="Ссылка для нового пароля" onClick={() => reset.mutate(p.userId)}><KeyRound size={18} /></IconButton>}
                {boss && p.role !== "owner" && p.userId !== me?.userId && <Confirm title="Убрать из компании?" text="Человек потеряет доступ сразу. Его задачи и документы останутся." action="Убрать" onYes={() => out.mutateAsync(p.userId).catch(() => {})}>{(ask) => <IconButton label="Убрать" onClick={ask}><X size={19} /></IconButton>}</Confirm>}
              </li>
            ))}
          </ul>
          {boss && !me?.demo && (
            <>
              <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="mb-4 text-[27px]">{t("Позвать человека")}</h2>
                <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); invite.mutate(); }}><Field label="Почта" className="min-w-56 flex-1">{(p) => <Input {...p} type="email" required value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} />}</Field><Field label="Роль" className="w-44">{(p) => <Select {...p} value={v.role} onChange={(e) => set({ ...v, role: e.target.value })}><option value="member">{t(ROLES.member)}</option>{owner && <option value="admin">{t(ROLES.admin)}</option>}</Select>}</Field><Button type="submit" busy={invite.isPending}>{t("Позвать")}</Button></form>
                {d.invites.length > 0 && <ul className="mt-4 space-y-1">{d.invites.map((i) => <li key={i.id} className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate">{i.email} <span className="text-ink-3">{t("ждём до {day}", { day: day(i.expiresAt) })}</span></span><Button look="ghost" size="sm" onClick={() => revoke.mutate(i.id)}>{t("Отозвать")}</Button></li>)}</ul>}
              </section>
              <JoinLink show={(r) => setLink({ ...r, title: "Ссылка для команды" })} />
            </>
          )}
          {me?.demo && <p className="rounded-md bg-sun-soft px-4 py-3 font-medium">{t("В пробной компании приглашать людей нельзя.")}</p>}
          <Modal open={!!link} onClose={() => setLink(null)} title={link?.title ?? ""}>{link && <><p className="text-ink-2">{t(link.emailed ? "Письмо отправлено. Ссылку можно передать и самому:" : "Скопируйте ссылку и передайте человеку. Второй раз мы её не покажем.")}</p><CopyRow text={`${location.origin}${link.path}`} /></>}</Modal>
        </div>
      )}
    </Ready>
  );
}

export function CopyRow({ text }: { text: string }) {
  const t = useT();
  return <div className="mt-4 flex gap-2"><Input readOnly aria-label={t("Ссылка")} value={text} onFocus={(e) => e.target.select()} /><Button onClick={() => navigator.clipboard.writeText(text).then(() => toast.success(t("Скопировано")), () => toast.error(t("Не удалось скопировать")))}><Copy size={18} />{t("Скопировать")}</Button></div>;
}

function JoinLink({ show }: { show: (r: Link) => void }) {
  const t = useT();
  const { data } = useQuery({ queryKey: ["join"], queryFn: () => api.get<{ enabled: boolean; domain: string | null }>("/org/join-link") });
  const [domain, set] = useState("");
  const make = useAct(() => api.post<Link>("/org/join-link", { domain: domain.trim() }), show), off = useAct(() => api.del("/org/join-link"));
  return (
    <section className="rounded-lg bg-paper p-5 sm:p-6"><h2 className="text-[27px]">{t("Общая ссылка")}</h2>
      <p className="mb-4 mt-1 text-ink-2">{t(data?.enabled ? "Ссылка работает: по ней коллеги сами создают аккаунты. Новая ссылка отключит старую." : "Одна ссылка на всю команду: коллеги сами создают аккаунты.")}{data?.domain && ` ${t("Только адреса @{domain}", { domain: data.domain })}.`}</p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); make.mutate(); }}><Field label="Только почта с этого домена" className="min-w-56 flex-1">{(p) => <Input {...p} placeholder="company.uz" value={domain} onChange={(e) => set(e.target.value)} />}</Field><Button look="soft" type="submit" busy={make.isPending}>{t(data?.enabled ? "Заменить ссылку" : "Создать ссылку")}</Button>{data?.enabled && <Button look="ghost" className="!text-stop" busy={off.isPending} onClick={() => off.mutate()}>{t("Отключить")}</Button>}</form>
    </section>
  );
}
