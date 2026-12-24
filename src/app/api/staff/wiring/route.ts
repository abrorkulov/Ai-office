import { route } from "@/server/http/route";
import { wiring } from "@/server/modules/models";

export const GET = route({ roles: ["owner", "admin"] }, ({ auth }) => wiring(auth));
