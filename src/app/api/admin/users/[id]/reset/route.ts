import { idParam, route } from "@/server/http/route";
import { resetUser, withPassword } from "@/server/modules/admin";

export const POST = route({ admin: true, body: withPassword }, ({ auth, params, body }) => resetUser(auth, idParam(params), body.password));
