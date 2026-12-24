"use client";

import { useEffect, useState } from "react";
import { api } from "@/shared/api";
import { useT } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import { Button } from "@/ui/kit";

export function DemoButton({ look = "paper", size = "lg", className, label = "Посмотреть без регистрации" }: { look?: "paper" | "ink" | "sun" | "ghost"; size?: "md" | "lg"; className?: string; label?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  // будим сервер заранее, чтобы после нажатия не ждать его запуска
  useEffect(() => void fetch("/api/health").catch(() => {}), []);
  return (
    <span className="inline-flex flex-col gap-1.5">
      <Button look={look} size={size} busy={busy} className={className} onClick={() => { setBusy(true); setError(""); api.post("/auth/demo", {}).then(() => openFresh("/app"), (e: Error) => { setError(e.message); setBusy(false); }); }}>{t(busy ? "Собираем команду…" : label)}</Button>
      {error && <span role="alert" className="text-sm font-medium text-stop">{t(error)}</span>}
    </span>
  );
}
