import { idParam, route } from "@/server/http/route";
import { addNote, noteSchema } from "@/server/modules/tasks";

export const POST = route({ body: noteSchema }, ({ auth, body, params }) => addNote(auth, idParam(params), body.text));
