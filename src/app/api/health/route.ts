import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { systemDb } from "@/server/db/client";
import { json } from "@/server/http/route";
import { logError } from "@/server/log";

/** Проверка для хостинга и внешнего наблюдения: база отвечает и таблицы на месте. */
export async function GET() {
  await connection();
  const version = (process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.RAILWAY_GIT_COMMIT_SHA ?? "local").slice(0, 7);
  try {
    await (await systemDb()).execute(sql`select 1 from users limit 1`);
    return json({ ok: true, version });
  } catch (e) {
    logError("health", e);
    return json({ ok: false, version }, { status: 503 });
  }
}
