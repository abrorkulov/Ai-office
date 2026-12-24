import "server-only";
import { after } from "next/server";
import { drainRuns, nudge } from "../agent/worker";
import { logError } from "../log";

/** Запускает очередь сразу после ответа клиенту, не дожидаясь фонового прохода. */
export const kick = () => after(() => drainRuns(3, 60_000).catch((e) => void logError("kick", e)));

/** То же от чтения главной: подхватывает расписание и работы, оставшиеся без исполнителя. */
export const kickIdle = () => after(() => nudge().catch((e) => void logError("nudge", e)));
