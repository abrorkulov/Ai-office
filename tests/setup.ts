import { randomBytes } from "node:crypto";
import { afterAll, vi } from "vitest";

/**
 * TEST_DATABASE_URL — прогнать те же тесты на настоящем Postgres: каждому файлу своя пустая база,
 * после тестов она удаляется. Без переменной тесты идут на Postgres в памяти (PGlite).
 */
const server = process.env.TEST_DATABASE_URL;
if (server) {
  const { Client } = (await import("pg")).default;
  const name = `shtat_test_${randomBytes(6).toString("hex")}`;
  const admin = async (sql: string) => {
    const c = new Client({ connectionString: server });
    await c.connect();
    try {
      await c.query(sql);
    } finally {
      await c.end();
    }
  };
  const url = new URL(server);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.toString();
  process.env.DB_POOL_MAX = "5";
  const { closeDb, runMigrations } = await import("@/server/db/client");
  // роль app_tenant общая на весь сервер: файлы готовят свои базы по очереди
  const turn = new Client({ connectionString: server });
  await turn.connect();
  try {
    await turn.query("select pg_advisory_lock(727502)");
    await turn.query(`create database ${name}`);
    await runMigrations();
  } finally {
    await turn.end();
  }
  // тест может дописать свои переменные окружения: пусть они прочитаются заново
  vi.resetModules();
  afterAll(async () => {
    await closeDb();
    await admin(`drop database if exists ${name} with (force)`);
  });
}
