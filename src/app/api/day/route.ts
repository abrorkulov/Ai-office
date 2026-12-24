import { route } from "@/server/http/route";
import { companyDay, dayQuery } from "@/server/modules/day";

export const GET = route({}, ({ auth, query }) => companyDay(auth, dayQuery.parse(Object.fromEntries(query))));
