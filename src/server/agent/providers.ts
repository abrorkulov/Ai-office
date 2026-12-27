import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { BlockedUrlError, safeFetch } from "../security/safe-fetch";
import type { ToolDef } from "./tools";

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}
export interface StepResult {
  /** Ответ модели в родном формате: добавляется в диалог без изменений. */
  append: unknown;
  text: string;
  calls: ToolCall[];
  stop: "end" | "tool" | "refusal" | "length";
  tokensIn: number;
  tokensOut: number;
}
export interface StepRequest {
  apiKey: string;
  baseUrl: string | null;
  model: string;
  effort: "low" | "medium" | "high";
  system: string;
  tools: ToolDef[];
  transcript: unknown[];
}
export interface ToolOutcome {
  id: string;
  content: string;
  isError: boolean;
}
export interface Provider {
  start(prompt: string): unknown[];
  step(r: StepRequest): Promise<StepResult>;
  results(list: ToolOutcome[]): unknown[];
}

/** Ошибка, текст которой можно показать человеку. */
export class ProviderError extends Error {
  constructor(
    message: string,
    /** Сбой временный: через сколько секунд есть смысл попробовать снова. 0 — выбрать паузу самим. */
    public again?: number,
  ) {
    super(message);
  }
}
/** Retry-After приходит числом секунд; дату и мусор не разбираем. */
const retryAfter = (h: string | string[] | null | undefined) => { const n = Number(Array.isArray(h) ? h[0] : h); return Number.isFinite(n) && n > 0 ? Math.min(900, Math.ceil(n)) : 0; };

const FALLBACK_MODELS = new Set(["claude-opus-5-6", "claude-sonnet-5-6", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1"]);

// ───────────── Claude ─────────────
export const anthropicProvider: Provider = {
  start: (prompt) => [{ role: "user", content: prompt }],
  results: (list) => [
    { role: "user", content: list.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: r.content, is_error: r.isError })) },
  ],
  async step(r) {
    const client = new Anthropic({ apiKey: r.apiKey, timeout: 90_000, maxRetries: 1 });
    try {
      const msg = await client.beta.messages.create({
        model: r.model,
        max_tokens: 16_000,
        system: [{ type: "text", text: r.system, cache_control: { type: "ephemeral" } }],
        output_config: { effort: r.effort },
        tools: r.tools.map((t) => ({ name: t.name, description: t.description, strict: true, input_schema: t.schema as Anthropic.Beta.BetaTool.InputSchema })),
        messages: r.transcript as Anthropic.Beta.BetaMessageParam[],
        // отказ защитного фильтра не роняет задачу: запрос продолжает запасная модель
        ...(FALLBACK_MODELS.has(r.model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      });
      const calls = msg.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, input: (b.input ?? {}) as Record<string, unknown> }] : []));
      const stop = msg.stop_reason === "refusal" ? "refusal" : msg.stop_reason === "max_tokens" ? "length" : calls.length ? "tool" : "end";
      return {
        append: { role: "assistant", content: msg.content },
        text: msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim(),
        calls,
        stop,
        tokensIn: msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0) + (msg.usage.cache_creation_input_tokens ?? 0),
        tokensOut: msg.usage.output_tokens,
      };
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new ProviderError("Провайдер не принял API-ключ");
      if (e instanceof Anthropic.PermissionDeniedError) throw new ProviderError("У ключа нет доступа к этой модели");
      if (e instanceof Anthropic.NotFoundError) throw new ProviderError(`Модель «${r.model}» не найдена`);
      if (e instanceof Anthropic.RateLimitError) throw new ProviderError("Исчерпан лимит запросов у провайдера", retryAfter(e.headers?.get("retry-after")));
      if (e instanceof Anthropic.BadRequestError) throw new ProviderError("Провайдер отклонил запрос. Проверьте модель и баланс");
      if (e instanceof Anthropic.APIConnectionError) throw new ProviderError("Нет связи с провайдером", 0);
      if (e instanceof Anthropic.APIError) throw new ProviderError(`Провайдер ответил ошибкой ${e.status ?? ""}`.trim(), (e.status ?? 500) >= 500 ? retryAfter(e.headers?.get("retry-after")) : undefined);
      throw e;
    }
  },
};

// ───────────── OpenAI, Gemini и совместимые ─────────────
/** Адреса известных сервисов. У «совместимого» адрес свой и хранится в подключении. */
export const API: Record<"anthropic" | "openai" | "gemini" | "compatible", string | null> = {
  anthropic: null,
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  compatible: null,
};
/** Подпись хода мысли Gemini: без неё следующий запрос отклоняется, поэтому возвращаем её нетронутой. */
const extra = z.record(z.string(), z.unknown()).optional().catch(undefined);
const chatResponse = z.object({
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        message: z.object({
          content: z.string().nullish(),
          refusal: z.string().nullish(),
          extra_content: extra,
          // у Gemini номер вызова бывает пустым: тогда даём свой
          tool_calls: z.array(z.object({ id: z.string().max(200).nullish().transform((x) => x || `call_${crypto.randomUUID()}`), function: z.object({ name: z.string(), arguments: z.string() }), extra_content: extra })).nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number().nonnegative(), completion_tokens: z.number().nonnegative() }).nullish(),
});

const parseArgs = (s: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(s || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return { __invalid: true }; // схема инструмента отклонит такой вызов
  }
};

export const openAiProvider: Provider = {
  start: (prompt) => [{ role: "user", content: prompt }],
  results: (list) => list.map((r) => ({ role: "tool", tool_call_id: r.id, content: r.isError ? `Error: ${r.content}` : r.content })),
  async step(r) {
    const base = (r.baseUrl ?? API.openai!).replace(/\/+$/, "");
    const res = await safeFetch(`${base}/chat/completions`, {
      method: "POST",
      httpsOnly: true,
      maxRedirects: 0,
      timeoutMs: 120_000,
      maxBytes: 2 * 1024 * 1024,
      headers: { authorization: `Bearer ${r.apiKey}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        model: r.model,
        ...(base === API.gemini ? { reasoning_effort: r.effort } : {}),
        messages: [{ role: "system", content: r.system }, ...r.transcript],
        ...(r.tools.length ? { tools: r.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}),
      }),
    }).catch((e: unknown) => {
      throw e instanceof BlockedUrlError ? new ProviderError(e.message) : new ProviderError("Нет связи с провайдером", 0);
    });
    // Gemini на чужой ключ отвечает 400, а не 401
    if (res.status === 401 || res.status === 403 || (res.status === 400 && /valid api key|api key not valid|API_KEY_INVALID/i.test(res.body))) throw new ProviderError("Провайдер не принял API-ключ");
    if (res.status === 404) throw new ProviderError("Модель или адрес API не найдены");
    // у OpenAI пустой счёт — тоже 429, но ждать здесь бесполезно
    if (res.status === 429) throw res.body.includes("insufficient_quota") ? new ProviderError("На счёте у провайдера закончились деньги") : new ProviderError("Исчерпан лимит запросов у провайдера", retryAfter(res.headers["retry-after"]));
    if (res.status === 400) throw new ProviderError("Провайдер отклонил запрос. Проверьте модель и баланс");
    if (res.status !== 200 || res.truncated) throw new ProviderError(`Провайдер ответил ошибкой ${res.status}`, res.status >= 500 ? retryAfter(res.headers["retry-after"]) : undefined);
    let parsed: z.infer<typeof chatResponse>;
    try {
      parsed = chatResponse.parse(JSON.parse(res.body));
    } catch {
      throw new ProviderError("Провайдер вернул непонятный ответ");
    }
    const { message, finish_reason } = parsed.choices[0];
    const calls = (message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, input: parseArgs(c.function.arguments) }));
    return {
      append: { role: "assistant", content: message.content ?? null, ...(message.extra_content ? { extra_content: message.extra_content } : {}), ...(message.tool_calls?.length ? { tool_calls: message.tool_calls.map((c) => ({ ...c, type: "function" })) } : {}) },
      text: (message.content ?? "").trim(),
      calls,
      stop: message.refusal || finish_reason === "content_filter" ? "refusal" : finish_reason === "length" ? "length" : calls.length ? "tool" : "end",
      tokensIn: parsed.usage?.prompt_tokens ?? 0,
      tokensOut: parsed.usage?.completion_tokens ?? 0,
    };
  },
};

// ───────────── Пробная компания: сценарий без внешних вызовов ─────────────
type DemoMsg = { role: string; text: string; results?: string[]; callIds?: string[] };
interface Script {
  match: RegExp;
  plan: [title: string, note: string][];
  /** На каком шаге что посмотреть в данных компании: чтение настоящее. */
  look?: [tool: string, input: Record<string, unknown>];
  letter?: { to: string; subject: string; body: string };
  files: { title: string; kind: "doc" | "letter" | "table"; body: string };
  end: string;
}
const EMAIL = "Hello!\n\nFrom 1 January there will be two plans instead of three: Start and Team. Your price stays the same until the end of the period you have paid for.\n\nThe table on the pricing page helps you choose. If you have questions, just reply to this email.";
const SCRIPTS: Script[] = [
  {
    match: /sales|продаж/i, look: ["search_contacts", { query: "" }],
    plan: [["Stalled deals", "Found the deals with no reply for a while"], ["Why they paused", "Checked the notes and the latest dates"], ["Client email", "The email is ready to send"], ["Next step", "Every deal has a date"]],
    letter: { to: "Edgar Voss", subject: "Routes for couriers: start with two districts", body: "Hello Edgar,\n\nNine days ago we sent you the estimate for the routes. If the price is a concern, we can start with two districts and look at the savings in a month.\n\nWould Thursday work for a call?" },
    files: { title: "Deals: what to do this week", kind: "table", body: "| Deal | Silent for | Next step | By |\n|---|---|---|---|\n| Routes for couriers | 9 days | Offer to start with two districts | Thursday |\n| Online booking for patients | 4 days | Send a sample booking screen | Wednesday |\n| Booking without agents | 3 days | Ask how many rooms they have | Friday |" },
    end: "Three deals need attention. Nearby Delivery comes first: the email is ready. Dates are in the table.",
  },
  {
    match: /market|analyst|рынк|аналитик/i, look: ["search_docs", { query: "plan", id: "" }],
    plan: [["Our terms", "Took our plans from the documents"], ["Competitor prices", "Collected three offers"], ["Comparison table", "Put everything into one table"], ["Conclusion", "Named where we cost more and why"]],
    files: { title: "Plan comparison", kind: "table", body: "| | We | Competitor A | Competitor B |\n|---|---|---|---|\n| Price a month | $149 | $110 + per person | $190 |\n| People in the team | no limit | up to 5 | up to 20 |\n| Approvals | yes | no | yes |\n| Yearly discount | 15% | 10% | none |\n\nOnly A is cheaper, but from the sixth person it costs more." },
    end: "We cost more than one competitor at the start and less than both for a team of six or more.",
  },
  {
    match: /editor|редактор/i, look: ["search_docs", { query: "plan", id: "" }],
    plan: [["Facts", "Checked prices and dates against the documents"], ["Draft", "The first version is ready"], ["Edit", "Removed filler and promises"]],
    letter: { to: "Clients", subject: "Our plans change in January", body: EMAIL },
    files: { title: "Email about the new plans", kind: "letter", body: `Subject: Our plans change in January\n\n${EMAIL}` },
    end: "The email is ready: short, with no discount promises.",
  },
  {
    match: /support|поддержк/i, look: ["search_docs", { query: "refund", id: "" }],
    plan: [["Client questions", "Went through the inbox"], ["Rules", "Checked the refunds document"], ["Replies", "The drafts are ready"]],
    letter: { to: "Daniel", subject: "Your refund", body: "Hello Daniel,\n\nYou can get a refund within 14 days of the first payment if you have not connected your own models yet. I have passed your request to a manager and you will hear back within one working day." },
    files: { title: "Answers to this week’s questions", kind: "doc", body: "Can I get a refund?\nYes, within 14 days of the first payment. A manager decides.\n\nWhere is the data stored?\nIn the company database. Data of different companies never mixes.\n\nCan I pay for a year?\nYes, with 15% off." },
    end: "Three answers are ready. A person decides on Daniel’s refund.",
  },
  {
    match: /monitoring|мониторинг/i, look: ["site_status", {}],
    plan: [["Website status", "Looked at the checks for 24 hours"], ["Night outage", "Found the time and the response code"], ["What to check", "Made a short list"]],
    files: { title: "Websites in 24 hours", kind: "doc", body: "The website and the checkout worked without failures.\n\nThe client area answered with code 503 once. The next check was fine.\n\nTo check: the client area server log for that time and free disk space." },
    end: "One short outage in the client area. Everything responds now.",
  },
  {
    match: /recruit|рекрут/i, look: ["search_docs", { query: "support", id: "" }],
    plan: [["Who we need", "Collected the requirements"], ["Vacancy text", "The draft is ready"], ["Interview questions", "Questions about the work itself"]],
    files: { title: "Vacancy: support specialist", kind: "doc", body: "Support specialist, remote, evening shifts\n\nWhat you do: answer clients in Telegram and email, check AI replies, pass hard cases to developers.\n\nWhat we need: clear writing, patience, a year of work with clients.\n\nInterview questions\n1. Tell us about your hardest client request.\n2. When did you say no to a client, and how?\n3. What do you do when you don’t know the answer?" },
    end: "The vacancy and the questions are ready. A person has to name the salary range.",
  },
];
const PLAIN: Script = {
  match: /./, look: ["search_docs", { query: "", id: "" }],
  plan: [["What we know", "Looked through the company documents"], ["Draft", "Put together the first version"], ["Check", "Compared it with the rules"]],
  files: { title: "Result", kind: "doc", body: "" },
  end: "Done, the result is in the documents.",
};
const REFUND = /refund|money back|верн|возврат/i;
const REPLIES: { match: RegExp; text: [string, string] }[] = [
  { match: REFUND, text: ["You can get a refund within 14 days of the first payment if you haven’t connected your own models yet. I’ll pass your request to a manager, you’ll hear back within one working day.", "Yes, a refund is possible within 14 days of the first payment. Send us the invoice number and a manager will check it today."] },
  { match: /details|invoice|pay|реквизит|счёт|оплат/i, text: ["Thank you! We’ll prepare the invoice the same day we get your billing details. Paying for a year is 15% off.", "Good, we’re waiting for the details. If it’s easier, send your company card as a file and we’ll copy everything ourselves."] },
  { match: /./, text: ["Thank you for your message! I’ll check the details and reply today.", "Got it. How many people will use the workspace? Then we can name an exact price."] },
  { match: /(?:)/, text: ["Hello! How can we help?", "Hello! Tell us what matters most to you right now."] },
];
/** Пауза между шагами: в пробной компании модель не думает, а человек должен успеть увидеть ход работы. */
const pause = (ms: number) => (process.env.NODE_ENV === "test" ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));

/** Проходит настоящий цикл задачи (план → шаги → одобрение → результат), не обращаясь к ИИ. */
export const demoProvider: Provider = {
  start: (prompt) => [{ role: "user", text: prompt } satisfies DemoMsg],
  results: (list) => [{ role: "tool", text: "", results: list.map((r) => (r.isError ? `declined: ${r.content}` : r.content)) } satisfies DemoMsg],
  async step(r) {
    const log = r.transcript as DemoMsg[];
    const turns = log.filter((m) => m.role === "assistant").length;
    const has = (n: string) => r.tools.some((t) => t.name === n);
    const did = (n: string) => log.some((m) => m.role === "assistant" && m.text === n);
    const last = log.at(-1)?.results ?? [];
    const call = (name: string, input: Record<string, unknown>): StepResult => {
      const id = `demo_${crypto.randomUUID()}`;
      return { append: { role: "assistant", text: name, callIds: [id] } satisfies DemoMsg, text: "", calls: [{ id, name, input }], stop: "tool", tokensIn: 0, tokensOut: 0 };
    };
    const end = (text: string): StepResult => ({ append: { role: "assistant", text } satisfies DemoMsg, text, calls: [], stop: "end", tokensIn: 0, tokensOut: 0 });
    const parsed = (s?: string): unknown => {
      try {
        return JSON.parse(s ?? "null");
      } catch {
        return null;
      }
    };
    const ask = log[0]?.text ?? "";
    const title = ask.split("\n").find((l) => l.startsWith("Task:"))?.slice(5).trim() ?? "";

    // руководитель: смотрит загрузку, раздаёт свободным, потом собирает общий результат
    if (has("delegate_task")) {
      await pause(2800);
      if (ask.startsWith("All parts")) {
        if (has("save_result") && !did("save_result")) return call("save_result", { title: "Overall result", kind: "doc", body: ask.split("\n\n").slice(1, -1).join("\n\n").slice(0, 8000) || "The parts are ready." });
        return end("All parts are done and put into one document. Check the email and the table before sending.");
      }
      if (turns === 0) return call("team_status", {});
      if (turns === 1) {
        const team = parsed(last[0]);
        const free = (Array.isArray(team) ? (team as { name: string; free: boolean; title: string }[]) : []).filter((p) => p.free).slice(0, 3);
        if (!free.length) return end("Everyone is busy right now. Set the task again when someone is free.");
        const ids = free.map(() => `demo_${crypto.randomUUID()}`);
        return {
          append: { role: "assistant", text: "delegate_task", callIds: ids } satisfies DemoMsg, text: "", stop: "tool", tokensIn: 0, tokensOut: 0,
          calls: free.map((p, i) => ({ id: ids[i], name: "delegate_task", input: { assignee: p.name, title: `${(title || ask).slice(0, 120)}: ${p.title.toLowerCase()}`, brief: "Do your part and save the result.", priority: "normal" } })),
        };
      }
      return end(`I split the task into parts: ${last.length}. I’ll put the result together when they are ready.`);
    }

    const role = r.system.split("\n")[0];
    const s = SCRIPTS.find((x) => x.match.test(role)) ?? PLAIN;
    if (has("make_plan")) {
      await pause(turns === 0 ? 1200 : 3200);
      if (!did("make_plan")) return call("make_plan", { plan: s.plan.map((x) => x[0]) });
      if (did("save_result")) return end(s.end);
      if (s.look && has(s.look[0]) && !did(s.look[0])) return call(s.look[0], s.look[1]);
      const passed = log.filter((m) => m.role === "assistant" && m.text === "finish_step").length;
      if (s.letter && passed >= 2 && has("draft_message") && !did("draft_message")) return call("draft_message", s.letter);
      const arrived = log.some((m) => m.results?.some((x) => /"now":null/.test(x)));
      if (!arrived) return call("finish_step", { note: s.plan[passed]?.[1] ?? "Done" });
      const mine = s === PLAIN || !s.files.body;
      return call("save_result", mine ? { title: (title || "Result").slice(0, 160), kind: "doc", body: `${title}\n\nThe plan, approvals and log are real. This text is prepared in advance: a trial company has no model connected.` } : s.files);
    }

    // ответ клиенту в мессенджере: сверяется с документами и предлагает текст человеку
    if (has("reply_client")) {
      const words = ask.match(/<<<\n([\s\S]*?)\n>>>/)?.[1].split("\n").filter((l) => l.startsWith("Client:")).at(-1) ?? "";
      const hint = ask.match(/A person asks you to mention: (.*)/)?.[1] ?? "";
      const tried = log.filter((m) => m.role === "assistant" && m.text === "reply_client").length;
      await pause(1600);
      if (turns === 0) return call("search_docs", { query: REFUND.test(words) ? "refund" : "pay", id: "" });
      if (!tried || last[0]?.startsWith("declined")) {
        const text = REPLIES.find((x) => x.match.test(words))!.text[Math.min(tried, 1)];
        return tried > 2 ? end("I couldn’t find the right reply. Please write it yourself.") : call("reply_client", { text: hint ? `${text}\n\n${hint}` : text });
      }
      return end("The reply is passed on.");
    }

    // разговор: вопрос про правила компании — сначала документы
    await pause(1200);
    const topic = ask.match(/plan|discount|refund|pric|cancel|pay|тариф|скидк|возврат|цен|отмен|оплат/i)?.[0];
    if (topic && has("search_docs")) {
      if (turns === 0) return call("search_docs", { query: topic.toLowerCase(), id: "" });
      const found = parsed(last[0]);
      const list = Array.isArray(found) ? (found as { title: string; excerpt: string }[]) : [];
      return end(list.length ? `Found in the documents: ${list.slice(0, 3).map((d) => d.title).join(", ")}.\n\n${list[0].excerpt}` : "There is nothing about this in the documents. Add one and I’ll answer from it.");
    }
    if (turns === 0 && s.look && has(s.look[0])) return call(s.look[0], s.look[1]);
    return end(`${s.end} If you need the whole job done, set a task: you’ll see every step.`);
  },
};
