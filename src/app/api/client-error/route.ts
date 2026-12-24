import { z } from "zod";
import { route } from "@/server/http/route";
import { logError } from "@/server/log";

const text = (n: number) => z.string().max(20_000).transform((s) => s.slice(0, n));
const body = z.object({ message: text(500), digest: text(100).optional(), path: text(200), stack: text(1500).optional() });

/** Поломка в браузере: без этого о ней знает только тот, у кого она случилась. */
export const POST = route({ auth: false, limit: [20, 60], body }, async ({ body: b }) => ({ id: logError("browser", { message: b.message, digest: b.digest, stack: `\n${b.stack ?? ""}` }, { path: b.path }) }));
