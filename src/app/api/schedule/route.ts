import { route } from "@/server/http/route";
import { createSchedule, scheduleSchema, listSchedules } from "@/server/modules/schedule";

export const GET = route({}, ({ auth }) => listSchedules(auth));
export const POST = route({ roles: ["owner", "admin"], body: scheduleSchema }, ({ auth, body }) => createSchedule(auth, body));
