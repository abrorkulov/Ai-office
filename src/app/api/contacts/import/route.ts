import { route } from "@/server/http/route";
import { importContacts, importSchema } from "@/server/modules/import";

export const POST = route({ body: importSchema, limit: [10, 600] }, ({ auth, body }) => importContacts(auth, body.csv));
