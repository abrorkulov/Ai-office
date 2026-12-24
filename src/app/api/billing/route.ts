import { route } from "@/server/http/route";
import { planOf } from "@/server/billing";

export const GET = route({ unpaid: true }, ({ auth }) => planOf(auth));
