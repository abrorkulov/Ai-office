import { idParam, route } from "@/server/http/route";
import { signOutUser } from "@/server/modules/admin";

export const DELETE = route({ admin: true }, ({ auth, params }) => signOutUser(auth, idParam(params)));
