import { route } from "@/server/http/route";
import { portal } from "@/server/billing";

export const POST = route({ unpaid: true, limit: [30, 3600] }, ({ auth }) => portal(auth));
