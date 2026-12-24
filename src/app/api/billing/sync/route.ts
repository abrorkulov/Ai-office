import { route } from "@/server/http/route";
import { sync, syncSchema } from "@/server/billing";

export const POST = route({ roles: ["owner"], unpaid: true, limit: [60, 600], body: syncSchema }, ({ auth, body }) => sync(auth, body.checkout));
