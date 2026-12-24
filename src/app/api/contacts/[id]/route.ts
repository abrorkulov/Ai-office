import { idParam, route } from "@/server/http/route";
import { contactPatch, deleteContact, getContact, updateContact } from "@/server/modules/clients";

export const GET = route({}, ({ auth, params }) => getContact(auth, idParam(params)));
export const PATCH = route({ body: contactPatch }, ({ auth, body, params }) => updateContact(auth, idParam(params), body));
export const DELETE = route({ roles: ["owner", "admin"] }, ({ auth, params }) => deleteContact(auth, idParam(params)));
