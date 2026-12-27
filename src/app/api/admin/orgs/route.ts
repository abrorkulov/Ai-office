import { route } from "@/server/http/route";
import { adminOrgs, orgsQuery } from "@/server/modules/admin";

export const GET = route({ admin: true }, ({ query }) => adminOrgs(orgsQuery.parse(Object.fromEntries(query))));
