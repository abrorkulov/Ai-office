import Link from "next/link";
import { T } from "@/shared/i18n";
import { buttonClass } from "@/ui/button-class";
import { Door } from "@/ui/door";

export default function NotFound() {
  return (
    <main data-room="docs" className="relative isolate grid min-h-dvh items-center gap-10 overflow-hidden bg-ground px-5 py-10 text-ink sm:px-10 lg:grid-cols-[1.15fr_1fr]">
      <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-[14dvh] bg-paper" />
      <div className="max-lg:order-last">
        <h1 className="sign text-[clamp(76px,13vw,220px)]"><T>Не та дверь</T></h1>
        <p className="mb-7 mt-6 max-w-[420px] text-lg"><T>Такой страницы нет. Возможно, её удалили или в ссылке ошибка.</T></p>
        <Link href="/app" className={buttonClass("ink", "lg")}><T>В офис</T></Link>
      </div>
      <Door shut leaf="#1a2f70" className="mx-auto mt-auto h-[min(74dvh,700px)] w-[min(38dvh,360px)] max-lg:h-[42dvh] max-lg:w-[22dvh] lg:mb-[6dvh] lg:self-end" plate={<span className="sign absolute inset-x-0 top-[15%] text-center text-[clamp(60px,15dvh,140px)] text-[#f3ebdc]">404</span>} />
    </main>
  );
}
