import type { NextRequest } from "next/server";
import { z } from "zod";
import { refresh } from "@/server/billing";
import { billingEnabled, signed } from "@/server/billing/polar";
import { kick } from "@/server/http/kick";
import { logError } from "@/server/log";

export const maxDuration = 300;
const event = z.object({ type: z.string(), data: z.object({ id: z.string().min(1).max(100) }) });

/**
 * Вебхук Polar. Подлинность доказывает подпись. Из тела берётся только номер подписки, а её состояние
 * запрашивается у Polar заново: события повторяются и приходят не по порядку.
 */
export async function POST(req: NextRequest) {
  if (!billingEnabled()) return new Response(null, { status: 404 });
  if (Number(req.headers.get("content-length") ?? 0) > 512 * 1024) return new Response(null, { status: 413 });
  const raw = await req.text();
  if (!signed(raw, req.headers)) return new Response(null, { status: 403 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return new Response(null, { status: 400 }); }
  const e = event.safeParse(body);
  if (!e.success || !e.data.type.startsWith("subscription.")) return new Response(null, { status: 202 });
  try {
    await refresh(e.data.data.id);
    kick(); // оплатили — отложенная работа продолжается сразу
    return new Response(null, { status: 202 });
  } catch (x) {
    logError("billing", x);
    return new Response(null, { status: 500 }); // Polar повторит
  }
}
