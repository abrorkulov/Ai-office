/** Сообщает серверу о поломке в браузере. Не больше пяти за одну загрузку страницы, одинаковые — один раз. */
const seen = new Set<string>();

export async function report(e: unknown): Promise<string | null> {
  const err = e as { message?: string; stack?: string; digest?: string } | null;
  const message = String(err?.message ?? e).slice(0, 500);
  if (!message || seen.has(message) || seen.size >= 5) return null;
  seen.add(message);
  try {
    const res = await fetch("/api/client-error", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      // адрес без параметров и без #: там бывают одноразовые ссылки
      body: JSON.stringify({ message, digest: err?.digest?.slice(0, 100), stack: err?.stack?.slice(0, 1500), path: location.pathname.slice(0, 200) }),
    });
    return res.ok ? ((await res.json()) as { id: string }).id : null;
  } catch {
    return null;
  }
}
