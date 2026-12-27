import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { call, company } from "./helpers";
import { closeDb } from "@/server/db/client";
import { openAiProvider } from "@/server/agent/providers";
import { decodeText } from "@/shared/decode";
import * as connections from "@/app/api/connections/route";

const sent = vi.hoisted(() => ({ list: [] as { url: string; auth: string; body: Record<string, unknown> }[], next: { status: 200, body: "" } }));
vi.mock("@/server/security/safe-fetch", async (orig) => ({
  ...(await orig<typeof import("@/server/security/safe-fetch")>()),
  safeFetch: async (url: string, o: { headers: Record<string, string>; body: string }) => {
    sent.list.push({ url, auth: o.headers.authorization, body: JSON.parse(o.body) });
    return { ...sent.next, headers: {}, truncated: false };
  },
}));
const answer = (message: object, status = 200) => { sent.next = { status, body: JSON.stringify({ choices: [{ finish_reason: "stop", message }], usage: { prompt_tokens: 7, completion_tokens: 3 } }) }; };
beforeEach(() => { sent.list.length = 0; answer({ content: "ready" }); });
afterAll(closeDb);

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/openai";
const KEY = "test-gemini-key-000000";
const step = (transcript: unknown[] = openAiProvider.start("Привет")) => openAiProvider.step({ apiKey: KEY, baseUrl: GEMINI, model: "gemini-helium", effort: "low", system: "s", tools: [], transcript });

describe("Gemini", () => {
  it("идёт на адрес Google с усилием и ключом в заголовке", async () => {
    expect(await step()).toMatchObject({ text: "ready", stop: "end", tokensIn: 7, tokensOut: 3 });
    expect(sent.list[0]).toMatchObject({ url: `${GEMINI}/chat/completions`, auth: `Bearer ${KEY}`, body: { model: "gemini-helium", reasoning_effort: "low" } });
    expect(sent.list[0].url).not.toContain(KEY);
  });
  it("возвращает подпись хода мысли и сам даёт номера вызовам без номера", async () => {
    const sign = { google: { thought_signature: "подпись" } };
    answer({ content: null, tool_calls: [{ id: "", function: { name: "a", arguments: "{}" }, extra_content: sign }, { function: { name: "b", arguments: '{"x":1}' } }] });
    const r = await step();
    expect(r.stop).toBe("tool");
    expect(r.calls.map((c) => c.name)).toEqual(["a", "b"]);
    expect(new Set(r.calls.map((c) => c.id)).size).toBe(2);
    const kept = r.append as { tool_calls: { id: string; type: string; extra_content?: unknown }[] };
    expect(kept.tool_calls[0]).toMatchObject({ id: r.calls[0].id, type: "function", extra_content: sign });
    // ответ инструмента находит свой вызов
    expect(openAiProvider.results([{ id: r.calls[1].id, content: "ок", isError: false }])).toEqual([{ role: "tool", tool_call_id: kept.tool_calls[1].id, content: "ок" }]);
  });
  it("неверный ключ называет ключом, хотя Google отвечает 400", async () => {
    sent.next = { status: 400, body: '[{"error":{"message":"API key not valid. Please pass a valid API key."}}]' };
    await expect(step()).rejects.toThrow("Провайдер не принял API-ключ");
  });
  it("нерабочий ключ не сохраняется, рабочий сохраняется", async () => {
    await company("Гемини");
    const plug = () => call(connections.POST, { body: { provider: "gemini", label: "Gemini", key: KEY, model: "gemini-helium" } });
    sent.next = { status: 400, body: "API key not valid" };
    const bad = await plug();
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.data)).not.toContain(KEY);
    expect((await call(connections.GET)).data).toEqual([]);
    answer({ content: "ready" });
    expect((await plug()).status).toBe(200);
    const [c] = (await call(connections.GET)).data;
    expect(c).toMatchObject({ provider: "gemini", defaultModel: "gemini-helium" });
    expect(JSON.stringify(c)).not.toContain(KEY);
  });
});

describe("текст из файла", () => {
  it("читает UTF-8, windows-1251 и UTF-16", () => {
    expect(decodeText(new TextEncoder().encode("Анна;ООО"))).toBe("Анна;ООО");
    expect(decodeText(new Uint8Array([0xc0, 0xed, 0xed, 0xe0]))).toBe("Анна");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x10, 0x04]))).toBe("А");
  });
});
