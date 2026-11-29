import { route } from "@/server/http/route";
import { addFloor, addFloorSchema, listFloors } from "@/server/modules/floors";

export const GET = route({}, ({ auth }) => listFloors(auth));
export const POST = route({ roles: ["owner", "admin"], body: addFloorSchema, limit: [20, 60] }, ({ auth, body }) => addFloor(auth, body.layout));
