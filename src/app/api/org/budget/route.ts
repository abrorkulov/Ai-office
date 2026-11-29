import { route } from "@/server/http/route";
import { budget, budgetSchema, setBudget } from "@/server/modules/insights";

export const GET = route({ roles: ["owner", "admin"] }, ({ auth }) => budget(auth));
export const PUT = route({ roles: ["owner", "admin"], body: budgetSchema }, ({ auth, body }) => setBudget(auth, body.usd));
