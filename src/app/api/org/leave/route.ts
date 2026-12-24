import { route } from "@/server/http/route";
import { leaveOrg } from "@/server/modules/identity";

export const POST = route({ unverified: true, unpaid: true }, ({ auth }) => leaveOrg(auth));
