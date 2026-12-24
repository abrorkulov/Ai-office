import { env } from "./env";

/** Адрес сайта для поисковиков и превью ссылок. Без APP_URL — адрес, который выдал хостинг. */
export function siteUrl() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.RAILWAY_PUBLIC_DOMAIN;
  return (env().APP_URL ?? (host ? `https://${host}` : "http://localhost:3000")).replace(/\/$/, "");
}
