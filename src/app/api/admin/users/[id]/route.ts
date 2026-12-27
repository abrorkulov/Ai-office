import { idParam, route } from "@/server/http/route";
import { setUser, userPatch } from "@/server/modules/admin";

export const PATCH = route({ admin: true, body: userPatch }, ({ auth, params, body }) => setUser(auth, idParam(params), body));
