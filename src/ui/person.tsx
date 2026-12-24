import Image from "next/image";
import clsx from "clsx";
import { lookOf } from "@/features/office/crew";

export const initials = (name: string) => name.replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

/** Портрет ИИ-сотрудника. Люди показаны буквами имени, чужое лицо им не приписываем. */
export function Who({ p, size = 40, className }: { p: { kind?: string | null; name?: string; avatar?: string | null }; size?: number; className?: string }) {
  const look = p.kind === "human" ? null : lookOf(p.avatar), radius = 2;
  if (!look) return <span aria-hidden className={clsx("inline-grid shrink-0 place-items-center border border-line-2 bg-ground-2 font-semibold text-ink-2", className)} style={{ width: size, height: size, borderRadius: size, fontSize: size * 0.36 }}>{initials(p.name ?? "")}</span>;
  return <span aria-hidden className={clsx("inline-block shrink-0 overflow-hidden bg-line-2", className)} style={{ width: size, height: size, borderRadius: radius }}><Image unoptimized src={`/office/portraits/${look}.webp`} alt="" width={320} height={320} className="size-full origin-[52%_34%] scale-[1.18] object-cover" /></span>;
}

/** Кадр из офиса: сотрудник за своим столом. */
export function Still({ avatar, near, className }: { avatar?: string | null; /** Крупнее: для небольших карточек. */ near?: boolean; className?: string }) {
  return <Image unoptimized aria-hidden src={`/office/still/${lookOf(avatar) ? `${avatar}${near ? "-near" : ""}` : "hall"}.webp`} alt="" width={1600} height={800} className={clsx("object-cover", className)} />;
}

