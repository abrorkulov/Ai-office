import { z } from "zod";
import { route } from "@/server/http/route";
import { createOrg, deleteOrg, deleteOrgSchema, orgSchema, renameOrg } from "@/server/modules/accounts";

export const POST = route({ unpaid: true, limit: [5, 3600], body: orgSchema }, ({ auth, body }) => createOrg(auth, body.company));
export const PATCH = route({ roles: ["owner", "admin"], body: z.object({ name: z.string().trim().min(1).max(80) }) }, ({ auth, body }) => renameOrg(auth, body.name));
export const DELETE = route({ roles: ["owner"], unverified: true, unpaid: true, body: deleteOrgSchema }, ({ auth, body }) => deleteOrg(auth, body));
