// Справочники, общие для сервера и клиента.

/** Цвет света сотрудника: его экран и линия на полу офиса, пока он работает. */
export const COLORS = [
  { hex: "#9cc7ff", name: "Лёд" }, { hex: "#ffc09a", name: "Персик" }, { hex: "#8fe0c0", name: "Мята" }, { hex: "#c3b4ff", name: "Лаванда" },
  { hex: "#ffacc0", name: "Роза" }, { hex: "#cfe08a", name: "Лайм" }, { hex: "#7fdbe6", name: "Бирюза" }, { hex: "#e6d3a8", name: "Песок" },
  { hex: "#e3b0f0", name: "Сирень" }, { hex: "#8fb4ff", name: "Небо" }, { hex: "#b3d6a8", name: "Шалфей" }, { hex: "#d8d1c4", name: "Серебро" },
];
export const colorOf = (n: number | null | undefined) => (COLORS[(n ?? COLORS.length) - 1] ?? COLORS[COLORS.length - 1]).hex;
/** Тот же цвет краской комнаты: на светлой стене он сам становится глубже (см. --tint-* в globals.css). */
export const paintOf = (n: number | null | undefined) => `oklch(from ${colorOf(n)} var(--tint-l, l) calc(c * var(--tint-c, 1)) h)`;

/** Внешность: у каждой роли своя, ещё три на выбор. У людей вместо неё буквы имени. */
export const AVATARS = ["lead", "sales", "monitor", "research", "copy", "support", "assistant", "recruiter", "custom", "analyst", "planner", "editor", "human"] as const;
export type Avatar = (typeof AVATARS)[number];

export const PRESENCE = { available: "На месте", working: "Работаю", focus: "В фокусе", meeting: "На созвоне", break: "Перерыв" } as const;
export type Presence = keyof typeof PRESENCE;

export const DEPARTMENTS = {
  sales: { label: "Продажи", color: "#e4572e" },
  marketing: { label: "Маркетинг", color: "#c2347a" },
  support: { label: "Поддержка", color: "#1583a5" },
  ops: { label: "Операции", color: "#2c7a4b" },
  finance: { label: "Финансы", color: "#9a6b00" },
  dev: { label: "Разработка", color: "#3d4fb8" },
  hr: { label: "Люди", color: "#7a4a9c" },
} as const;
export type Department = keyof typeof DEPARTMENTS;

/** Инструменты. write — меняет данные или выходит наружу: в режиме «спрашивать» ждёт одобрения. */
export const TOOLS = {
  make_plan: { label: "Составлять план", hint: "Делит задачу на шаги", write: false, task: true },
  finish_step: { label: "Отмечать шаги", hint: "Показывает, что сделано", write: false, task: true },
  save_result: { label: "Сохранять результат", hint: "Кладёт готовую работу в документы", write: false, task: true },
  search_docs: { label: "Читать базу знаний", hint: "Регламенты, прайсы и ответы компании", write: false },
  search_contacts: { label: "Искать клиентов", hint: "Чтение базы клиентов и сделок", write: false },
  save_contact: { label: "Добавлять клиентов", hint: "Новые карточки в CRM", write: true },
  add_contact_note: { label: "Писать заметки о клиентах", hint: "Дополняет карточку клиента", write: true },
  create_deal: { label: "Создавать сделки", hint: "Новая сделка в воронке", write: true },
  move_deal: { label: "Двигать сделки", hint: "Меняет этап сделки", write: true },
  list_tasks: { label: "Смотреть задачи", hint: "Свои задачи и их статус", write: false },
  create_task: { label: "Ставить задачи", hint: "Может поручить работу коллеге", write: true },
  read_web_page: { label: "Читать сайты", hint: "Открывает публичную страницу по ссылке", write: false },
  site_status: { label: "Проверять сайты", hint: "Результаты мониторинга доступности", write: false },
  add_monitor: { label: "Ставить сайты на мониторинг", hint: "Регулярные проверки доступности", write: true },
  draft_message: { label: "Готовить письма", hint: "Черновик на проверку. Сам ничего не отправляет", write: true },
  reply_client: { label: "Отвечать клиентам в мессенджере", hint: "Ответ уходит только после одобрения человека", write: true, external: true },
  team_status: { label: "Видеть загрузку команды", hint: "Кто чем занят и кто свободен", write: false },
  delegate_task: { label: "Поручать работу ИИ-коллегам", hint: "Ставит задачу и сразу запускает её", write: true },
  task_progress: { label: "Следить за поручениями", hint: "Статус и результаты розданных задач", write: false },
  add_task_note: { label: "Писать в обсуждение задачи", hint: "Комментарий в задаче", write: true },
} as const;
export type ToolName = keyof typeof TOOLS;
/** Служебные инструменты задачи: есть у каждого, пока он её выполняет. */
export const TASK_TOOLS = (Object.keys(TOOLS) as ToolName[]).filter((k) => "task" in TOOLS[k]);
/** Умения, которые человек включает и выключает сам. */
export const SKILLS = (Object.keys(TOOLS) as ToolName[]).filter((k) => !("task" in TOOLS[k]));
/** Действие уходит за пределы компании: одобряет только человек, автономия не действует. */
export const isExternal = (n: string) => Object.hasOwn(TOOLS, n) && "external" in TOOLS[n as ToolName];

export interface Template {
  id: string;
  title: string;
  department: Department;
  avatar: Avatar;
  pitch: string;
  instructions: string;
  tools: ToolName[];
  autonomy?: "ask" | "auto";
  effort?: "low" | "medium" | "high";
  dailyRunLimit?: number;
  /** Руководит другими ИИ: раздаёт задачи и собирает итог. */
  lead?: boolean;
}

export const TEMPLATES: Template[] = [
  {
    id: "ceo", title: "Manager", department: "ops", avatar: "lead", lead: true, autonomy: "auto", effort: "high", dailyRunLimit: 80,
    pitch: "Takes a task from a person, splits it and hands the parts to AI workers so nobody sits idle. Then puts the result together.",
    instructions: "You lead the company's AI employees. When you get a task, first look at who is busy, then split the work into independent parts and give each to someone with the right skills. Load the free ones first; never give one person more than two tasks at once. Word each task so it can be done without questions: what to do, what result is needed, by when. Do not do the employees' work yourself. When all parts are ready, check the results and write the person a short summary: what is done and what needs their decision.",
    tools: ["search_docs", "team_status", "delegate_task", "task_progress", "list_tasks", "add_task_note"],
  },
  {
    id: "sales", title: "Sales manager", department: "sales", avatar: "sales",
    pitch: "Runs the pipeline: finds forgotten deals, drafts emails, suggests the next step.",
    instructions: "You run the company's sales. Look at the clients and deals before you advise. Name the next step and its date for every deal. Never make up facts about a client: if there is no data, say so.",
    tools: ["search_docs", "search_contacts", "save_contact", "add_contact_note", "create_deal", "move_deal", "draft_message", "list_tasks", "create_task"],
  },
  {
    id: "monitor", title: "Monitoring engineer", department: "ops", avatar: "monitor",
    pitch: "Watches that sites and services work. Notices a failure before clients do.",
    instructions: "You watch the availability of the company's websites. Answer from the results of real checks and name the time and response code. When something is down, list what to check first.",
    tools: ["search_docs", "site_status", "add_monitor", "read_web_page", "list_tasks", "create_task"],
  },
  {
    id: "research", title: "Market analyst", department: "marketing", avatar: "research",
    pitch: "Reads competitor sites and news, writes short summaries with links.",
    instructions: "You research the market. Open pages from the links a person gave you. Back every conclusion with a link. Keep facts and guesses apart.",
    tools: ["search_docs", "read_web_page", "list_tasks", "create_task"],
  },
  {
    id: "copy", title: "Editor", department: "marketing", avatar: "copy",
    pitch: "Writes posts, letters and site copy. Keeps the company's voice.",
    instructions: "You are the company's editor. Write clearly, concretely and without clichés. If facts are missing, ask instead of making them up.",
    tools: ["search_docs", "read_web_page", "draft_message", "list_tasks"],
  },
  {
    id: "support", title: "Support specialist", department: "support", avatar: "support",
    pitch: "Drafts replies to clients, checks their history in the CRM, passes hard cases to people.",
    instructions: "You answer clients. First find the client in the CRM. Prepare the reply as a draft. Do not promise dates, discounts or refunds without a person's confirmation.",
    tools: ["search_docs", "search_contacts", "add_contact_note", "draft_message", "create_task", "list_tasks"],
  },
  {
    id: "assistant", title: "Personal assistant", department: "ops", avatar: "assistant",
    pitch: "Sorts tasks, hands out errands, sums up the day.",
    instructions: "You assist the manager. Break requests into tasks, hand them to the right colleagues and report briefly on what is done and what is waiting for a decision.",
    tools: ["search_docs", "list_tasks", "create_task", "search_contacts", "site_status"],
  },
  {
    id: "recruiter", title: "Recruiter", department: "hr", avatar: "recruiter",
    pitch: "Writes job posts, interview questions and letters to candidates.",
    instructions: "You help hire people. Judge professional qualities only. Never ask for or take into account age, gender, marital status, health or origin.",
    tools: ["search_docs", "draft_message", "list_tasks", "create_task"],
  },
  {
    id: "custom", title: "Custom role", department: "ops", avatar: "custom",
    pitch: "Describe the role yourself and choose what it may do.",
    instructions: "", tools: ["search_docs", "list_tasks"],
  },
];

export const PROVIDERS = {
  anthropic: { label: "Claude (Anthropic)", models: ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"], hint: "Ключ с console.anthropic.com" },
  openai: { label: "OpenAI", models: [], hint: "Ключ с platform.openai.com. Название модели впишите сами" },
  gemini: { label: "Gemini (Google)", models: ["gemini-helium", "gemini-4-neon", "gemini-4-carbon", "gemini-4-hydrogen", "gemini-3.5-flash-lite"], hint: "Ключ с aistudio.google.com. У gemini-helium есть бесплатный лимит" },
  compatible: { label: "Совместимый с OpenAI API", models: [], hint: "Любой сервис с адресом вида https://…/v1" },
} as const;
export type Provider = keyof typeof PROVIDERS;

/** Валюты сделок; первая предлагается по умолчанию. */
export const CURRENCIES = ["USD", "EUR", "UZS", "KZT", "RUB"] as const;

export const DEAL_STAGES = {
  new: { label: "Новая", color: "#7b8794" },
  qualified: { label: "Интерес", color: "#1583a5" },
  proposal: { label: "Предложение", color: "#3d4fb8" },
  negotiation: { label: "Переговоры", color: "#9a6b00" },
  won: { label: "Выиграна", color: "#2c7a4b" },
  lost: { label: "Проиграна", color: "#b3372b" },
} as const;
export type DealStage = keyof typeof DEAL_STAGES;

export const ROLES = { owner: "Владелец", admin: "Администратор", member: "Сотрудник" } as const;
