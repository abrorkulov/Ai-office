import { sql } from "drizzle-orm";
import { bigint, boolean, check, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const ts = (n: string) => timestamp(n, { withTimezone: true, mode: "date" });
const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => ts("created_at").notNull().defaultNow();

// ───────────── Общие таблицы: доступны только серверной роли ─────────────

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  /** Двухфакторный вход: секрет зашифрован, резервные коды хранятся только хэшами. */
  totpEnc: text("totp_enc"),
  totpPendingEnc: text("totp_pending_enc"),
  totpLastStep: integer("totp_last_step").notNull().default(0),
  recoveryHashes: jsonb("recovery_hashes").$type<string[]>().notNull().default([]),
  /** Когда человек доказал, что почта его. Проверяется, только если отправка писем настроена. */
  emailVerifiedAt: ts("email_verified_at"),
  /** Управляет всем сервисом. Первое право выдаёт только команда на сервере (npm run admin:grant), не форма и не переменная окружения. */
  superadmin: boolean("superadmin").notNull().default(false),
  /** Аккаунт закрыт сервисом: войти нельзя. */
  blockedAt: ts("blocked_at"),
  createdAt: created(),
});

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  /** Демо-компания: изолирована, без внешних подключений, удаляется по сроку. */
  demoExpiresAt: ts("demo_expires_at"),
  /** Ссылка, по которой разработчики команды сами создают аккаунт. Хранится только хэш. */
  joinTokenHash: text("join_token_hash").unique(),
  /** Если задан, по ссылке пускаем только адреса этого домена. */
  joinDomain: text("join_domain"),
  /** Сколько этажей у компании: по девять мест для ИИ на каждом. При включённой оплате число ставит подписка. */
  floors: integer("floors").notNull().default(1),
  /** Офис открыт без оплаты: решение сервиса. */
  gift: boolean("gift").notNull().default(false),
  /** Компания закрыта сервисом: данные целы, но офис не работает. */
  blockedAt: ts("blocked_at"),
  createdAt: created(),
});

/** Что сделали управляющие сервисом. Записи только добавляются. */
export const adminLog = pgTable(
  "admin_log",
  {
    id: id(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    action: text("action").notNull(),
    subject: text("subject").notNull().default(""),
    createdAt: created(),
  },
  (t) => [index("admin_log_at_idx").on(t.createdAt)],
);

/** Подписка компании в Polar. Источник правды — сам Polar, здесь последнее известное состояние. */
export const subscriptions = pgTable("subscriptions", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  id: text("id").notNull().unique(),
  customerId: text("customer_id").notNull(),
  /** Кто платит. Карту и счета видит только этот человек. */
  payerId: uuid("payer_id").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull(),
  every: text("every", { enum: ["month", "year"] }).notNull(),
  floors: integer("floors").notNull(),
  /** Число этажей со следующего срока, если его уменьшили. */
  nextFloors: integer("next_floors"),
  /** Сумма за срок в центах, без налога. */
  amount: integer("amount").notNull(),
  periodEnd: ts("period_end").notNull(),
  /** Подписку отменили: она доживает оплаченный срок. */
  ending: boolean("ending").notNull().default(false),
  startedAt: ts("started_at").notNull(),
  checkedAt: ts("checked_at").notNull().defaultNow(),
});

export const memberships = pgTable(
  "memberships",
  {
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
    /** Присылать письмо, когда ИИ ждёт решения, а человека нет в приложении. */
    notifyEmail: boolean("notify_email").notNull().default(true),
    /** Когда ушло последнее такое письмо. */
    notifiedAt: ts("notified_at").notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.userId] }), index("memberships_user_idx").on(t.userId)],
);

/** Сессии хранятся в базе: выход, увольнение и смена пароля действуют мгновенно. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256 от токена; сам токен есть только в cookie
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    userAgent: text("user_agent").notNull().default(""),
    createdAt: created(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_exp_idx").on(t.expiresAt)],
);

export const invites = pgTable(
  "invites",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: created(),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
  },
  (t) => [index("invites_org_idx").on(t.orgId)],
);

/** Ссылка для нового пароля: выдаёт владелец компании, действует сутки. */
export const passwordResets = pgTable(
  "password_resets",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** Компания, владелец которой выдал ссылку. Пусто у ссылки от сервиса, может быть пусто и у запрошенной самим человеком. */
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    /** Запрошен самим человеком по почте: владение адресом доказано, ограничение «одна компания» не нужно. */
    selfService: boolean("self_service").notNull().default(false),
    expiresAt: ts("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

/** Ссылки из писем: подтвердить почту или сменить её на новую. */
export const emailTokens = pgTable(
  "email_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["verify", "change"] }).notNull(),
    email: text("email").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index("email_tokens_user_idx").on(t.userId)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

// ───────────── Данные компаний: защищены RLS (см. 0001_rls.sql) ─────────────

const org = () => uuid("org_id").notNull().references(() => organizations.id, { onDelete: "cascade" });

export const connections = pgTable(
  "connections",
  {
    id: id(),
    orgId: org(),
    provider: text("provider", { enum: ["anthropic", "openai", "gemini", "compatible"] }).notNull(),
    label: text("label").notNull(),
    keyEnc: text("key_enc").notNull(),
    keyHint: text("key_hint").notNull(),
    baseUrl: text("base_url"),
    defaultModel: text("default_model").notNull(),
    /** Цена провайдера в долларах за миллион токенов: из неё считаются расходы. */
    priceIn: numeric("price_in", { precision: 10, scale: 4, mode: "number" }),
    priceOut: numeric("price_out", { precision: 10, scale: 4, mode: "number" }),
    createdAt: created(),
  },
  (t) => [unique("connections_org_id_uq").on(t.orgId, t.id)],
);

export const staff = pgTable(
  "staff",
  {
    id: id(),
    orgId: org(),
    kind: text("kind", { enum: ["ai", "human"] }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    title: text("title").notNull(),
    department: text("department").notNull(),
    /** Внешность (см. AVATARS в shared/catalog). */
    avatar: text("avatar").notNull().default("custom"),
    /** Номер цвета (см. COLORS в shared/catalog). У людей null. */
    color: integer("color"),
    presence: text("presence", { enum: ["working", "available", "break", "focus", "meeting"] }).notNull().default("available"),
    lastSeenAt: ts("last_seen_at"),
    // настройки ИИ
    enabled: boolean("enabled").notNull().default(true),
    instructions: text("instructions").notNull().default(""),
    connectionId: uuid("connection_id"),
    model: text("model").notNull().default("claude-opus-5-6"),
    effort: text("effort", { enum: ["low", "medium", "high"] }).notNull().default("medium"),
    tools: jsonb("tools").$type<string[]>().notNull().default([]),
    autonomy: text("autonomy", { enum: ["ask", "auto"] }).notNull().default("ask"),
    dailyRunLimit: integer("daily_run_limit").notNull().default(25),
    createdAt: created(),
    archivedAt: ts("archived_at"),
  },
  (t) => [
    unique("staff_org_id_uq").on(t.orgId, t.id),
    uniqueIndex("staff_user_uq").on(t.orgId, t.userId).where(sql`${t.archivedAt} is null and ${t.userId} is not null`),
    foreignKey({ columns: [t.orgId, t.connectionId], foreignColumns: [connections.orgId, connections.id], name: "staff_connection_fk" }),
    check("staff_color_ck", sql`${t.color} is null or ${t.color} between 1 and 12`),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    orgId: org(),
    name: text("name").notNull(),
    company: text("company").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** Когда вернуться к клиенту: напоминание в списке. */
    nextAt: ts("next_at"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("contacts_org_id_uq").on(t.orgId, t.id), index("contacts_org_idx").on(t.orgId, t.updatedAt)],
);

/** Общение с клиентом вне мессенджера: звонок, встреча, письмо или заметка. */
export const touches = pgTable(
  "touches",
  {
    id: id(),
    orgId: org(),
    contactId: uuid("contact_id").notNull(),
    kind: text("kind", { enum: ["call", "meeting", "letter", "note"] }).notNull(),
    text: text("text").notNull(),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [
    index("touches_contact_idx").on(t.orgId, t.contactId, t.at),
    foreignKey({ columns: [t.orgId, t.contactId], foreignColumns: [contacts.orgId, contacts.id], name: "touches_contact_fk" }).onDelete("cascade"),
    check("touches_text_len", sql`char_length(${t.text}) between 1 and 4000`),
  ],
);

/** Когда сделка пришла на этап: из этого видно, где она застряла и откуда её потеряли. */
export type StageMark = { stage: "new" | "qualified" | "proposal" | "negotiation" | "won" | "lost"; at: string };

export const deals = pgTable(
  "deals",
  {
    id: id(),
    orgId: org(),
    contactId: uuid("contact_id").notNull(),
    ownerId: uuid("owner_id"),
    title: text("title").notNull(),
    stage: text("stage", { enum: ["new", "qualified", "proposal", "negotiation", "won", "lost"] }).notNull().default("new"),
    /** Сумма в копейках или центах. */
    amount: bigint("amount", { mode: "number" }).notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    path: jsonb("path").$type<StageMark[]>().notNull().default([]),
    /** Когда ждём решения: по этой дате строится прогноз. */
    expectedAt: ts("expected_at"),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    closedAt: ts("closed_at"),
  },
  (t) => [
    unique("deals_org_id_uq").on(t.orgId, t.id),
    index("deals_org_stage_idx").on(t.orgId, t.stage),
    foreignKey({ columns: [t.orgId, t.contactId], foreignColumns: [contacts.orgId, contacts.id], name: "deals_contact_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.orgId, t.ownerId], foreignColumns: [staff.orgId, staff.id], name: "deals_owner_fk" }),
    check("deals_amount_ck", sql`${t.amount} >= 0`),
  ],
);

/** Шаг плана: ИИ назвал его сам и по-настоящему закончил. */
export type PlanStep = { title: string; state: "todo" | "now" | "done"; note: string; at: string | null; /** Часть общей задачи, которую делает другой сотрудник. */ partId?: string };

/** Задача: от поручения до принятого результата. */
export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    orgId: org(),
    assigneeId: uuid("assignee_id").notNull(),
    /** Задача, которую руководитель ИИ разбил на части. */
    parentId: uuid("parent_id"),
    /** Номер задачи внутри компании. */
    number: integer("number").notNull(),
    /** План. Пусто, пока исполнитель его не составил. */
    plan: jsonb("plan").$type<PlanStep[]>().notNull().default([]),
    /** Показать план человеку до начала работы. */
    reviewPlan: boolean("review_plan").notNull().default(false),
    /** Почему работа остановилась: текст последней неудачи. */
    trouble: text("trouble").notNull().default(""),
    /** Документ, с которого начинается работа. */
    sourceId: uuid("source_id"),
    /** Клиент, ради которого задача: она видна в его истории. */
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    scheduleId: uuid("schedule_id"),
    /** Кто из ИИ поручил (руководитель). */
    delegatorId: uuid("delegator_id"),
    title: text("title").notNull(),
    brief: text("brief").notNull().default(""),
    status: text("status", { enum: ["todo", "running", "review", "done", "cancelled"] }).notNull().default("todo"),
    priority: text("priority", { enum: ["low", "normal", "high"] }).notNull().default("normal"),
    dueAt: ts("due_at"),
    result: text("result").notNull().default(""),
    createdBy: text("created_by").notNull(),
    /** Кто из людей поставил: права на правку проверяются по нему, а не по имени. */
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    /** Поставлена ИИ: ссылкам из такого текста нельзя доверять. */
    byAi: boolean("by_ai").notNull().default(false),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    completedAt: ts("completed_at"),
  },
  (t) => [
    unique("tasks_org_id_uq").on(t.orgId, t.id),
    index("tasks_org_status_idx").on(t.orgId, t.status, t.updatedAt),
    index("tasks_assignee_idx").on(t.orgId, t.assigneeId),
    index("tasks_parent_idx").on(t.orgId, t.parentId),
    foreignKey({ columns: [t.orgId, t.assigneeId], foreignColumns: [staff.orgId, staff.id], name: "tasks_assignee_fk" }),
    foreignKey({ columns: [t.orgId, t.parentId], foreignColumns: [t.orgId, t.id], name: "tasks_parent_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.orgId, t.delegatorId], foreignColumns: [staff.orgId, staff.id], name: "tasks_delegator_fk" }),
    unique("tasks_number_uq").on(t.orgId, t.number),
  ],
);

/** Расписание: задача, которая ставится сама по дням недели. */
export const schedules = pgTable(
  "schedules",
  {
    id: id(),
    orgId: org(),
    staffId: uuid("staff_id").notNull(),
    title: text("title").notNull(),
    brief: text("brief").notNull().default(""),
    /** Дни недели: 1 — понедельник, 7 — воскресенье. */
    days: jsonb("days").$type<number[]>().notNull(),
    /** Время запуска, минуты от полуночи в поясе tz. */
    minute: integer("minute").notNull(),
    tz: text("tz").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    nextAt: ts("next_at").notNull(),
    lastError: text("last_error").notNull().default(""),
    createdBy: text("created_by").notNull(),
    createdAt: created(),
  },
  (t) => [
    unique("schedules_org_id_uq").on(t.orgId, t.id),
    index("schedules_due_idx").on(t.nextAt).where(sql`${t.enabled}`),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "schedules_staff_fk" }).onDelete("cascade"),
    check("schedules_minute_ck", sql`${t.minute} between 0 and 1439`),
  ],
);

/** Правила сотрудника: замечания людей, которые он помнит во всех следующих задачах. */
export const rules = pgTable(
  "rules",
  {
    id: id(),
    orgId: org(),
    staffId: uuid("staff_id").notNull(),
    text: text("text").notNull(),
    /** Задача, после которой правило появилось. */
    taskId: uuid("task_id"),
    createdBy: text("created_by").notNull(),
    createdAt: created(),
  },
  (t) => [
    index("rules_staff_idx").on(t.orgId, t.staffId, t.createdAt),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "rules_staff_fk" }).onDelete("cascade"),
    check("rules_len", sql`char_length(${t.text}) between 1 and 500`),
  ],
);

export const runs = pgTable(
  "runs",
  {
    id: id(),
    orgId: org(),
    staffId: uuid("staff_id").notNull(),
    taskId: uuid("task_id"),
    trigger: text("trigger", { enum: ["task", "chat", "schedule", "followup", "inbox"] }).notNull(),
    /** Переписка с клиентом, на которую отвечает эта работа. Ответить можно только в неё. */
    threadId: uuid("thread_id"),
    status: text("status", { enum: ["queued", "running", "waiting", "succeeded", "failed", "cancelled"] }).notNull().default("queued"),
    prompt: text("prompt").notNull(),
    /** Только текст, написанный людьми: ссылки из него сотрудник может открывать. */
    trusted: text("trusted").notNull().default(""),
    output: text("output").notNull().default(""),
    error: text("error").notNull().default(""),
    model: text("model").notNull().default(""),
    /** Снимок системного промпта и инструментов: после одобрения работа продолжается ровно с ними. */
    snapshot: jsonb("snapshot").$type<{ system: string; tools: string[] } | null>(),
    /** Диалог с моделью для продолжения после одобрения. Клиенту не отдаётся. */
    transcript: jsonb("transcript").$type<unknown[]>().notNull().default([]),
    /** Провайдер временно недоступен: сколько раз подряд уже пробовали и когда пробовать снова. */
    retries: integer("retries").notNull().default(0),
    notBefore: ts("not_before"),
    /** Готовые результаты инструментов, пока остальные вызовы этого шага ждут одобрения. */
    pending: jsonb("pending").$type<Record<string, { content: string; isError: boolean }>>().notNull().default({}),
    steps: integer("steps").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    /** Стоимость в миллионных долях доллара по ценам подключения на момент работы. */
    costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
    lockedUntil: ts("locked_until"),
    createdAt: created(),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
  },
  (t) => [
    unique("runs_org_id_uq").on(t.orgId, t.id),
    index("runs_staff_idx").on(t.orgId, t.staffId, t.createdAt),
    index("runs_queue_idx").on(t.status, t.createdAt).where(sql`${t.status} in ('queued','running')`),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "runs_staff_fk" }),
    foreignKey({ columns: [t.orgId, t.taskId], foreignColumns: [tasks.orgId, tasks.id], name: "runs_task_fk" }),
  ],
);

export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    orgId: org(),
    runId: uuid("run_id").notNull(),
    staffId: uuid("staff_id").notNull(),
    callId: text("call_id").notNull(),
    tool: text("tool").notNull(),
    input: jsonb("input").$type<Record<string, unknown>>().notNull(),
    summary: text("summary").notNull(),
    status: text("status", { enum: ["pending", "approved", "rejected", "executed", "failed"] }).notNull().default("pending"),
    comment: text("comment").notNull().default(""),
    result: text("result").notNull().default(""),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: ts("decided_at"),
    createdAt: created(),
  },
  (t) => [
    unique("approvals_call_uq").on(t.runId, t.callId),
    index("approvals_org_status_idx").on(t.orgId, t.status, t.createdAt),
    foreignKey({ columns: [t.orgId, t.runId], foreignColumns: [runs.orgId, runs.id], name: "approvals_run_fk" }).onDelete("cascade"),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "approvals_staff_fk" }),
  ],
);

/** Обсуждение задачи: люди и ИИ пишут сюда по ходу работы. */
export const notes = pgTable(
  "notes",
  {
    id: id(),
    orgId: org(),
    taskId: uuid("task_id").notNull(),
    authorType: text("author_type", { enum: ["user", "staff"] }).notNull(),
    authorName: text("author_name").notNull(),
    authorId: text("author_id"),
    text: text("text").notNull(),
    createdAt: created(),
  },
  (t) => [
    index("notes_task_idx").on(t.orgId, t.taskId, t.createdAt),
    foreignKey({ columns: [t.orgId, t.taskId], foreignColumns: [tasks.orgId, tasks.id], name: "notes_task_fk" }).onDelete("cascade"),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: id(),
    orgId: org(),
    staffId: uuid("staff_id").notNull(),
    author: text("author", { enum: ["user", "staff", "system"] }).notNull(),
    authorName: text("author_name").notNull().default(""),
    text: text("text").notNull(),
    runId: uuid("run_id"),
    createdAt: created(),
  },
  (t) => [
    index("messages_staff_idx").on(t.orgId, t.staffId, t.createdAt),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "messages_staff_fk" }),
  ],
);

export const monitors = pgTable(
  "monitors",
  {
    id: id(),
    orgId: org(),
    staffId: uuid("staff_id").notNull(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    everyMin: integer("every_min").notNull().default(5),
    enabled: boolean("enabled").notNull().default(true),
    state: text("state", { enum: ["unknown", "up", "down"] }).notNull().default("unknown"),
    failures: integer("failures").notNull().default(0),
    nextCheckAt: ts("next_check_at").notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [
    unique("monitors_org_id_uq").on(t.orgId, t.id),
    index("monitors_due_idx").on(t.nextCheckAt).where(sql`${t.enabled}`),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "monitors_staff_fk" }),
    check("monitors_every_ck", sql`${t.everyMin} between 1 and 1440`),
  ],
);

export const checks = pgTable(
  "checks",
  {
    id: id(),
    orgId: org(),
    monitorId: uuid("monitor_id").notNull(),
    ok: boolean("ok").notNull(),
    status: integer("status"),
    latencyMs: integer("latency_ms"),
    error: text("error").notNull().default(""),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [
    index("checks_monitor_idx").on(t.orgId, t.monitorId, t.at),
    foreignKey({ columns: [t.orgId, t.monitorId], foreignColumns: [monitors.orgId, monitors.id], name: "checks_monitor_fk" }).onDelete("cascade"),
  ],
);

/** Настройки компании, которые читает и меняет сама компания (под RLS). */
export const orgSettings = pgTable("org_settings", {
  orgId: uuid("org_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  /** Бюджет на ИИ за календарный месяц, в миллионных долях доллара. null — без ограничения. */
  monthlyBudgetMicros: bigint("monthly_budget_micros", { mode: "number" }),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Документы людей и результаты задач. Документы людей ИИ только читает. */
export const docs = pgTable(
  "docs",
  {
    id: id(),
    orgId: org(),
    title: text("title").notNull(),
    folder: text("folder").notNull().default(""),
    kind: text("kind", { enum: ["doc", "letter", "table"] }).notNull().default("doc"),
    /** Кто из ИИ сделал: у документов людей пусто. */
    staffId: uuid("staff_id"),
    taskId: uuid("task_id"),
    body: text("body").notNull().default(""),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    /** Кто написал текущий текст: автор документа или тот, кто правил последним. */
    editedBy: text("edited_by").notNull().default(""),
    /** Закреплённые документы ИИ видит первыми. */
    pinned: boolean("pinned").notNull().default(false),
    createdAt: created(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique("docs_org_id_uq").on(t.orgId, t.id), index("docs_org_idx").on(t.orgId, t.updatedAt), index("docs_task_idx").on(t.orgId, t.taskId), check("docs_title_len", sql`char_length(${t.title}) between 1 and 160`), check("docs_body_len", sql`char_length(${t.body}) <= 60000`)],
);

/** Прежний текст документа: сохраняется перед каждой правкой. */
export const docVersions = pgTable(
  "doc_versions",
  {
    id: id(),
    orgId: org(),
    docId: uuid("doc_id").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Кто написал этот текст, а не кто его заменил. */
    authorName: text("author_name").notNull(),
    byAi: boolean("by_ai").notNull().default(false),
    /** Когда этот текст появился. */
    at: ts("at").notNull(),
    savedAt: ts("saved_at").notNull().defaultNow(),
  },
  (t) => [index("doc_versions_doc_idx").on(t.orgId, t.docId, t.savedAt), foreignKey({ columns: [t.orgId, t.docId], foreignColumns: [docs.orgId, docs.id], name: "doc_versions_doc_fk" }).onDelete("cascade")],
);

/** Внешние каналы связи с клиентами. Токен бота хранится зашифрованным ключом компании. */
export const channels = pgTable(
  "channels",
  {
    id: id(),
    orgId: org(),
    kind: text("kind", { enum: ["telegram"] }).notNull(),
    /** Публичный адрес вебхука: случайный, по нему находится компания. */
    hookId: text("hook_id").notNull().unique(),
    /** Хэш секрета, который Telegram присылает в заголовке X-Telegram-Bot-Api-Secret-Token. */
    hookSecretHash: text("hook_secret_hash").notNull(),
    tokenEnc: text("token_enc").notNull(),
    botName: text("bot_name").notNull(),
    staffId: uuid("staff_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: created(),
  },
  (t) => [
    unique("channels_org_id_uq").on(t.orgId, t.id),
    unique("channels_org_kind_uq").on(t.orgId, t.kind),
    foreignKey({ columns: [t.orgId, t.staffId], foreignColumns: [staff.orgId, staff.id], name: "channels_staff_fk" }).onDelete("cascade"),
  ],
);

/** Переписка с одним клиентом в канале. */
export const threads = pgTable(
  "threads",
  {
    id: id(),
    orgId: org(),
    channelId: uuid("channel_id"),
    /** Номер чата у мессенджера. */
    externalId: text("external_id").notNull(),
    name: text("name").notNull(),
    contactId: uuid("contact_id"),
    unread: integer("unread").notNull().default(0),
    lastAt: ts("last_at").notNull().defaultNow(),
    createdAt: created(),
  },
  (t) => [
    unique("threads_org_id_uq").on(t.orgId, t.id),
    unique("threads_chat_uq").on(t.orgId, t.channelId, t.externalId),
    index("threads_org_idx").on(t.orgId, t.lastAt),
    foreignKey({ columns: [t.orgId, t.channelId], foreignColumns: [channels.orgId, channels.id], name: "threads_channel_fk" }),
  ],
);

/** Сообщения переписки. Исходящие сначала встают в очередь и отправляются фоновым обработчиком ровно один раз. */
export const inbox = pgTable(
  "inbox",
  {
    id: id(),
    orgId: org(),
    threadId: uuid("thread_id").notNull(),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    authorName: text("author_name").notNull(),
    text: text("text").notNull(),
    status: text("status", { enum: ["received", "queued", "sending", "sent", "failed"] }).notNull(),
    error: text("error").notNull().default(""),
    /** Номер сообщения у мессенджера: повтор вебхука не создаст дубль. */
    externalId: text("external_id"),
    runId: uuid("run_id"),
    createdAt: created(),
    sentAt: ts("sent_at"),
  },
  (t) => [
    index("inbox_thread_idx").on(t.orgId, t.threadId, t.createdAt),
    uniqueIndex("inbox_external_uq").on(t.orgId, t.threadId, t.externalId),
    index("inbox_outbox_idx").on(t.status, t.createdAt).where(sql`${t.status} = 'queued'`),
    foreignKey({ columns: [t.orgId, t.threadId], foreignColumns: [threads.orgId, threads.id], name: "inbox_thread_fk" }).onDelete("cascade"),
    check("inbox_text_len", sql`char_length(${t.text}) between 1 and 4096`),
  ],
);

/** Журнал: лента компании и аудит. Роль компании может только добавлять записи. */
export const events = pgTable(
  "events",
  {
    id: id(),
    orgId: org(),
    actorType: text("actor_type", { enum: ["user", "staff", "system"] }).notNull(),
    actorId: text("actor_id"),
    actorName: text("actor_name").notNull(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    staffId: uuid("staff_id"),
    taskId: uuid("task_id"),
    /** Запись аудита видят только владелец и администраторы. */
    audit: boolean("audit").notNull().default(false),
    createdAt: created(),
  },
  (t) => [index("events_org_idx").on(t.orgId, t.createdAt), index("events_staff_idx").on(t.orgId, t.staffId, t.createdAt), index("events_task_idx").on(t.orgId, t.taskId, t.createdAt)],
);
