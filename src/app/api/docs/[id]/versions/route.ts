import { idParam, route } from "@/server/http/route";
import { listVersions, restoreSchema, restoreVersion } from "@/server/modules/knowledge";

export const GET = route({}, ({ auth, params }) => listVersions(auth, idParam(params)));
export const POST = route({ body: restoreSchema }, ({ auth, body, params }) => restoreVersion(auth, idParam(params), body.versionId));
