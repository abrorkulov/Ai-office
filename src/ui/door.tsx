import clsx from "clsx";
import type { ReactNode } from "react";
import { Still } from "./person";

/**
 * Дверь в офис. Открытая распахивается на зрителя, за ней виден зал, свет ложится на пол.
 * Закрытая приоткрывается под курсором. leaf — цвет полотна.
 */
export function Door({ avatar, leaf, shut, plate, className }: { avatar?: string; leaf: string; shut?: boolean; plate?: ReactNode; className?: string }) {
  return (
    <div aria-hidden className={clsx("group/door relative [perspective:2400px]", className)}>
      <div className="absolute inset-0 overflow-hidden bg-[#120c0a] shadow-[0_0_0_14px_color-mix(in_oklab,var(--wall)_82%,#000)]">
        {!shut && <Still avatar={avatar} className="size-full object-[66%_50%]" />}
      </div>
      {!shut && <div className="absolute inset-x-0 top-full h-[22dvh] origin-top bg-[linear-gradient(rgb(255_226_178/.55),transparent)] [clip-path:polygon(0_0,100%_0,128%_100%,-28%_100%)] motion-safe:animate-[light_1.3s_.35s_var(--ease-out-soft)_both]" />}
      <div className={clsx("absolute inset-0 origin-left", shut ? "transition-transform duration-700 ease-out-soft group-hover/door:[transform:rotateY(-24deg)]" : "[transform:rotateY(-108deg)] motion-safe:animate-[swing_1.4s_.3s_cubic-bezier(.6,0,.12,1)_backwards]")} style={{ background: `linear-gradient(90deg, rgb(0 0 0 / .28), transparent 34%), ${leaf}` }}>
        <span className="absolute inset-[7%_11%_auto] h-[34%] shadow-[inset_0_0_0_2px_rgb(0_0_0/.22),inset_3px_4px_0_2px_rgb(0_0_0/.16)]" />
        <span className="absolute inset-[auto_11%_6%] h-[46%] shadow-[inset_0_0_0_2px_rgb(0_0_0/.22),inset_3px_4px_0_2px_rgb(0_0_0/.16)]" />
        <span className="absolute right-[4%] top-[50%] h-[3px] w-[13%] rounded-full bg-[#e8c98a] shadow-[0_3px_6px_rgb(0_0_0/.5)]" />
        <span className="absolute right-[4.4%] top-[calc(50%-5px)] size-[13px] rounded-full bg-[#e8c98a]" />
        {plate}
      </div>
    </div>
  );
}
