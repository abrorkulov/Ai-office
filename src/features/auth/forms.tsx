"use client";

import clsx from "clsx";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api, ApiError } from "@/shared/api";
import type { Avatar } from "@/shared/catalog";
import { LangSwitch, T, useT } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { Door } from "@/ui/door";
import { Button, Field, Input, Loading } from "@/ui/kit";
import { Logo } from "@/ui/logo";
import { DemoButton } from "../site/demo-button";

/** Стена и дверь каждой страницы входа. */
const DOORS = {
  login: { room: "messages", leaf: "#98301a" }, register: { room: "deals", leaf: "#1a2f70" },
  join: { room: "clients", leaf: "#1b4033" }, confirm: { room: "docs", leaf: "#1a2f70" }, reset: { room: "settings", leaf: "#4d1a33" },
} as const;

/** Вход и регистрация: слева форма, справа в офис распахивается дверь. */
export function AuthShell({ title, text, children, foot, avatar, door }: { title: string; text?: ReactNode; children?: ReactNode; foot?: ReactNode; avatar?: Avatar; door: keyof typeof DOORS }) {
  const t = useT(), { room, leaf } = DOORS[door], name = t(title);
  return (
    <div data-room={room} className="wall relative isolate grid min-h-dvh overflow-hidden bg-ground text-ink lg:grid-cols-[minmax(480px,1fr)_minmax(0,1fr)]">
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[16dvh] bg-paper max-lg:hidden" />
      <div className="flex flex-col px-5 sm:px-10">
        <header className="flex items-center justify-between gap-4 py-5"><Link href="/"><Logo /></Link><LangSwitch /></header>
        <main className="flex w-full max-w-[560px] flex-1 flex-col justify-center pb-10 pt-4">
          <h1 className={clsx("sign [overflow-wrap:anywhere]", name.length > 13 ? "text-[clamp(48px,min(5.4vw,9dvh),92px)]" : "text-[clamp(68px,min(9vw,15dvh),150px)]")}>{name}</h1>
          <div className="max-w-[420px]">
            {text && <p className="mt-5 text-ink-2">{typeof text === "string" ? t(text) : text}</p>}
            <div className="mt-7 empty:hidden">{children}</div>
            {foot && <p className="mt-6 text-ink-2 [&_a]:font-semibold [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4">{foot}</p>}
          </div>
        </main>
      </div>
      <div className="relative hidden lg:block"><Door avatar={avatar} leaf={leaf} className="!absolute bottom-[9dvh] left-[30%] h-[min(80dvh,860px)] w-[min(48dvh,62%)]" /></div>
    </div>
  );
}

/** Отправка формы: ошибки полей показываются под полями, общая — над кнопкой. */
function useForm<T>(send: (v: T) => Promise<unknown>, done: string | null) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [fields, setFields] = useState<Record<string, string[]>>({});
  const submit = async (v: T) => {
    setBusy(true);
    setError("");
    setFields({});
    try {
      await send(v);
      if (done) openFresh(done);
      else setBusy(false);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fields).length) setFields(e.fields);
      else setError(e instanceof Error ? e.message : "Что-то пошло не так");
      setBusy(false);
    }
  };
  return { busy, error, err: (k: string) => fields[k]?.[0], submit };
}
function Alert({ text }: { text: string }) {
  const t = useT();
  return text ? <p role="alert" className="rounded-md bg-stop-soft px-3.5 py-2.5 font-medium text-stop">{t(text)}</p> : null;
}

export function LoginForm({ demo }: { demo: boolean }) {
  // вход ради управления сервисом возвращает туда же; других адресов ссылка не принимает
  const next = useSyncExternalStore(() => () => {}, () => (location.hash === "#admin" ? "/admin-shtat" : "/app"), () => "/app");
  const [v, set] = useState({ email: "", password: "", code: "", company: "" });
  const f = useForm<typeof v>((x) => api.post("/auth/login", { email: x.email, password: x.password, ...(x.code && { code: x.code }), ...(x.company && { company: x.company }) }), next);
  // сервер просит второй фактор только после верного пароля
  const needCode = !!f.err("code") || !!v.code;
  // аккаунт есть, а компании нет: её удалили или человека из неё убрали
  const needCompany = !!f.err("company") || !!v.company;
  return (
    <AuthShell door="login" title="Вход" foot={<><T>Компании ещё нет?</T> <Link href="/register"><T>Создать</T></Link></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(v); }}>
        <Field label="Email" error={f.err("email")}>{(p) => <Input {...p} type="email" autoComplete="email" required autoFocus value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} />}</Field>
        <Field label="Пароль" error={f.err("password")} hint={<Link href="/forgot" className="underline underline-offset-2 hover:text-ink"><T>Забыли пароль?</T></Link>}>{(p) => <Input {...p} type="password" autoComplete="current-password" required value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field>
        {needCode && <Field label="Код из приложения" error={f.err("code")} hint="Или один из резервных кодов">{(p) => <Input {...p} inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={20} value={v.code} onChange={(e) => set({ ...v, code: e.target.value })} />}</Field>}
        {needCompany && <Field label="Новая компания" error={f.err("company")}>{(p) => <Input {...p} autoFocus maxLength={80} autoComplete="organization" value={v.company} onChange={(e) => set({ ...v, company: e.target.value })} />}</Field>}
        <Alert text={f.error} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Войти</T></Button>
      </form>
      {demo && <div className="mt-2 [&>span]:w-full"><DemoButton look="ghost" className="w-full" /></div>}
    </AuthShell>
  );
}

/** Сайт показан без базы: завести компанию пока нельзя, зайти в пробную можно. */
export function RegisterSoon() {
  return (
    <AuthShell door="register" avatar="custom" title="Скоро откроемся" text="Своя компания появится чуть позже. Пробный офис уже работает: дайте ИИ задачу и посмотрите, как он её делает.">
      <DemoButton look="ink" />
    </AuthShell>
  );
}

export function RegisterForm() {
  const [v, set] = useState({ company: "", name: "", email: "", password: "" });
  const f = useForm<typeof v>((x) => api.post("/auth/register", x), "/app");
  const on = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...v, [k]: e.target.value });
  return (
    <AuthShell door="register" avatar="custom" title="Новая компания" text="Вы станете владельцем: сможете нанимать ИИ-сотрудников и звать людей." foot={<><T>Уже есть аккаунт?</T> <Link href="/login"><T>Войти</T></Link></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(v); }}>
        <Field label="Компания" error={f.err("company")}>{(p) => <Input {...p} autoComplete="organization" required autoFocus maxLength={80} value={v.company} onChange={on("company")} />}</Field>
        <Field label="Ваше имя" error={f.err("name")}>{(p) => <Input {...p} autoComplete="name" required maxLength={80} value={v.name} onChange={on("name")} />}</Field>
        <Field label="Рабочий email" error={f.err("email")}>{(p) => <Input {...p} type="email" autoComplete="email" required value={v.email} onChange={on("email")} />}</Field>
        <Field label="Пароль" error={f.err("password")} hint="Не короче 10 символов">{(p) => <Input {...p} type="password" autoComplete="new-password" required minLength={10} value={v.password} onChange={on("password")} />}</Field>
        <Alert text={f.error} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Создать компанию</T></Button>
        <Consent />
      </form>
    </AuthShell>
  );
}

/** Создавая аккаунт, человек соглашается с условиями: ссылки всегда рядом с кнопкой. */
const Consent = () => <p className="text-sm text-ink-3 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-ink"><T>Создавая аккаунт, вы принимаете</T> <Link href="/terms"><T>условия</T></Link> <T>и</T> <Link href="/privacy"><T>политику конфиденциальности</T></Link>.</p>;

/** Токен стоит после #: он не уходит на сервер вместе с адресом страницы. */
function useHashToken() {
  const [t, set] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => set(location.hash.slice(1)));
    return () => clearTimeout(id);
  }, []);
  return t;
}

export function InviteForm() {
  const t = useT();
  const token = useHashToken();
  const [info, setInfo] = useState<{ company: string; email: string; hasAccount: boolean } | null>(null), [bad, setBad] = useState("");
  const [v, set] = useState({ name: "", password: "" });
  const f = useForm<typeof v>((x) => api.post("/invites/accept", { token, name: x.name || "Сотрудник", password: x.password }), "/app");
  useEffect(() => {
    if (!token) return;
    api.post<NonNullable<typeof info>>("/invites/inspect", { token }).then(setInfo, (e: Error) => setBad(e instanceof ApiError && e.status === 400 ? "Ссылка неполная. Скопируйте её целиком" : e.message));
  }, [token]);
  // без токена в адресе сервер не спрашиваем: ссылку скопировали не целиком
  const why = token === "" ? "Ссылка неполная. Скопируйте её целиком" : bad;
  if (why) return <AuthShell door="join" title="Приглашение не открылось" text={why} foot={<Link href="/login"><T>Войти</T></Link>}>{null}</AuthShell>;
  if (!info) return <AuthShell door="join" title="Приглашение"><Loading rows={3} /></AuthShell>;
  return (
    <AuthShell door="join" avatar="recruiter" title={t("Вас зовут в «{name}»", { name: info.company })} text={t(info.hasAccount ? "У {email} уже есть аккаунт. Введите его пароль, чтобы присоединиться." : "Аккаунт будет создан для {email}.", { email: info.email })}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(v); }}>
        {!info.hasAccount && <Field label="Ваше имя" error={f.err("name")}>{(p) => <Input {...p} required autoFocus autoComplete="name" maxLength={80} value={v.name} onChange={(e) => set({ ...v, name: e.target.value })} />}</Field>}
        <Field label="Пароль" error={f.err("password")} hint={info.hasAccount ? undefined : "Не короче 10 символов"}>{(p) => <Input {...p} type="password" required autoComplete={info.hasAccount ? "current-password" : "new-password"} value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field>
        <Alert text={f.error} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Присоединиться</T></Button>
        {!info.hasAccount && <Consent />}
      </form>
    </AuthShell>
  );
}

export function JoinForm() {
  const t = useT();
  const token = useHashToken();
  const [info, setInfo] = useState<{ company: string; domain: string | null } | null>(null), [bad, setBad] = useState("");
  const [v, set] = useState({ name: "", email: "", title: "", password: "" });
  const f = useForm<typeof v>((x) => api.post("/join/accept", { ...x, token }), "/app");
  useEffect(() => {
    if (!token) return;
    api.post<NonNullable<typeof info>>("/join/inspect", { token }).then(setInfo, (e: Error) => setBad(e instanceof ApiError && e.status === 400 ? "Ссылка неполная. Скопируйте её целиком" : e.message));
  }, [token]);
  // без токена в адресе сервер не спрашиваем: ссылку скопировали не целиком
  const why = token === "" ? "Ссылка неполная. Скопируйте её целиком" : bad;
  if (why) return <AuthShell door="join" title="Ссылка не открылась" text={why} foot={<Link href="/login"><T>Войти</T></Link>}>{null}</AuthShell>;
  if (!info) return <AuthShell door="join" title="Вход в команду"><Loading rows={3} /></AuthShell>;
  const on = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...v, [k]: e.target.value });
  return (
    <AuthShell door="join" avatar="recruiter" title={t("Команда «{name}»", { name: info.company })} text="Создайте аккаунт, и у вас появятся свои задачи. Если аккаунт уже есть, введите его пароль." foot={<><T>Уже в команде?</T> <Link href="/login"><T>Войти</T></Link></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(v); }}>
        <Field label="Имя" error={f.err("name")}>{(p) => <Input {...p} required autoFocus autoComplete="name" maxLength={80} value={v.name} onChange={on("name")} />}</Field>
        <Field label="Рабочий email" error={f.err("email")} hint={info.domain ? t("Только адреса @{domain}", { domain: info.domain }) : undefined}>{(p) => <Input {...p} type="email" required autoComplete="email" value={v.email} onChange={on("email")} />}</Field>
        <Field label="Должность" error={f.err("title")}>{(p) => <Input {...p} maxLength={80} value={v.title} onChange={on("title")} />}</Field>
        <Field label="Пароль" error={f.err("password")} hint="Не короче 10 символов">{(p) => <Input {...p} type="password" required autoComplete="new-password" value={v.password} onChange={on("password")} />}</Field>
        <Alert text={f.error} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Войти в команду</T></Button>
        <Consent />
      </form>
    </AuthShell>
  );
}

export function ForgotForm({ mail }: { mail: boolean }) {
  const t = useT();
  const [email, setEmail] = useState(""), [sent, setSent] = useState(false);
  const f = useForm<string>(async (e) => { await api.post("/auth/forgot", { email: e }); setSent(true); }, null);
  // писем нет: обещать письмо нельзя, говорим, кто может помочь
  if (!mail)
    return <AuthShell door="reset" avatar="assistant" title="Новый пароль" text="Попросите владельца компании: в настройках, в разделе «Люди», он выдаст вам ссылку для нового пароля. Если владелец вы, напишите тому, кто управляет сайтом." foot={<Link href="/login"><T>Вспомнили? Войти</T></Link>} />;
  if (sent)
    return <AuthShell door="reset" avatar="assistant" title="Проверьте почту" text={t("Если {email} зарегистрирован, на него придёт ссылка для нового пароля. Она действует час.", { email })} foot={<Link href="/login"><T>Вернуться ко входу</T></Link>}>{null}</AuthShell>;
  return (
    <AuthShell door="reset" avatar="assistant" title="Новый пароль" text="Пришлём ссылку для нового пароля на почту." foot={<Link href="/login"><T>Вспомнили? Войти</T></Link>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(email); }}>
        <Field label="Email" error={f.err("email")}>{(p) => <Input {...p} type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Alert text={f.error} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Отправить ссылку</T></Button>
      </form>
    </AuthShell>
  );
}

export function ResetForm() {
  const token = useHashToken();
  const [password, set] = useState("");
  const f = useForm<string>((p) => api.post("/auth/reset", { token, password: p }), "/login");
  return (
    <AuthShell door="reset" avatar="assistant" title="Новый пароль" text="После смены все старые сеансы закончатся.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void f.submit(password); }}>
        <Field label="Новый пароль" error={f.err("password")} hint="Не короче 10 символов">{(p) => <Input {...p} type="password" required autoFocus minLength={10} autoComplete="new-password" value={password} onChange={(e) => set(e.target.value)} />}</Field>
        <Alert text={f.error || (f.err("token") ? "Ссылка неполная. Скопируйте её целиком" : "")} />
        <Button look="ink" size="lg" type="submit" busy={f.busy} className="w-full"><T>Сохранить</T></Button>
      </form>
    </AuthShell>
  );
}

/** Ссылка из письма: подтвердить почту или сменить её. По кнопке, а не сама: почтовые сканеры открывают ссылки первыми. */
export function ConfirmForm() {
  const t = useT(), token = useHashToken();
  const [done, setDone] = useState<{ kind: "verify" | "change"; email: string } | null>(null);
  const f = useForm<string>(async (x) => setDone(await api.post<NonNullable<typeof done>>("/auth/confirm", { token: x })), null);
  if (done) return <AuthShell door="confirm" title="Почта подтверждена" text={t(done.kind === "verify" ? "{email} теперь ваш адрес для входа и писем." : "Теперь вы входите с адресом {email}.", { email: done.email })}><Button size="lg" onClick={() => openFresh("/app")}><T>В офис</T></Button></AuthShell>;
  const broken = token === "" || !!f.err("token");
  return (
    <AuthShell door="confirm" title="Ваша почта" text={broken ? "Ссылка неполная. Скопируйте её целиком" : "Нажмите кнопку, и мы запомним, что этот адрес ваш."} foot={broken || f.error ? <Link href="/app"><T>Войти и запросить новое письмо</T></Link> : undefined}>
      {!broken && <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (token) void f.submit(token); }}><Alert text={f.error} /><Button size="lg" type="submit" busy={f.busy} className="w-full"><T>Подтвердить почту</T></Button></form>}
    </AuthShell>
  );
}

/** Почта ещё не подтверждена: офис закрыт, пока человек не откроет письмо. */
export function VerifyGate({ email }: { email: string }) {
  const t = useT(), [sent, setSent] = useState(false), [change, setChange] = useState(false), [v, set] = useState({ email: "", password: "" });
  const again = useForm<null>(async () => { await api.post("/me/email"); setSent(true); }, null);
  const move = useForm<typeof v>(async (x) => { await api.put("/me/email", x); setSent(true); setChange(false); }, null);
  useEffect(() => {
    // подтвердили в другой вкладке или на телефоне — дверь открывается сама
    const look = () => { if (document.visibilityState === "visible") void api.get<{ verified: boolean }>("/me").then((m) => { if (m.verified) openFresh("/app"); }, () => {}); };
    const id = setInterval(look, 5000);
    addEventListener("focus", look);
    return () => { clearInterval(id); removeEventListener("focus", look); };
  }, []);
  const to = v.email && sent ? v.email : email;
  return (
    <AuthShell door="confirm" title="Проверьте почту" text={t("Письмо со ссылкой ушло на {email}. Откройте её, и офис откроется сам.", { email: to })} foot={<button type="button" className="font-semibold text-ink underline underline-offset-4" onClick={() => void api.post("/auth/logout").finally(() => openFresh("/login"))}><T>Выйти</T></button>}>
      {change ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void move.submit(v); }}>
          <Field label="Новый email" error={move.err("email")}>{(p) => <Input {...p} type="email" required autoFocus autoComplete="email" value={v.email} onChange={(e) => set({ ...v, email: e.target.value })} />}</Field>
          <Field label="Пароль" error={move.err("password")}>{(p) => <Input {...p} type="password" required autoComplete="current-password" value={v.password} onChange={(e) => set({ ...v, password: e.target.value })} />}</Field>
          <Alert text={move.error} />
          <div className="flex gap-2"><Button type="submit" busy={move.busy}><T>Отправить ссылку</T></Button><Button look="ghost" onClick={() => setChange(false)}><T>Отмена</T></Button></div>
        </form>
      ) : (
        <div className="space-y-4"><Alert text={again.error} /><div className="flex flex-wrap gap-2"><Button busy={again.busy} disabled={sent} onClick={() => void again.submit(null)}><T>{sent ? "Письмо отправлено" : "Прислать ещё раз"}</T></Button><Button look="ghost" onClick={() => { setSent(false); setChange(true); }}><T>Другой адрес</T></Button></div></div>
      )}
    </AuthShell>
  );
}
