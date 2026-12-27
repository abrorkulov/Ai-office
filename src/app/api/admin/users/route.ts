import { route } from "@/server/http/route";
import { adminUsers, usersQuery } from "@/server/modules/admin";

export const GET = route({ admin: true }, ({ auth, query }) => adminUsers(auth, usersQuery.parse(Object.fromEntries(query))));
