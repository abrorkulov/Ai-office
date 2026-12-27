import { idParam, route } from "@/server/http/route";
import { adminOrg, orgPatch, orgRemove, removeOrg, setOrg } from "@/server/modules/admin";

export const GET = route({ admin: true }, ({ params }) => adminOrg(idParam(params)));
export const PATCH = route({ admin: true, body: orgPatch }, ({ auth, params, body }) => setOrg(auth, idParam(params), body));
export const DELETE = route({ admin: true, body: orgRemove }, ({ auth, params, body }) => removeOrg(auth, idParam(params), body));
