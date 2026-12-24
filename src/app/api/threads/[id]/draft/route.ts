import { kick } from "@/server/http/kick";
import { idParam, route } from "@/server/http/route";
import { draftReply, draftSchema } from "@/server/modules/inbox";

export const maxDuration = 300;
export const POST = route({ body: draftSchema, limit: [20, 60] }, async ({ auth, body, params }) => {
  const r = await draftReply(auth, idParam(params), body.hint);
  kick();
  return r;
});
