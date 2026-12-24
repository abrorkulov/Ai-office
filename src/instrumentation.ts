import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("./server/env");
  if (!env().workerInline) return;
  const { startWorker } = await import("./server/agent/worker");
  startWorker();
}

/** Ошибки самих страниц: обработчики API пишут свои сами. */
export const onRequestError: Instrumentation.onRequestError = async (e, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logError } = await import("./server/log");
  logError("page", e, { path: request.path.split("?")[0], route: context.routePath });
};
