import { idParam, route } from "@/server/http/route";
import { addRule, ruleSchema } from "@/server/modules/staff";

export const POST = route({ roles: ["owner", "admin"], body: ruleSchema }, ({ auth, body, params }) => addRule(auth, idParam(params), body.text));
