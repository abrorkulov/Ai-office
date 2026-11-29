import { z } from "zod";
import { route } from "@/server/http/route";
import { removeFloor } from "@/server/modules/floors";

export const DELETE = route({ roles: ["owner", "admin"] }, ({ auth, params }) => removeFloor(auth, z.coerce.number().int().min(3).max(10).parse(params.n)));
