import { route } from "@/server/http/route";
import { adminJournal } from "@/server/modules/admin";

export const GET = route({ admin: true }, () => adminJournal());
