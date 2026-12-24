import { idParam, route } from "@/server/http/route";
import { linkSchema, threadToContact } from "@/server/modules/inbox";

export const POST = route({ body: linkSchema }, ({ auth, body, params }) => threadToContact(auth, idParam(params), body.contactId));
