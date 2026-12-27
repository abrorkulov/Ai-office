import "server-only";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { PROVIDERS, type Provider } from "@/shared/catalog";
import { anthropicProvider, API, openAiProvider, ProviderError } from "../agent/providers";
import { decryptSecret, encryptSecret, keyHint } from "../security/crypto";
import { assertSafeUrl, BlockedUrlError } from "../security/safe-fetch";
import { schema, tenant } from "../db/client";
import { logError } from "../log";
import { HttpError, notFound } from "../http/route";
import type { Auth } from "../security/session";
import { byUser, logEvent } from "./events";

const { connections, staff, runs } = schema;

// ───── Подключения ИИ ─────

export const connectionSchema = z
  .object({
    provider: z.enum(Object.keys(PROVIDERS) as [Provider, ...Provider[]]),
    label: z.string().trim().min(1, "Назовите подключение").max(60),
    key: z.string().trim().min(8, "Ключ слишком короткий").max(400).regex(/^[\x21-\x7e]+$/, "В ключе лишние символы"),
    baseUrl: z.string().trim().max(300).nullable().default(null),
    model: z.string().trim().min(1, "Укажите модель").max(100).regex(/^[\w.:/-]+$/, "Недопустимое название модели"),
  })
  .refine((v) => v.provider !== "compatible" || !!v.baseUrl, { path: ["baseUrl"], message: "Укажите адрес API" });

export async function listConnections(a: Auth) {
  return tenant(a.orgId, (tx) =>
    tx
      .select({ id: connections.id, provider: connections.provider, label: connections.label, keyHint: connections.keyHint, baseUrl: connections.baseUrl, defaultModel: connections.defaultModel, priceIn: connections.priceIn, priceOut: connections.priceOut, createdAt: connections.createdAt, used: sql<number>`(select count(*)::int from ${staff} s where s.connection_id = ${connections.id} and s.archived_at is null)` })
      .from(connections).orderBy(asc(connections.createdAt)),
  );
}
/** Кто из ИИ на какой модели работает: по этому списку рисуется коммутация в настройках. */
export async function wiring(a: Auth) {
  return tenant(a.orgId, async (tx) => {
    const list = await tx.select({ id: staff.id, name: staff.name, title: staff.title, avatar: staff.avatar, color: staff.color, enabled: staff.enabled, connectionId: staff.connectionId, model: staff.model, effort: staff.effort }).from(staff).where(and(eq(staff.kind, "ai"), isNull(staff.archivedAt))).orderBy(asc(staff.createdAt));
    const spent = await tx.select({ id: runs.staffId, n: sql<number>`count(*)::int`, tokens: sql<number>`coalesce(sum(${runs.tokensIn} + ${runs.tokensOut}), 0)::bigint`.mapWith(Number), cost: sql<number>`coalesce(sum(${runs.costMicros}), 0)::bigint`.mapWith(Number) }).from(runs).where(gte(runs.createdAt, sql`now() - interval '30 days'`)).groupBy(runs.staffId);
    return list.map((s) => { const x = spent.find((r) => r.id === s.id); return { ...s, runs: x?.n ?? 0, tokens: x?.tokens ?? 0, cost: x?.cost ?? 0 }; });
  });
}

function addressOf(i: z.infer<typeof connectionSchema>) {
  if (i.provider !== "compatible") return null;
  try {
    return assertSafeUrl(i.baseUrl!, { httpsOnly: true }).toString().replace(/\/+$/, "");
  } catch (e) {
    throw new HttpError(400, e instanceof BlockedUrlError ? e.message : "Неверный адрес API");
  }
}
/** Самый короткий запрос к модели: проверяет ключ, адрес и название модели разом. Пустая строка — всё в порядке. */
async function trouble(c: { provider: Provider; baseUrl: string | null; model: string }, apiKey: string) {
  const p = c.provider === "anthropic" ? anthropicProvider : openAiProvider;
  try {
    await p.step({ apiKey, baseUrl: c.baseUrl ?? API[c.provider], model: c.model, effort: "low", system: "Answer in one word.", tools: [], transcript: p.start("Say: ready") });
    return "";
  } catch (e) {
    if (e instanceof ProviderError || e instanceof BlockedUrlError) return e.message;
    logError("connection", e);
    return "Нет связи с провайдером";
  }
}

/** Подключение из настроек: сначала проверяем ключ, потом сохраняем. Нерабочий ключ в компанию не попадает. */
export async function connect(a: Auth, i: z.infer<typeof connectionSchema>) {
  if (a.demo) throw new HttpError(403, "В демо подключать ключи нельзя. Создайте аккаунт компании");
  const bad = await trouble({ ...i, baseUrl: addressOf(i) }, i.key);
  if (bad) throw new HttpError(400, bad);
  return createConnection(a, i);
}

export async function createConnection(a: Auth, i: z.infer<typeof connectionSchema>) {
  if (a.demo) throw new HttpError(403, "В демо подключать ключи нельзя. Создайте аккаунт компании");
  const baseUrl = addressOf(i);
  return tenant(a.orgId, async (tx) => {
    const [r] = await tx.insert(connections).values({ orgId: a.orgId, provider: i.provider, label: i.label, baseUrl, defaultModel: i.model, keyEnc: encryptSecret(a.orgId, i.key), keyHint: keyHint(i.key) }).returning({ id: connections.id });
    // сотрудники без модели сразу начинают работать
    await tx.update(staff).set({ connectionId: r.id, model: i.model }).where(and(eq(staff.kind, "ai"), isNull(staff.connectionId), isNull(staff.archivedAt)));
    await logEvent(tx, { ...byUser(a), type: "connection.created", subject: i.label, audit: true });
    return r;
  });
}
export async function testConnection(a: Auth, id: string) {
  if (a.demo) throw new HttpError(403, "В демо внешние подключения отключены");
  const c = await tenant(a.orgId, async (tx) => (await tx.select().from(connections).where(eq(connections.id, id)))[0]);
  if (!c) throw notFound("Подключение не найдено");
  const bad = await trouble({ ...c, model: c.defaultModel }, decryptSecret(a.orgId, c.keyEnc));
  return { ok: !bad, message: bad || `Модель «${c.defaultModel}» отвечает` };
}

export async function deleteConnection(a: Auth, id: string) {
  await tenant(a.orgId, async (tx) => {
    await tx.update(staff).set({ connectionId: null }).where(eq(staff.connectionId, id));
    const [r] = await tx.delete(connections).where(eq(connections.id, id)).returning({ label: connections.label });
    if (!r) throw notFound("Подключение не найдено");
    await logEvent(tx, { ...byUser(a), type: "connection.deleted", subject: r.label, audit: true });
  });
}

export const priceSchema = z.object({ priceIn: z.number().min(0).max(10_000).nullable(), priceOut: z.number().min(0).max(10_000).nullable() });
export async function setPrices(a: Auth, id: string, p: z.infer<typeof priceSchema>) {
  await tenant(a.orgId, async (tx) => {
    const [c] = await tx.update(connections).set(p).where(eq(connections.id, id)).returning({ label: connections.label });
    if (!c) throw notFound("Подключение не найдено");
    await logEvent(tx, { ...byUser(a), type: "connection.prices", subject: c.label, audit: true });
  });
}
