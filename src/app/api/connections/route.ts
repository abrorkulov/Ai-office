import { route } from "@/server/http/route";
import { connect, connectionSchema, listConnections } from "@/server/modules/models";

export const GET = route({ roles: ["owner", "admin"] }, ({ auth }) => listConnections(auth));
export const POST = route({ roles: ["owner", "admin"], limit: [20, 3600], body: connectionSchema }, ({ auth, body }) => connect(auth, body));
