import { idParam, route } from "@/server/http/route";
import { getTask, taskPatch, updateTask } from "@/server/modules/tasks";

export const GET = route({}, ({ auth, params }) => getTask(auth, idParam(params)));
export const PATCH = route({ body: taskPatch }, ({ auth, body, params }) => updateTask(auth, idParam(params), body));
