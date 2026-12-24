import { report } from "./shared/report";

// обрыв связи — не поломка, о нём экран говорит сам
const quiet = (e: unknown) => /NetworkError|Failed to fetch|Load failed|AbortError|ResizeObserver/.test(String((e as Error | null)?.message ?? e));

addEventListener("error", (e) => { if (e.error && !quiet(e.error)) void report(e.error); });
addEventListener("unhandledrejection", (e) => { if (e.reason instanceof Error && e.reason.name !== "ApiError" && !quiet(e.reason)) void report(e.reason); });
