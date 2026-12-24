import clsx from "clsx";

export type Look = "ink" | "go" | "stop" | "paper" | "soft" | "ghost" | "sun";
const LOOK: Record<Look, string> = {
  ink: "bg-ink text-ground hover:bg-ink/85",
  go: "bg-go text-ground hover:bg-go/85",
  stop: "bg-stop text-ground hover:bg-stop/85",
  paper: "border border-ink/55 text-ink hover:bg-ink hover:text-ground",
  soft: "bg-ground-2 text-ink hover:bg-line-2",
  ghost: "text-ink hover:bg-ink/7",
  sun: "bg-sun text-ground hover:bg-sun/85",
};
const SIZE = { sm: "h-9 px-3.5 text-sm rounded-sm", md: "h-11 px-5 text-base rounded-md", lg: "h-13 px-6 text-[17px] rounded-md" };
export const buttonClass = (look: Look = "ink", size: keyof typeof SIZE = "md", className?: string) =>
  clsx("inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45", LOOK[look], SIZE[size], className);
