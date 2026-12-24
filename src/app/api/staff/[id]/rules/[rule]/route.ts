import { idParam, route } from "@/server/http/route";
import { deleteRule } from "@/server/modules/staff";

export const DELETE = route({ roles: ["owner", "admin"] }, ({ auth, params }) => deleteRule(auth, idParam(params), idParam(params, "rule")));
