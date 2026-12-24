import { z } from "zod";

/** Все переменные окружения проверяются один раз, в одном месте. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: z.enum(["require", "no-verify", "disable"]).optional(),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  ENCRYPTION_KEY: z.string().optional(),
  /** Прежний ключ на время замены: им ещё можно прочитать старые секреты (см. docs/RUNBOOK.md). */
  ENCRYPTION_KEY_PREVIOUS: z.string().optional(),
  CRON_SECRET: z.string().min(24).optional(),
  APP_URL: z.url().optional(),
  RESEND_API_KEY: z.string().min(10).optional(),
  /** Отправитель писем, например: Shtat <noreply@example.com> (домен подтверждён в Resend) */
  MAIL_FROM: z.string().min(3).max(200).optional(),
  /** Кто отвечает за сервис и куда писать: показывается на страницах условий и конфиденциальности. */
  LEGAL_NAME: z.string().min(2).max(200).optional(),
  SUPPORT_EMAIL: z.email().optional(),
  /** Оплата через Polar (https://polar.sh). Все пять вместе или ни одной: без них тарифов нет и всё бесплатно. */
  POLAR_ACCESS_TOKEN: z.string().min(10).optional(),
  POLAR_WEBHOOK_SECRET: z.string().min(10).optional(),
  POLAR_PRODUCT_MONTH: z.uuid().optional(),
  POLAR_PRODUCT_YEAR: z.uuid().optional(),
  POLAR_SERVER: z.enum(["production", "sandbox"]).default("production"),
  TRUST_PROXY: z.enum(["true", "false"]).optional(),
  DEMO_ENABLED: z.enum(["true", "false"]).optional(),
  /** Показать сайт по ссылке без базы: только пробные компании, в памяти сервера. С DATABASE_URL не действует. */
  SHOWCASE: z.enum(["true", "false"]).optional(),
  WORKER_INLINE: z.enum(["true", "false"]).optional(),
  VERCEL: z.string().optional(),
  RAILWAY_ENVIRONMENT: z.string().optional(),
}).superRefine((e, ctx) => {
  // половина настроек оплаты тихо раздала бы продукт бесплатно
  const need = ["POLAR_ACCESS_TOKEN", "POLAR_WEBHOOK_SECRET", "POLAR_PRODUCT_MONTH", "POLAR_PRODUCT_YEAR"] as const;
  if (!need.some((k) => e[k])) return;
  for (const k of [...need, "APP_URL"] as const) if (!e[k]) ctx.addIssue({ code: "custom", path: [k], message: "payments need this variable too" });
});

function load() {
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const e = schema.parse(raw);
  const prod = e.NODE_ENV === "production", showcase = e.SHOWCASE === "true" && !e.DATABASE_URL;
  return {
    ...e,
    prod,
    showcase,
    demo: showcase || (e.DEMO_ENABLED ? e.DEMO_ENABLED === "true" : !prod),
    // X-Forwarded-For можно верить только за известным прокси
    trustProxy: e.TRUST_PROXY ? e.TRUST_PROXY === "true" : !!(e.VERCEL || e.RAILWAY_ENVIRONMENT),
    // На Railway и локально фоновые задачи крутит сам сервер, на Vercel — cron
    workerInline: e.WORKER_INLINE ? e.WORKER_INLINE === "true" : !e.VERCEL,
  };
}

let cached: ReturnType<typeof load> | undefined;
export const env = () => (cached ??= load());
