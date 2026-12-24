import { route } from "@/server/http/route";
import { teamLoad } from "@/server/modules/day";

export const GET = route({}, ({ auth }) => teamLoad(auth));
