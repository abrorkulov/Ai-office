import { route } from "@/server/http/route";
import { end, endingSchema } from "@/server/billing";

export const PUT = route({ roles: ["owner", "admin"], unpaid: true, limit: [20, 3600], body: endingSchema }, ({ auth, body }) => end(auth, body.ending));
