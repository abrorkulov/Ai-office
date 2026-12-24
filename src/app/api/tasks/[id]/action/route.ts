import { kick } from "@/server/http/kick";
import { idParam, route } from "@/server/http/route";
import { actOnTask, taskAction } from "@/server/modules/tasks";

export const maxDuration = 300;

export const POST = route({ body: taskAction }, async ({ auth, body, params }) => {
  const r = await actOnTask(auth, idParam(params), body);
  kick();
  return r;
});
