import { route } from "@/server/http/route";
import { checkout, checkoutSchema } from "@/server/billing";

export const POST = route({ roles: ["owner"], unpaid: true, limit: [20, 3600], body: checkoutSchema }, ({ auth, body }) => checkout(auth, body));
