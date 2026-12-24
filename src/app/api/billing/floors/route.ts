import { route } from "@/server/http/route";
import { floorsSchema, setFloors } from "@/server/billing";

export const PUT = route({ roles: ["owner"], limit: [20, 3600], body: floorsSchema }, ({ auth, body }) => setFloors(auth, body.floors));
