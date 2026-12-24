import { route } from "@/server/http/route";
import { transferOrg, transferSchema } from "@/server/modules/identity";

export const POST = route({ roles: ["owner"], unpaid: true, body: transferSchema }, ({ auth, body }) => transferOrg(auth, body));
