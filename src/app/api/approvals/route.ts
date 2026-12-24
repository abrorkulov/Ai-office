import { optionalId, route } from "@/server/http/route";
import { listApprovals } from "@/server/modules/approvals";

export const GET = route({}, ({ auth, query }) => listApprovals(auth, optionalId(query)));
