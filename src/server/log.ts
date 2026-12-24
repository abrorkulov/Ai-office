import "server-only";
import { randomBytes } from "node:crypto";
import { env } from "./env";

/**
 * Ошибка в журнале сервера. В продакшене одна строка JSON: её понимают журналы Vercel и Railway.
 * Возвращает короткий код: человек называет его поддержке, по нему находится запись.
 * Параметры запросов к базе не пишем: там бывают хэши сессий и личные данные.
 */
export function logError(scope: string, e: unknown, extra: Record<string, unknown> = {}): string {
  const id = randomBytes(4).toString("hex");
  const err = e as { message?: string; name?: string; code?: string; stack?: string; digest?: string; cause?: { code?: string; message?: string } } | null;
  const code = err?.cause?.code ?? err?.code;
  const row = {
    level: "error", id, scope, ...extra,
    ...(code ? { code } : {}),
    ...(err?.digest ? { digest: err.digest } : {}),
    message: (err?.message ?? String(e)).split("\nparams:")[0].slice(0, 1000),
    ...(code ? {} : { stack: (err?.stack ?? "").split("\n").slice(1, 6).map((x) => x.trim()).join(" | ") }),
  };
  console.error(env().prod ? JSON.stringify(row) : `[${scope}] ${id} ${row.message}`, ...(env().prod ? [] : [{ ...extra, ...(code ? { code } : { stack: err?.stack }) }]));
  return id;
}
