import { kick } from "@/server/http/kick";
import { route } from "@/server/http/route";
import { createTask, listTasks, taskSchema } from "@/server/modules/tasks";

export const maxDuration = 300;

export const GET = route({}, ({ auth }) => listTasks(auth));
export const POST = route({ limit: [40, 60], body: taskSchema }, async ({ auth, body }) => {
  const r = await createTask(auth, body);
  kick();
  return r;
});
