import { idParam, route } from "@/server/http/route";
import { deleteTouch } from "@/server/modules/clients";

export const DELETE = route({}, ({ auth, params }) => deleteTouch(auth, idParam(params), idParam(params, "touch")));
