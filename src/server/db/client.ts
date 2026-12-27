import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import { env } from "../env";
import { logError } from "../log";
import * as schema from "./schema";

/**
 * Обычный Postgres через стандартный драйвер: Neon, Railway и любой другой хостинг — меняется только DATABASE_URL.
 * Без DATABASE_URL (локально и в тестах) поднимается PGlite — настоящий Postgres внутри процесса.
 */
export type Db = NodePgDatabase<typeof schema>;
export type Tx = PgTransaction<NodePgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");
const g = globalThis as unknown as { __db?: Promise<Db>; __dbClose?: () => Promise<void> };

/** Параметры TLS из строки подключения разбираем сами: иначе sslmode молча ослабит проверку сертификата. */
export function pgConfig(url: string, sslSetting?: "require" | "no-verify" | "disable") {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  for (const p of ["sslmode", "channel_binding", "ssl"]) u.searchParams.delete(p);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || u.hostname.endsWith(".railway.internal");
  const setting = sslSetting ?? (mode === "disable" && local ? "disable" : local ? "disable" : "require");
  return {
    connectionString: u.toString(),
    ssl: setting === "disable" ? false : { rejectUnauthorized: setting === "require" },
  } as const;
}

async function connectPg(url: string): Promise<Db> {
  const { Pool } = (await import("pg")).default;
  const pool = new Pool({
    ...pgConfig(url, env().DATABASE_SSL),
    max: env().DB_POOL_MAX,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    application_name: "office",
  });
  // разрыв простаивающего соединения не должен ронять процесс
  pool.on("error", (e) => logError("db.idle", e));
  g.__dbClose = () => pool.end();
  return drizzle(pool, { schema });
}

/**
 * Для витрины: внутри транзакции с app.seed номера записей выводятся из него по порядку, иначе они случайные.
 * Функция перекрывает системную, поэтому создаётся до таблиц.
 */
const IDS = `
  set search_path = public, pg_catalog;
  create function public.gen_random_uuid() returns uuid language plpgsql volatile as $$
  declare seed text := current_setting('app.seed', true); n int; h text;
  begin
    if coalesce(seed, '') = '' then return pg_catalog.gen_random_uuid(); end if;
    n := current_setting('app.seed_n')::int + 1;
    perform set_config('app.seed_n', n::text, true);
    h := md5(seed || ':' || n);
    return (substr(h, 1, 12) || '4' || substr(h, 14, 3) || '8' || substr(h, 18))::uuid;
  end $$;`;

const SNAPSHOT = path.join(process.cwd(), ".showcase", "db.tar.gz");
/** Слепок пустой базы с таблицами: делается перед сборкой витрины. */
export async function saveSnapshot() {
  await rm(SNAPSHOT, { force: true });
  const db = (await systemDb()) as unknown as { $client: import("@electric-sql/pglite").PGlite };
  const file = await db.$client.dumpDataDir("gzip");
  await mkdir(path.dirname(SNAPSHOT), { recursive: true });
  await writeFile(SNAPSHOT, Buffer.from(await file.arrayBuffer()));
}

async function connectLocal(): Promise<Db> {
  if (env().prod && !env().showcase) throw new Error("DATABASE_URL не задан: в продакшене нужна база Neon или Railway");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: local } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  // готовый слепок пустой базы открывается впятеро быстрее, чем новая: это первый вход гостя
  const ready = env().showcase ? await readFile(SNAPSHOT).catch(() => null) : null;
  if (ready) {
    try {
      const client = new PGlite({ loadDataDir: new Blob([ready]) });
      await client.waitReady;
      g.__dbClose = () => client.close();
      return local(client, { schema }) as unknown as Db;
    } catch (e) {
      // слепок сделан другой версией PGlite: без него дольше, но офис откроется
      logError("db.snapshot", e);
    }
  }
  const client = new PGlite();
  if (env().showcase) await client.exec(IDS);
  const db = local(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  g.__dbClose = () => client.close();
  return db as unknown as Db;
}

/** Системное подключение: вход, сессии, фоновые задачи. Данные компаний — только через tenant(). */
export function systemDb(): Promise<Db> {
  if (!g.__db) {
    const url = env().DATABASE_URL;
    g.__db = (url ? connectPg(url) : connectLocal()).catch((e) => {
      g.__db = undefined;
      throw e;
    });
  }
  return g.__db;
}

export async function closeDb() {
  await g.__dbClose?.();
  g.__db = g.__dbClose = undefined;
}

/**
 * Единственный путь к данным компании. Роль и org_id действуют только до конца транзакции (LOCAL),
 * поэтому не «протекают» в чужой запрос через пул соединений.
 */
export async function tenant<T>(orgId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await systemDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    await tx.execute(sql`set local role app_tenant`);
    return fn(tx as Tx);
  });
}

export async function runMigrations() {
  const url = env().DATABASE_URL;
  if (!url) return void (await systemDb());
  const { Pool } = (await import("pg")).default;
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new Pool({ ...pgConfig(url, env().DATABASE_SSL), max: 1, connectionTimeoutMillis: 15_000 });
  try {
    // одно соединение на весь прогон — блокировка не даст двум экземплярам мигрировать одновременно
    await pool.query("select pg_advisory_lock(727501)");
    // в базе с локалью C поиск не различает «Скидка» и «скидка»: лучше узнать об этом до запуска
    const { rows } = await pool.query<{ ok: boolean }>("select lower('Я') = 'я' as ok");
    if (!rows[0].ok) throw new Error("База создана с локалью C, поиск по-русски в ней не работает. Создайте базу с локалью C.UTF-8 или en_US.UTF-8");
    await migrate(drizzle(pool, { schema }), { migrationsFolder: MIGRATIONS });
  } finally {
    await pool.end();
  }
}

export { schema };
