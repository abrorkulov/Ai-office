import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { TEMPLATES, TASK_TOOLS, type DealStage } from "@/shared/catalog";
import { schema, type Tx } from "../db/client";
import type { PlanStep } from "../db/schema";
import { insertTask, nextRun } from "./task-core";

const { staff, contacts, deals, runs, approvals, messages, monitors, checks, notes, docs, docVersions, touches, events, channels, threads, inbox, rules, schedules } = schema;

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const DAY = 1440;
/** План, где первые `done` шагов уже закончены. */
const path = (done: number, startedMin: number, ...list: [string, string?][]): PlanStep[] =>
  list.map(([title, note], i) => ({ title, note: i < done ? (note ?? "") : "", state: i < done ? "done" : i === done ? "now" : "todo", at: i < done ? ago(startedMin - i * 4).toISOString() : null }));

const CAFE = "Grain Coffee", COURIER = "Nearby Delivery", CLINIC = "Norma Clinic", HOTEL = "Cape Hotel", STORE = "BuildList";
const NOTES: Record<string, string> = {
  [CAFE]: "Irene decides together with her business partner. Payment in two parts.",
  [COURIER]: "The price worries them. Asked us to work out the savings for two districts.",
  [CLINIC]: "Patient data has to stay in the country.",
};
/** Через сколько дней вернуться к клиенту; минус — уже просрочено. */
const NEXT: Record<string, number> = { [COURIER]: -2, [CAFE]: 0.15, [CLINIC]: 3, [HOTEL]: 6 };
const TALKS: Record<string, ["call" | "meeting" | "letter" | "note", string, number][]> = {
  [CAFE]: [["call", "They need four locations and want to start with two.", 17], ["meeting", "Showed the workspace. Irene asked for a link with the till.", 11], ["letter", "Sent the estimate for four locations.", 7], ["call", "The price is fine, now agreeing on delivery dates.", 2]],
  [COURIER]: [["call", "Couriers lose up to an hour a day on routes.", 24], ["meeting", "Went through three districts. Edgar asked for an estimate.", 18], ["letter", "Sent the proposal for $32,000.", 9]],
  [CLINIC]: [["letter", "They wrote first: patients need to book online.", 19], ["call", "Explained where the data is stored and sent the document.", 12], ["call", "Waiting for their lawyer to approve.", 4]],
  [STORE]: [["call", "Stock is kept in a spreadsheet, with mistakes every week.", 16], ["meeting", "Visited the warehouse and watched a delivery come in.", 8], ["letter", "Sent a proposal with two options.", 1]],
};

/** Наполнение пробной компании. Обычные компании начинают пустыми: выдуманных цифр там нет. */
export async function seedDemo(tx: Tx, orgId: string, userId: string) {
  const people: [key: string, name: string][] = [["ceo", "Max"], ["sales", "Vera"], ["copy", "Mark"], ["research", "Alina"], ["support", "Tim"], ["recruiter", "Rita"], ["monitor", "Gleb"], ["assistant", "Asya"]];
  const id: Record<string, string> = {};
  const nameOf: Record<string, string> = {};
  for (const [i, [key, name]] of people.entries()) {
    const t = TEMPLATES.find((x) => x.id === key)!;
    const [r] = await tx.insert(staff)
      .values({ orgId, kind: "ai", name, title: t.title, department: t.department, avatar: t.avatar, color: i + 1, instructions: t.instructions, tools: t.tools, autonomy: t.autonomy ?? "ask", effort: t.effort ?? "medium", dailyRunLimit: 60, createdAt: ago(40 * DAY - i * 3 * DAY) })
      .returning({ id: staff.id });
    id[key] = r.id;
    nameOf[key] = name;
  }
  // разные модели на разную работу: руководителю сильная, потоку коротких ответов быстрая
  await tx.update(staff).set({ model: "claude-sonnet-5-6" }).where(and(eq(staff.orgId, orgId), inArray(staff.id, [id.sales, id.copy, id.research, id.recruiter, id.assistant])));
  await tx.update(staff).set({ model: "claude-haiku-5-5" }).where(inArray(staff.id, [id.support, id.monitor]));
  await tx.update(staff).set({ tools: [...TEMPLATES.find((x) => x.id === "support")!.tools, "reply_client"] }).where(eq(staff.id, id.support));
  const online = new Date(Date.now() + 6 * 3600_000);
  for (const [key, name, title, department, presence] of [["oliver", "Oliver", "Head of sales", "sales", "working"], ["lena", "Lena", "Designer", "marketing", "focus"], ["dina", "Dina", "Accountant", "finance", "break"]] as const) {
    const [r] = await tx.insert(staff).values({ orgId, kind: "human", avatar: "human", name, title, department, presence, lastSeenAt: online }).returning({ id: staff.id });
    id[key] = r.id;
  }
  const [me] = await tx.select({ id: staff.id }).from(staff).where(and(eq(staff.orgId, orgId), eq(staff.userId, userId)));

  const clients: [string, string, string, string, DealStage, number, number][] = [
    ["Irene Sable", CAFE, "sable@example.com", "Equipment for 4 coffee shops", "negotiation", 46_000, 2],
    ["Paul Green", STORE, "green@example.com", "Warehouse stock tracking", "proposal", 15_500, 1],
    ["Leila Ahmed", CLINIC, "ahmed@example.com", "Online booking for patients", "qualified", 24_500, 4],
    ["Edgar Voss", COURIER, "voss@example.com", "Routes for couriers", "proposal", 32_000, 9],
    ["Sophie Clement", "Draft School", "clement@example.com", "Student accounts", "new", 8_500, 0],
    ["Arthur Nash", "AgroField", "nash@example.com", "Harvest reports", "won", 52_000, 6],
    ["Joanna Tate", "Oak Furniture", "tate@example.com", "Dealer catalogue", "won", 19_000, 12],
    ["Roman Bell", "Motion Garage", "bell@example.com", "Service reminders", "lost", 4_500, 14],
    ["Nina Vale", HOTEL, "vale@example.com", "Booking without agents", "qualified", 36_000, 3],
  ];
  const STEPS: DealStage[] = ["new", "qualified", "proposal", "negotiation"];
  const contactOf: Record<string, string> = {};
  for (const [name, company, email, title, stage, usd, days] of clients) {
    const at = ago(days * DAY + 200), closed = stage === "won" || stage === "lost", born = days + 15, big = usd > 17_000;
    // проигранная ушла с предложения, выигранная прошла все этапы
    const way: DealStage[] = stage === "won" ? [...STEPS, "won"] : stage === "lost" ? ["new", "qualified", "proposal", "lost"] : STEPS.slice(0, STEPS.indexOf(stage) + 1);
    const path = way.map((x, i) => ({ stage: x, at: ago((born - ((born - days) * i) / Math.max(1, way.length - 1)) * DAY + 200).toISOString() }));
    const [c] = await tx.insert(contacts).values({ orgId, name, company, email, phone: "", notes: NOTES[company] ?? "", createdAt: ago((born + (big ? 66 : 5)) * DAY), updatedAt: at, nextAt: NEXT[company] === undefined ? null : new Date(Date.now() + NEXT[company] * DAY * 60_000) }).returning({ id: contacts.id });
    contactOf[company] = c.id;
    await tx.insert(deals).values({ orgId, contactId: c.id, ownerId: usd % 1000 === 0 ? id.sales : id.oliver, title, stage, amount: usd * 100, currency: "USD", path, createdAt: ago(born * DAY), updatedAt: at, closedAt: closed ? at : null, expectedAt: closed ? null : new Date(Date.now() + ({ new: 62, qualified: 44, proposal: 27, negotiation: 9 } as Record<string, number>)[stage] * DAY * 60_000) });
    const log = TALKS[company] ?? [["call", "Introduced ourselves and explained how we work.", born], ["letter", "Sent an estimate and examples.", days + 6]];
    // прежнее общение: по нему видно, с кем говорят часто, а с кем изредка
    if (big) for (let k = 0; k < 3 + ((usd / 500) % 7); k++) log.push([(["call", "letter", "meeting", "letter"] as const)[k % 4], ["Agreed on dates and scope.", "Sent an example of a similar project.", "Showed the workspace and noted their wishes.", "Answered questions from their accountant."][k % 4], born + 4 + k * 8 + ((usd / 500) % 5)]);
    await tx.insert(touches).values(log.map(([kind, text, d], i) => ({ orgId, contactId: c.id, kind, text, authorName: i % 2 ? "Vera" : "Oliver", at: ago(d * DAY + 260 + i * 37) })));
  }

  // ───── Склад: документы людей ─────
  const base = await tx.insert(docs).values([
    { orgId, folder: "Sales", pinned: true, authorName: "Oliver", title: "Plans and discounts", createdAt: ago(20 * DAY), updatedAt: ago(2 * DAY),
      body: "Plans\n\nStart: $49 a month, up to 3 AI employees.\nTeam: $149 a month, up to 12 AI employees and shared documents.\n\nDiscounts\n\nPaying for a year: 15% off.\nNon-profits: 30% off, with a letter from the director.\nAny other discount is agreed with Oliver. AI never promises discounts." },
    { orgId, folder: "Support", authorName: "Oliver", title: "Refunds and cancellation", createdAt: ago(18 * DAY), updatedAt: ago(6 * DAY),
      body: "A subscription can be cancelled at any time. Access stays until the end of the paid period.\n\nRefund: within 14 days of the first payment, if the client has not connected their own models. A person decides on refunds, AI only drafts the reply.\n\nWe reply to clients within one working day." },
    { orgId, folder: "Support", authorName: "Lena", title: "Frequent questions", createdAt: ago(15 * DAY), updatedAt: ago(DAY),
      body: "Where is the data stored? In the company database. Data of different companies never mixes.\n\nWhich models can we connect? Claude, OpenAI and services with a compatible API. The key belongs to the company and is stored encrypted.\n\nCan we stop AI from sending emails? Yes: everything that leaves the company waits for a person to approve it." },
    { orgId, folder: "Sales", authorName: "Oliver", title: "How we run a deal", createdAt: ago(30 * DAY), updatedAt: ago(11 * DAY),
      body: "1. First call on the day of the request.\n2. Estimate within two working days.\n3. If the client is silent for five days, we write first and suggest starting small.\n4. Dina prepares the contract and the invoice." },
    { orgId, folder: "Team", authorName: "Lena", title: "Our voice", createdAt: ago(26 * DAY), updatedAt: ago(13 * DAY),
      body: "We write short and to the point.\n\nNo exclamation marks and no words like “unique”, “best” or “innovative”.\n\nNumbers beat adjectives: “40 minutes faster”, not “much faster”." },
  ]).returning({ id: docs.id, title: docs.title });
  const price = base.find((d) => d.title === "Plans and discounts")!.id;
  await tx.insert(docVersions).values([
    { orgId, docId: price, title: "Plans", authorName: "Oliver", at: ago(20 * DAY), savedAt: ago(12 * DAY), body: "Plans\n\nStart: $39 a month, up to 3 AI employees.\nTeam: $149 a month, up to 10 AI employees.\n\nDiscounts\n\nPaying for a year: 10% off." },
    { orgId, docId: price, title: "Plans and discounts", authorName: "Dina", at: ago(12 * DAY), savedAt: ago(2 * DAY), body: "Plans\n\nStart: $49 a month, up to 3 AI employees.\nTeam: $149 a month, up to 12 AI employees and shared documents.\n\nDiscounts\n\nPaying for a year: 10% off.\nNon-profits: 30% off, with a letter from the director." },
  ]);

  // ───── Готовые задачи ─────
  const past: [who: string, title: string, days: number, result: string, plan: string[], files?: [title: string, kind: "doc" | "letter" | "table", body: string]][] = [
    ["support", "Answers about moving data", 9, "Twelve answers, two questions passed to people.", ["Questions", "Rules", "Answers"]],
    ["sales", "Who has been silent for a week", 8, "One deal: Nearby Delivery, nine days.", ["Deals", "Reason", "Next step"]],
    ["research", "Delivery prices by city", 7, "Five cities, prices differ by up to 40%.", ["Cities", "Prices", "Table"], ["Delivery prices", "table", "| City | Low | High |\n|---|---|---|\n| Leeds | $4.90 | $7.20 |\n| Bristol | $4.50 | $6.80 |\n| Glasgow | $5.40 | $7.90 |"]],
    ["copy", "Text for the About page", 6, "Ready, 120 words.", ["Facts", "Draft", "Edit"], ["About us", "doc", "North Studio builds working tools for small companies: booking, stock, routes.\n\nThere are nine of us. Half write code, half talk to clients. One person leads each project from the first call to launch."]],
    ["recruiter", "Interview questions: designer", 5, "Eight questions, nothing personal.", ["Requirements", "Questions"]],
    ["assistant", "Week plan for sales", 4, "Nine items, three urgent.", ["Tasks", "Deadlines", "Plan"]],
    ["monitor", "Why the client area was down at night", 3, "Code 503, twenty-five minutes, disk space.", ["Checks", "Outage", "Cause"]],
    ["copy", "Signature for the newsletter", 2, "Two lines, no phone number.", ["Draft", "Edit"]],
    ["sales", "Next step with Grain Coffee", 1, "Offer to equip two of the four shops first.", ["Messages", "Email", "Deadline"]],
  ];
  for (const [who, title, days, result, plan, files] of past) {
    const at = ago(days * DAY + 90);
    const t = await insertTask(tx, { orgId, assigneeId: id[who], title, status: "done", result, plan: plan.map((s) => ({ title: s, state: "done", note: "", at: at.toISOString() })), createdBy: "Oliver", createdAt: ago(days * DAY + 110), updatedAt: at, completedAt: at });
    if (files) await tx.insert(docs).values({ orgId, title: files[0], kind: files[1], body: files[2], staffId: id[who], taskId: t.id, authorName: nameOf[who], createdAt: at, updatedAt: at });
    await tx.insert(runs).values({ orgId, staffId: id[who], taskId: t.id, trigger: "task", status: "succeeded", prompt: `Task: ${title}`, output: result, model: "demo", steps: plan.length + 3, tokensIn: 5200 + days * 310, tokensOut: 900 + days * 70, createdAt: ago(days * DAY + 110), startedAt: ago(days * DAY + 110), finishedAt: at });
  }
  // короткие ежедневные дела: по ним видно ритм каждого
  const small: Record<string, string[]> = { support: ["Morning replies", "Payment questions", "Access emails", "Evening replies"], sales: ["Check silent deals", "Remind about the contract", "Email after the call"], copy: ["Newsletter headlines", "Post about the new feature", "Edit the sales email"], research: ["Competitor news", "Market reviews"], monitor: ["Websites overnight", "Client area speed"], assistant: ["Daily summary", "Stand-up agenda", "Meeting list"], recruiter: ["Sort applications", "Emails to candidates"] };
  for (const [k, [who, titles]] of Object.entries(small).entries()) for (let i = 0; i < titles.length * 2 + (who === "support" ? 4 : 0); i++) {
    const back = ((i * 5 + k * 3) % 13) * DAY + 130 + ((i * 97 + k * 41) % 420), title = titles[i % titles.length];
    const t = await insertTask(tx, { orgId, assigneeId: id[who], title, status: "done", result: "Done.", plan: path(2, back + 24, ["Materials"], ["Result"]), createdBy: i % 3 ? "Oliver" : i % 2 ? "Dina" : "Lena", createdAt: ago(back + 26), updatedAt: ago(back), completedAt: ago(back) });
    if (back > DAY) await tx.insert(runs).values({ orgId, staffId: id[who], taskId: t.id, trigger: "task", status: "succeeded", prompt: `Task: ${title}`, output: "Done.", model: "demo", steps: 5, tokensIn: 4200 + ((i * 1370 + k * 910) % 5200), tokensOut: 700 + ((i * 310 + k * 170) % 900), createdAt: ago(back + 24), startedAt: ago(back + 24), finishedAt: ago(back) });
  }
  // общая работа, которую руководитель раздал и собрал
  const whole = await insertTask(tx, { orgId, assigneeId: id.ceo, title: "Prepare the Bristol launch", status: "done", result: "The email, prices and client questions are in one document.", createdBy: "Oliver", createdAt: ago(5 * DAY + 260), updatedAt: ago(5 * DAY + 60), completedAt: ago(5 * DAY + 60), plan: path(3, 5 * DAY + 240, ["Client email"], ["City prices"], ["Client questions"]) });
  for (const [who, title] of [["copy", "Email to Bristol clients"], ["research", "Prices in Bristol"], ["support", "What Bristol will ask"]] as const) await insertTask(tx, { orgId, assigneeId: id[who], parentId: whole.id, delegatorId: id.ceo, byAi: true, title, status: "done", result: "Done.", createdBy: nameOf.ceo, createdAt: ago(5 * DAY + 240), updatedAt: ago(5 * DAY + 90), completedAt: ago(5 * DAY + 90), plan: path(2, 5 * DAY + 230, ["Draft"], ["Edit"]) });

  // ───── Прибыли и ждут приёмки ─────
  const terms = await insertTask(tx, {
    orgId, assigneeId: id.research, title: "Compare three competitors’ plans", brief: "A table: price, limits, what is included.", status: "review", createdBy: "Oliver", createdAt: ago(75), updatedAt: ago(35),
    result: "Competitor A is the cheapest to start with but charges per person. For you to decide: do we offer a 14-day free trial?", plan: path(3, 70, ["Pricing pages", "Opened three websites, prices from this week"], ["Table", "Put price, limits and contents together"], ["Conclusion", "Named where we cost more"]),
  });
  await tx.insert(docs).values({ orgId, title: "Three competitors’ plans", kind: "table", staffId: id.research, taskId: terms.id, authorName: nameOf.research, createdAt: ago(35), updatedAt: ago(35),
    body: "| | Price a month | Limits | Included |\n|---|---|---|---|\n| Competitor A | $110 and $19 per person | up to 5 people | email, chat |\n| Competitor B | $190 | up to 20 people | email, chat, analytics |\n| Competitor C | $340 | none | everything and setup |\n| We | $149 | none | email, chat, approvals |" });

  // ───── Ждут решения: после одобрения работа действительно продолжится ─────
  const stand = async (o: { who: string; title: string; brief: string; plan: PlanStep[]; reviewPlan?: boolean; log: string[]; tool: string; input: Record<string, unknown>; summary: string; mins: number; contactId?: string }) => {
    const t = await insertTask(tx, { orgId, assigneeId: id[o.who], title: o.title, brief: o.brief, status: "running", contactId: o.contactId ?? null, plan: o.plan, reviewPlan: !!o.reviewPlan, createdBy: "Oliver", createdAt: ago(o.mins + 12), updatedAt: ago(o.mins) });
    const tpl = TEMPLATES.find((x) => x.id === o.who)!;
    const callId = `seed_${o.who}`;
    const [r] = await tx.insert(runs).values({
      orgId, staffId: id[o.who], taskId: t.id, trigger: "task", status: "waiting", prompt: `Task: ${o.title}`, model: "demo", steps: o.log.length + 1, startedAt: ago(o.mins + 12), createdAt: ago(o.mins + 12),
      snapshot: { system: `You are ${nameOf[o.who]}, ${tpl.title}`, tools: [...tpl.tools, ...TASK_TOOLS] },
      transcript: [{ role: "user", text: `Task: ${o.title}\n\n${o.brief}` }, ...o.log.flatMap((n, i) => [{ role: "assistant", text: n, callIds: [`s${i}`] }, { role: "tool", text: "", results: ['{"ok":true}'] }]), { role: "assistant", text: o.tool, callIds: [callId] }],
    }).returning({ id: runs.id });
    await tx.insert(approvals).values({ orgId, runId: r.id, staffId: id[o.who], callId, tool: o.tool, input: o.input, summary: o.summary, createdAt: ago(o.mins) });
  };
  await stand({
    who: "sales", contactId: contactOf[COURIER], title: "Win back Nearby Delivery", brief: "Silent for nine days after the proposal.", mins: 20, log: ["make_plan", "search_contacts", "finish_step", "finish_step"], tool: "draft_message", summary: "Draft to Edgar Voss: Routes for couriers",
    plan: path(2, 32, ["Stalled deals", "Nearby Delivery: nine days without a reply"], ["Why they paused", "Notes say the price worries them"], ["Client email"], ["Next step"]),
    input: { to: "Edgar Voss", subject: "Routes for couriers: start with two districts", body: "Hello Edgar,\n\nNine days ago we sent you the estimate for the routes. If the price is a concern, we can start with two districts and look at the savings in a month.\n\nWould Thursday work for a call?" },
  });
  await stand({
    who: "recruiter", title: "Vacancy: support specialist", brief: "Remote, evening shifts.", reviewPlan: true, mins: 6, log: [], tool: "make_plan", plan: [],
    summary: "Plan: Who we need → Vacancy text → Interview questions", input: { plan: ["Who we need", "Vacancy text", "Interview questions"] },
  });

  // ───── В работе: начнутся, как только откроют главную ─────
  const go = async (who: string, title: string, brief: string, mins: number) => {
    const t = await insertTask(tx, { orgId, assigneeId: id[who], title, brief, status: "running", createdBy: "Oliver", createdAt: ago(mins), updatedAt: ago(mins) });
    await tx.insert(runs).values({ orgId, staffId: id[who], taskId: t.id, trigger: "task", status: "queued", prompt: `Task: ${title}\n\n${brief}`, trusted: `${title}\n${brief}`, createdAt: ago(mins) });
  };
  await go("copy", "Email clients about the new plans", "Up to 900 characters, no exclamation marks.", 2);
  await go("support", "Sort this week’s questions", "Answer only from our documents.", 1);
  await go("monitor", "Check the websites after the update", "", 1);

  // ───── Не начатые и задачи людей ─────
  await insertTask(tx, { orgId, assigneeId: id.assistant, title: "Collect questions for the stand-up", brief: "What is waiting for Oliver.", status: "todo", createdBy: "Oliver", createdAt: ago(300), updatedAt: ago(300) });
  const contract = await insertTask(tx, { orgId, assigneeId: me.id, title: "Contract with Grain Coffee", contactId: contactOf[CAFE], brief: "Four locations, payment in two parts.", status: "running", priority: "high", dueAt: new Date(Date.now() + 2 * DAY * 60_000), createdBy: "Oliver", createdAt: ago(DAY), updatedAt: ago(150), plan: path(1, 200, ["Draft", "Based on the last contract"], ["Agree the amounts"], ["Sign"]) });
  await tx.insert(notes).values({ orgId, taskId: contract.id, authorType: "user", authorName: "Dina", text: "Their bank details are new, check before sending.", createdAt: ago(140) });
  await insertTask(tx, { orgId, assigneeId: id.lena, title: "Pricing page design", status: "running", createdBy: "Oliver", createdAt: ago(2 * DAY), updatedAt: ago(90), plan: path(1, 300, ["Sketches", "Three options"], ["Design"], ["Show the team"]) });

  await tx.insert(rules).values([
    { orgId, staffId: id.copy, text: "No exclamation marks and no words like “unique” or “best”.", createdBy: "Oliver", createdAt: ago(6 * DAY) },
    { orgId, staffId: id.sales, text: "One question per client email, not three.", createdBy: "Oliver", createdAt: ago(8 * DAY) },
    { orgId, staffId: id.support, text: "A person decides on refunds. Never promise one.", createdBy: "Dina", createdAt: ago(9 * DAY) },
  ]);
  // первое отправление через несколько минут: гость увидит, как расписание сработает само
  const tz = "Asia/Tashkent", first = new Date(Date.now() + 4 * 60_000), [h, m] = first.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).split(":").map(Number);
  const enqueue = (staffId: string, title: string, brief: string, days: number[], minute: number, createdBy = "Oliver") => ({ orgId, staffId, title, brief, days, minute, tz, nextAt: nextRun(days, minute, tz), createdBy });
  await tx.insert(schedules).values([
    enqueue(id.assistant, "Daily summary", "What came in and what needs a decision.", [1, 2, 3, 4, 5, 6, 7], (h % 24) * 60 + m),
    enqueue(id.sales, "Stalled deals", "Who has been silent for over five days.", [1, 4], 600),
    enqueue(id.research, "Competitor prices", "What changed this week.", [5], 960),
  ]);

  // Telegram: бот подключён, отвечает поддержка. Токена нет — в пробной компании наружу ничего не уходит.
  const [ch] = await tx.insert(channels).values({ orgId, kind: "telegram", hookId: `demo-${crypto.randomUUID().replace(/-/g, "")}`, hookSecretHash: "0".repeat(64), tokenEnc: "demo", botName: "north_studio_bot", staffId: id.support, enabled: false }).returning({ id: channels.id });
  const chats: { name: string; mins: number; contactId?: string; log: [string, string, string][] }[] = [
    { name: "Anna Cole", mins: 14, log: [["in", "Anna Cole", "Hi! Can I pay for a whole year at once? Is there a discount?"], ["out", "Tim", "Hello Anna! Yes, paying for a year is 15% off. The Team plan comes to $1,520 instead of $1,788. Send us your billing details and we will prepare the invoice."], ["in", "Anna Cole", "Great, I will send the details tomorrow"]] },
    { name: "Daniel", mins: 95, log: [["in", "Daniel", "Can I get a refund if it doesn’t work for us?"], ["out", "Tim", "Yes, within 14 days of the first payment, if you haven’t connected your own models yet. A manager decides on refunds, I will pass your request on."]] },
    { name: "Irene Sable", mins: 210, contactId: contactOf[CAFE], log: [["in", "Irene Sable", "Good afternoon! My partner asks if we can pay in two parts"], ["out", "Tim", "Good afternoon, Irene! Yes, half before delivery and half after launch. We will put it in the contract."], ["in", "Irene Sable", "Good. When can you deliver to the first two shops?"]] },
  ];
  for (const c of chats) {
    const [th] = await tx.insert(threads).values({ orgId, channelId: ch.id, externalId: String(100000 + c.mins), name: c.name, contactId: c.contactId ?? null, unread: c.log.at(-1)![0] === "in" ? 1 : 0, lastAt: ago(c.mins) }).returning({ id: threads.id });
    await tx.insert(inbox).values(c.log.map(([direction, authorName, text], i) => ({ orgId, threadId: th.id, direction: direction as "in" | "out", authorName, text, status: (direction === "in" ? "received" : "sent") as "received" | "sent", externalId: direction === "in" ? `m${i}` : null, createdAt: ago(c.mins + (c.log.length - i) * 4), sentAt: direction === "out" ? ago(c.mins + (c.log.length - i) * 4) : null })));
  }

  await tx.insert(messages).values([
    { orgId, staffId: id.sales, author: "user", authorName: "Oliver", text: "Which deals have been stuck for over a week?", createdAt: ago(200) },
    { orgId, staffId: id.sales, author: "staff", authorName: "Vera", text: "One: Nearby Delivery, $32,000, nine days without a reply. I suggest writing to Edgar and starting with two districts.", createdAt: ago(199) },
  ]);

  for (const [i, [name, url]] of ([["Website", "https://example.com/"], ["Client area", "https://example.org/"], ["Checkout", "https://example.net/"]] as const).entries()) {
    const [m] = await tx.insert(monitors).values({ orgId, staffId: id.monitor, name, url, everyMin: 30, state: "up" }).returning({ id: monitors.id });
    await tx.insert(checks).values(
      Array.from({ length: 48 }, (_, n) => {
        const bad = i === 1 && n === 14;
        return { orgId, monitorId: m.id, ok: !bad, status: bad ? 503 : 200, latencyMs: bad ? null : 110 + i * 60 + ((n * 37) % 55), error: bad ? "HTTP 503" : "", at: ago(n * 30 + 3) };
      }),
    );
  }

  // ───── Журнал за три недели: из него складывается день компании ─────
  const line: (typeof events.$inferInsert)[] = [];
  const add = (mins: number, type: string, subject: string, who?: string) => {
    const ai = who && nameOf[who];
    if (mins > 0) line.push({ orgId, actorType: ai ? "staff" : "user", actorName: ai || (who === "dina" ? "Dina" : who === "lena" ? "Lena" : "Oliver"), type, subject, staffId: ai ? id[who] : null, createdAt: ago(mins) });
  };
  for (const [who, title, days] of past) {
    add(days * DAY + 110, "task.created", `${title} → ${nameOf[who]}`);
    add(days * DAY + 90, "task.ready", title, who);
    add(days * DAY + 74, "task.accept", title);
  }
  const usual: [string, string, string?][] = [["contact.call", "Grain Coffee: delivery dates"], ["task.ready", "Morning replies to clients", "support"], ["doc.edited", "Plans and discounts", "dina"], ["deal.moved", "Warehouse stock tracking: Proposal"], ["task.ready", "Daily summary", "assistant"], ["signal.asked", "Draft email to a client", "sales"], ["signal.green", "Draft email to a client"], ["task.ready", "Websites in 24 hours", "monitor"], ["task.accept", "Websites in 24 hours"], ["contact.meeting", "BuildList: delivery at the warehouse"], ["task.return", "Signature for the newsletter: shorter"], ["task.ready", "Signature for the newsletter", "copy"], ["doc.created", "Our voice", "lena"], ["task.ready", "Competitor prices", "research"]];
  for (let d = 0; d < 21; d++) for (let k = 0; k < 8 + ((d * 5) % 7); k++) {
    const [type, subject, who] = usual[(k + d * 3) % usual.length];
    add(d * DAY + 22 + k * 47 + ((d * 17 + k * 11) % 40), type, subject, who);
  }
  await tx.insert(events).values(line);
  // сегодняшние короткие работы: на них видно, кто чем был занят в течение дня
  const jobs: [string, number, number, "chat" | "schedule" | "inbox"][] = [["support", 402, 22, "inbox"], ["support", 318, 31, "inbox"], ["support", 233, 26, "inbox"], ["support", 128, 34, "inbox"], ["assistant", 371, 28, "schedule"], ["assistant", 140, 21, "chat"], ["monitor", 455, 12, "schedule"], ["monitor", 330, 14, "schedule"], ["monitor", 205, 13, "schedule"], ["monitor", 95, 12, "schedule"], ["sales", 285, 46, "chat"], ["sales", 170, 38, "chat"], ["research", 262, 64, "chat"], ["copy", 212, 55, "chat"], ["copy", 98, 29, "chat"], ["research", 150, 47, "chat"], ["recruiter", 240, 42, "chat"]];
  await tx.insert(runs).values(jobs.map(([who, start, long, trigger]) => ({ orgId, staffId: id[who], trigger, status: "succeeded" as const, prompt: "", output: "", model: "demo", steps: 4, tokensIn: 2400 + long * 90, tokensOut: 500 + long * 20, createdAt: ago(start), startedAt: ago(start), finishedAt: ago(start - long) })));
}
