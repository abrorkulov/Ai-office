import { route } from "@/server/http/route";
import { adminOverview } from "@/server/modules/admin";

export const GET = route({ admin: true }, ({ auth }) => adminOverview(auth));
