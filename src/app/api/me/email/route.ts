import { route } from "@/server/http/route";
import { emailChangeSchema, requestEmailChange, resendVerification } from "@/server/modules/identity";

/** POST — прислать письмо для подтверждения ещё раз, PUT — сменить адрес. */
export const POST = route({ unverified: true, limit: [10, 900] }, ({ auth }) => resendVerification(auth));
export const PUT = route({ unverified: true, body: emailChangeSchema }, ({ auth, body }) => requestEmailChange(auth, body));
