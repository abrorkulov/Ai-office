import { idParam, route } from "@/server/http/route";
import { addTouch, touchSchema } from "@/server/modules/clients";

export const POST = route({ body: touchSchema }, ({ auth, body, params }) => addTouch(auth, idParam(params), body));
