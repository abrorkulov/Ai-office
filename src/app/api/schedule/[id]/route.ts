import { idParam, route } from "@/server/http/route";
import { deleteSchedule, schedulePatch, updateSchedule } from "@/server/modules/schedule";

export const PATCH = route({ roles: ["owner", "admin"], body: schedulePatch }, ({ auth, body, params }) => updateSchedule(auth, idParam(params), body));
export const DELETE = route({ roles: ["owner", "admin"] }, ({ auth, params }) => deleteSchedule(auth, idParam(params)));
