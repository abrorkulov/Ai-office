"use client";

import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n";
import { report } from "@/shared/report";
import { Button } from "@/ui/kit";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT(), [id, setId] = useState<string | null>(null);
  useEffect(() => void report(error).then(setId), [error]);
  return (
    <main className="flex min-h-dvh flex-1 flex-col justify-center bg-ground px-5 py-10 text-ink sm:px-10">
      <h1 className="sign text-[clamp(64px,11vw,190px)]">{t("Что-то сломалось")}</h1>
      <p className="mt-6 max-w-[440px] text-lg">{t("Данные на месте. Попробуйте открыть страницу ещё раз")}</p>
      <p className="mb-7 mt-2 min-h-6 text-ink-3">{id && t("Код для поддержки: {id}", { id })}</p>
      <Button size="lg" className="w-fit" onClick={retry}>{t("Повторить")}</Button>
    </main>
  );
}
