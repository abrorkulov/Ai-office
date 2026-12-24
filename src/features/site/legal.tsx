import Link from "next/link";
import { env } from "@/server/env";
import { Logo } from "@/ui/logo";
import type { RoomId } from "@/ui/rooms";

export interface Clause { title: string; text: string[] }
const PAGES = [["/privacy", "Privacy"], ["/terms", "Terms"], ["/security", "Security"]] as const;
export const operator = () => env().LEGAL_NAME ?? "the operator of this installation";

/**
 * Условия, конфиденциальность и безопасность: длинный лист на стене. Тексты только на английском,
 * чтобы у документа была одна версия. Описывают то, что код делает на самом деле.
 */
export function LegalPage({ room, title, lead, clauses }: { room: RoomId; title: string; lead: string; clauses: Clause[] }) {
  const { LEGAL_NAME, SUPPORT_EMAIL } = env();
  return (
    <div data-room={room} lang="en" className="min-h-dvh bg-ground text-ink">
      <header className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5 sm:px-10">
        <Link href="/"><Logo /></Link>
        <nav aria-label="Legal" className="flex gap-5 font-semibold">{PAGES.map(([href, name]) => <Link key={href} href={href} aria-current={name === title ? "page" : undefined} className="underline-offset-4 hover:underline aria-[current]:underline">{name}</Link>)}</nav>
      </header>
      <main className="mx-auto grid max-w-[1500px] gap-x-12 gap-y-8 px-5 pb-16 pt-6 sm:px-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="lg:sticky lg:top-10 lg:self-start">
          <h1 className="sign text-[clamp(84px,12vw,220px)]">{title}</h1>
          <p className="mt-7 max-w-[440px] text-[clamp(18px,1.4vw,22px)] leading-snug">{lead}</p>
          <p className="mt-6 text-ink-2">Updated December 2026</p>
          {SUPPORT_EMAIL && <p className="mt-1 text-ink-2">Questions: <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-ink underline underline-offset-4">{SUPPORT_EMAIL}</a></p>}
          {!(LEGAL_NAME && SUPPORT_EMAIL) && <p className="mt-6 max-w-[440px] rounded-md bg-sun-soft px-4 py-3 font-medium">Draft. The operator has not added their legal name and contact yet.</p>}
        </div>
        <article className="sheet px-6 py-8 shadow-[0_2px_2px_#0004,0_34px_50px_-18px_#000a] sm:px-12 sm:py-12">
          {clauses.map((c) => (
            <section key={c.title} className="border-t border-line py-6 first:border-0 first:pt-0 last:pb-0">
              <h2 className="text-[clamp(28px,2.4vw,38px)]">{c.title}</h2>
              {c.text.map((p) => <p key={p} className="mt-3 max-w-[66ch] text-[17px] leading-relaxed text-ink-2">{p}</p>)}
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
