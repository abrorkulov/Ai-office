"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { X, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { useT } from "@/shared/i18n";
import { buttonClass, type Look } from "./button-class";
import { roomOf } from "./rooms";

export { buttonClass };

export function Button({ look = "ink", size = "md", busy, className, children, ...p }: ComponentProps<"button"> & { look?: Look; size?: "sm" | "md" | "lg"; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} aria-busy={busy || undefined} className={buttonClass(look, size, className)}>
      {children}
    </button>
  );
}
export function IconButton({ label, className, ...p }: ComponentProps<"button"> & { label: string }) {
  const t = useT();
  return <button type="button" aria-label={t(label)} title={t(label)} {...p} className={clsx("inline-grid size-10 shrink-0 place-items-center rounded-md text-ink-2 transition-colors hover:bg-ink/8 hover:text-ink disabled:opacity-40", className)} />;
}

const FIELD = "w-full rounded-md border border-line-2 bg-ground px-3.5 text-base text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none disabled:bg-paper disabled:text-ink-3 aria-invalid:border-stop";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input {...p} className={clsx(FIELD, "h-11", className)} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea {...p} className={clsx(FIELD, "min-h-24 py-2.5 leading-relaxed", className)} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select {...p} className={clsx(FIELD, "h-11 pr-8", className)} />;

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; className?: string; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => ReactNode }) {
  const t = useT();
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{t(label)}</label>
      {children({ id, ...(error ? { "aria-invalid": true as const } : {}), "aria-describedby": hint || error ? `${id}-d` : undefined })}
      {(error || hint) && <p id={`${id}-d`} className={clsx("mt-1.5 text-sm", error ? "font-medium text-stop" : "text-ink-3")}>{error ? t(error) : typeof hint === "string" ? t(hint) : hint}</p>}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const t = useT();
  return (
    <label className={clsx("flex gap-3", hint ? "items-start" : "items-center", disabled ? "opacity-50" : "cursor-pointer")}>
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="relative h-6 w-11 shrink-0 rounded-full bg-line-2 transition-colors after:absolute after:left-1 after:top-1 after:size-4 after:rounded-full after:bg-ink after:transition-transform after:duration-200 peer-checked:bg-go peer-checked:after:bg-ground peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink" />
      <span className="leading-snug">
        <span className="font-medium">{t(label)}</span>
        {hint && <span className="mt-0.5 block text-sm text-ink-3">{t(hint)}</span>}
      </span>
    </label>
  );
}

export function Modal({ open, onClose, title, children, wide, bare, full }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; bare?: boolean; /** Во весь экран: содержимое само решает, как себя расположить. */ full?: boolean }) {
  const t = useT(), room = roomOf(usePathname());
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/65" />
        <Dialog.Content data-room={room} aria-describedby={undefined} className={full ? "fixed inset-0 z-50 flex flex-col overflow-y-auto bg-ground text-ink motion-safe:animate-[unfold_.6s_cubic-bezier(.7,0,.15,1)]" : clsx("fixed text-ink inset-x-3 bottom-3 z-50 mx-auto flex max-h-[calc(100dvh-24px)] flex-col overflow-hidden sm:bottom-auto sm:top-[max(12px,8dvh)] sm:max-h-[84dvh] motion-safe:animate-[dialog-in_.32s_var(--ease-out-soft)]", !bare && "bg-paper", wide ? "max-w-3xl" : "max-w-lg")}>
          {full ? <div className="flex items-start justify-between gap-4 px-4 pt-5 sm:px-10 sm:pt-8"><Dialog.Title className="sign text-[clamp(60px,min(9vw,15dvh),150px)]">{t(title)}</Dialog.Title><Dialog.Close asChild><IconButton label="Закрыть" className="!size-12"><X size={30} /></IconButton></Dialog.Close></div> : bare ? <Dialog.Title className="sr-only">{t(title)}</Dialog.Title> : (
            <div className="flex items-center justify-between gap-3 pb-1 pl-6 pr-3 pt-4">
              <Dialog.Title className="text-[38px]">{t(title)}</Dialog.Title>
              <Dialog.Close asChild><IconButton label="Закрыть"><X size={22} /></IconButton></Dialog.Close>
            </div>
          )}
          <div className={full ? "flex flex-1 flex-col px-4 pb-6 pt-8 sm:px-10 sm:pb-10" : clsx("min-h-0 flex-1 overflow-y-auto", !bare && "px-6 pb-6 pt-3")}>{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Кнопка, которая переспрашивает перед необратимым действием. */
export function Confirm({ title, text, action, onYes, children }: { title: string; text: string; action: string; onYes: () => Promise<unknown> | void; children: (open: () => void) => ReactNode }) {
  const t = useT();
  const [open, set] = useState(false), [busy, setBusy] = useState(false);
  return (
    <>
      {children(() => set(true))}
      <Modal open={open} onClose={() => set(false)} title={title}>
        <p className="text-ink-2">{t(text)}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button look="ghost" onClick={() => set(false)}>{t("Оставить")}</Button>
          <Button look="stop" busy={busy} onClick={async () => { setBusy(true); try { await onYes(); set(false); } finally { setBusy(false); } }}>{t(action)}</Button>
        </div>
      </Modal>
    </>
  );
}

export function Tag({ tone = "plain", children }: { tone?: "plain" | "go" | "wait" | "stop" | "ink"; children: ReactNode }) {
  const c = { plain: "bg-ink/8 text-ink-2", go: "bg-go-soft text-go", wait: "bg-sun-soft text-sun", stop: "bg-stop-soft text-stop", ink: "bg-ink text-ground" }[tone];
  return <span className={clsx("inline-flex h-6.5 items-center rounded-sm px-2 text-sm font-semibold whitespace-nowrap", c)}>{children}</span>;
}

export function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[]; label: string }) {
  const t = useT();
  return (
    <div role="group" aria-label={t(label)} className="no-bar flex w-fit max-w-full gap-1 overflow-x-auto rounded-md bg-paper p-1">
      {items.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === value} onClick={() => onChange(x.id)} className={clsx("flex h-9 items-center gap-2 rounded-sm px-3.5 font-semibold whitespace-nowrap transition-colors", x.id === value ? "bg-ink text-ground" : "text-ink-2 hover:text-ink")}>
          {t(x.label)}
          {!!x.count && <span className="tnum text-sm opacity-65">{x.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Имя комнаты вывеской: буквы поднимаются из-за края стены. */
export function Sign({ text, className, as: Tag = "h1" }: { text: string; className?: string; as?: "h1" | "h2" }) {
  return (
    <Tag key={text} aria-label={text} className={clsx("sign -mb-[0.13em] flex overflow-hidden pb-[0.19em] pt-[0.06em] text-[clamp(76px,12.5vw,196px)]", className)}>
      {[...text].map((c, i) => <span key={i} aria-hidden className="inline-block whitespace-pre motion-safe:animate-[letter_.7s_var(--ease-out-soft)_both]" style={{ animationDelay: `${280 + i * 34}ms` }}>{c}</span>)}
    </Tag>
  );
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 lg:mb-8">
      <Sign text={t(title)} />
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** Рабочая панель: заголовок, ссылка в раздел и содержимое. */
export function Panel({ title, count, more, children, className, flush }: { title: string; count?: number; more?: { href: string; label?: string }; children: ReactNode; className?: string; flush?: boolean }) {
  const t = useT();
  return (
    <section className={clsx("flex min-w-0 flex-col rounded-lg bg-paper", className)}>
      <header className="flex h-14 shrink-0 items-center gap-2.5 pl-5 pr-3">
        <h2 className="truncate py-0.5 text-[27px]">{t(title)}</h2>
        {!!count && <span className="tnum rounded-full bg-ground-2 px-2 text-sm font-semibold text-ink-2">{count}</span>}
        {more && <Link href={more.href} className="ml-auto inline-flex h-9 shrink-0 items-center rounded-sm px-2.5 text-sm font-semibold text-ink-2 hover:bg-ground-2 hover:text-ink">{t(more.label ?? "Все")}</Link>}
      </header>
      <div className={clsx("min-w-0 flex-1", flush ? "px-2 pb-2" : "px-5 pb-5")}>{children}</div>
    </section>
  );
}

/** Пустой экран: знак, одна фраза и действие. */
export function Empty({ icon: Icon, title, text, action, className }: { icon?: LucideIcon; title: string; text?: string; action?: ReactNode; className?: string }) {
  const t = useT();
  return (
    <div className={clsx("flex flex-col items-center px-5 py-10 text-center", className)}>
      {Icon && <Icon size={44} strokeWidth={1.2} className="mb-5 text-ink-2" />}
      <p className="head text-[clamp(40px,5vw,72px)] !leading-[0.9]">{t(title)}</p>
      {text && <p className="mt-2 max-w-md text-ink-2">{t(text)}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function Loading({ rows = 4, className }: { rows?: number; className?: string }) {
  const t = useT();
  return (
    <div className={clsx("space-y-3", className)} role="status" aria-label={t("Загрузка")}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-16 rounded-md bg-ground-2 motion-safe:animate-[shimmer_1.4s_ease-in-out_infinite]" style={{ animationDelay: `${i * 110}ms` }} />)}
    </div>
  );
}
export function Failed({ error, retry }: { error: unknown; retry?: () => void }) {
  const t = useT();
  return <Empty title="Не удалось загрузить" text={error instanceof Error ? error.message : undefined} action={retry && <Button onClick={retry}>{t("Повторить")}</Button>} />;
}
/** Загрузка, ошибка и данные одной строкой. */
export function Ready<T>({ q, rows, children }: { q: { data?: T; error: unknown; refetch: () => unknown }; rows?: number; children: (d: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  return q.error ? <Failed error={q.error} retry={() => void q.refetch()} /> : <Loading rows={rows} />;
}
