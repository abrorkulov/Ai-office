"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Download, LogOut, Trash2 } from "lucide-react";
import { api } from "@/shared/api";
import { LangSwitch, useI18n } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import type { Interval } from "@/shared/plan";
import { Button, buttonClass, Ready } from "@/ui/kit";
import { Logo } from "@/ui/logo";
import { Tower } from "@/ui/tower";
import { useAct, useEnter, useMe, usePlan, type Me, type Plan } from "../app/data";
import { DeleteCompany } from "../settings/account";
import { Every, Floors, Price } from "./floors";

/** Компанию закрыл сервис: данные целы, но работать в ней нельзя. */
export function Closed() {
  const { t } = useI18n(), me = useMe().data, enter = useEnter(), others = me?.orgs.filter((o) => o.id !== me.orgId) ?? [];
  return (
    <main data-room="docs" className="wall flex min-h-dvh flex-col justify-center gap-6 bg-ground px-5 py-10 text-ink sm:px-10">
      <h1 className="max-w-[14ch] text-[clamp(52px,8vw,110px)] !leading-[0.9]">{t("Компания закрыта")}</h1>
      <p className="max-w-[520px] text-[19px]">{t("«{name}» закрыта поддержкой сервиса. Данные целы. Напишите в поддержку, чтобы узнать причину.", { name: me?.orgName ?? "" })}</p>
      <div className="flex flex-wrap gap-2">
        {others.map((o) => <Button key={o.id} busy={enter.isPending} onClick={() => enter.mutate(o.id)}>{t("Перейти в «{name}»", { name: o.name })}</Button>)}
        {me?.superadmin && <Link href="/admin-shtat" className={buttonClass("paper")}>{t("Управление сервисом")}</Link>}
        <Button look="paper" onClick={() => void api.post("/auth/logout").finally(() => openFresh("/"))}>{t("Выйти")}</Button>
      </div>
    </main>
  );
}

/** Компания создана, но офис ещё не оплачен: владелец выбирает этажи, остальные ждут его. */
export function PayGate() {
  const me = useMe(), plan = usePlan();
  return (
    <div data-room="clients" className="wall min-h-dvh bg-ground text-ink">
      {me.data && plan.data ? <Lobby me={me.data} d={plan.data} /> : <div className="p-10">{me.error ? <Ready q={me} rows={5}>{() => null}</Ready> : <Ready q={plan} rows={5}>{() => null}</Ready>}</div>}
    </div>
  );
}

function Lobby({ me, d }: { me: Me; d: Plan }) {
  const { t } = useI18n(), paid = useSearchParams().get("paid"), [failed, fail] = useState(false), [del, setDel] = useState(false);
  const [n, set] = useState(Math.max(d.least, d.plan ? d.floors : 1)), [every, setEvery] = useState<Interval>(d.plan?.every ?? "month");
  const wait = !!paid && !failed, was = !!d.plan;
  const enter = useEnter();
  const pay = useAct(() => api.post<{ url: string }>("/billing/checkout", { floors: n, every }), (r) => openFresh(r.url));
  useEffect(() => {
    // банк подтверждает платёж несколько секунд; остальные ждут, пока владелец оплатит
    let on = true, id: ReturnType<typeof setTimeout>;
    const look = async () => {
      try {
        if (wait && d.owner) {
          const r = await api.post<{ state: string }>("/billing/sync", { checkout: paid });
          if (r.state === "done") return openFresh("/app");
          if (r.state === "failed" && on) return fail(true);
        } else if ((await api.get<Me>("/me")).open) return openFresh("/app");
      } catch { /* нет связи — попробуем ещё раз */ }
      if (on) id = setTimeout(look, wait ? 2500 : 10_000);
    };
    id = setTimeout(look, wait ? 300 : 10_000);
    return () => { on = false; clearTimeout(id); };
  }, [paid, wait, d.owner]);
  const link = "inline-flex items-center gap-2 font-semibold underline-offset-4 hover:underline";
  return (
    <div className="relative grid min-h-dvh overflow-hidden lg:grid-cols-[minmax(520px,0.95fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-5 sm:px-10">
        <header className="flex items-center justify-between gap-4 py-5"><Link href="/"><Logo /></Link><LangSwitch /></header>
        <main className="flex flex-1 flex-col justify-center py-6">
          <h1 className="sign text-[clamp(76px,min(10.5vw,19dvh),190px)]">{t(wait ? "Открываем" : was ? "Закрыто" : "Въезжайте")}</h1>
          {wait ? <p className="mt-6 max-w-[440px] text-[19px]" aria-live="polite">{t("Банк подтверждает платёж. Офис откроется сам, это займёт несколько секунд.")}</p> : !d.owner ? (
            <p className="mt-6 max-w-[440px] text-[19px]">{t("Офис компании «{name}» откроется, когда владелец оплатит тариф. Эта страница обновится сама.", { name: me.orgName })}</p>
          ) : (
            <>
              <p className="mt-6 max-w-[460px] text-[19px]">{t(was ? "Тариф закончился. Всё, что было в офисе «{name}», на месте и ждёт вас." : "Сколько этажей займёт «{name}»? Лишние можно убрать, новые добавить позже.", { name: me.orgName })}</p>
              <Floors n={n} set={set} min={d.least} className="mt-8" />
              <div className="mt-8"><Every every={every} set={setEvery} /></div>
              <Price n={n} every={every} className="mt-6" />
              {failed && <p role="alert" className="mt-5 font-semibold text-stop">{t("Платёж не прошёл. Деньги не списаны, попробуйте ещё раз.")}</p>}
              <Button size="lg" className="mt-7 w-fit !px-8" busy={pay.isPending || pay.isSuccess} onClick={() => pay.mutate()}>{t("Оплатить и открыть офис")}<ArrowRight size={20} /></Button>
              <p className="mt-4 max-w-[440px] text-sm text-ink-2">{t("Оплату принимает Polar: номер карты к нам не попадает. Отменить можно в любой день, офис доработает оплаченный срок.")}</p>
            </>
          )}
        </main>
        <footer className="flex flex-wrap items-center gap-x-6 gap-y-3 pb-6 pt-4 text-sm">
          {me.orgs.filter((o) => o.id !== me.orgId).map((o) => <button key={o.id} type="button" className={link} onClick={() => enter.mutate(o.id)}>{t("Перейти в «{name}»", { name: o.name })}</button>)}
          {d.owner && was && <a href="/api/export/all" className={link}><Download size={16} />{t("Забрать данные")}</a>}
          {d.owner && !wait && <button type="button" className={link} onClick={() => setDel(true)}><Trash2 size={16} />{t("Удалить компанию")}</button>}
          <button type="button" className={link} onClick={() => void api.post("/auth/logout").finally(() => openFresh("/"))}><LogOut size={16} />{t("Выйти")}</button>
        </footer>
      </div>
      <Tower floors={wait || !d.owner ? Math.max(1, d.floors) : n} lit={!d.owner && !wait ? 0 : undefined} onPick={d.owner && !wait ? set : undefined} pickLabel={(x) => t("Взять этажей: {n}", { n: x })} className="max-lg:order-first max-lg:mx-5 max-lg:h-[42dvh] max-lg:mt-4 lg:my-[4dvh] lg:mr-[3vw]" />
      <DeleteCompany me={me} open={del} onClose={() => setDel(false)} />
    </div>
  );
}
