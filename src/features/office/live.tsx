"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Still } from "@/ui/person";
import type { SceneProps } from "./scene";

const Scene = dynamic(() => import("./scene"), { ssr: false });

let webgl: boolean | null = null;
const hasWebgl = () => (webgl ??= (() => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } })());
const never = () => () => {};

/** Живой 3D-офис. Пока он грузится, а в браузере без 3D всегда, на его месте кадр из него же. */
export function LiveOffice(p: Omit<SceneProps, "onReady">) {
  const gl = useSyncExternalStore(never, hasWebgl, () => true);
  const [ready, setReady] = useState(false);
  return (
    <div className="absolute inset-0">
      {gl && <Scene {...p} onReady={setReady} />}
      <div className={clsx("pointer-events-none absolute inset-0 transition-opacity duration-1000", gl && ready && "opacity-0")}><Still className="size-full" /></div>
    </div>
  );
}
