import { z } from "zod";
import { route } from "@/server/http/route";
import { confirmEmail } from "@/server/modules/identity";

export const POST = route({ auth: false, limit: [20, 900], body: z.object({ token: z.string().min(20).max(100) }) }, ({ body }) => confirmEmail(body.token));
