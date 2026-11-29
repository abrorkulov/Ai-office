import clsx from "clsx";

// Отдельно от kit.tsx: классы нужны и серверным страницам.
export type Look = "primary" | "plain" | "ghost" | "danger";
const LOOK: Record<Look, string> = {
  primary: "bg-brand text-white shadow-[0_1px_2px_rgb(67_67_181/0.35),inset_0_1px_0_rgb(255_255_255/0.12)] hover:bg-brand-dark",
  plain: "bg-panel text-ink border border-line-2 shadow-[0_1px_1px_rgb(10_10_11/0.04)] hover:bg-sunk",
  ghost: "text-ink-2 hover:bg-sunk hover:text-ink",
  danger: "bg-panel text-bad border border-line-2 hover:border-bad/40 hover:bg-bad-soft",
};
export const buttonClass = (look: Look = "plain", size: "sm" | "md" | "lg" = "md", extra?: string) =>
  clsx(
    "inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-[color,background-color,border-color,transform,box-shadow] duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none select-none",
    size === "sm" ? "h-7 px-2.5 text-[12.5px]" : size === "lg" ? "h-10 px-4 text-[14px]" : "h-8 px-3 text-[13px]",
    LOOK[look],
    extra,
  );
