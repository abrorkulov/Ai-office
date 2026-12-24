import { kickIdle } from "@/server/http/kick";
import { route } from "@/server/http/route";
import { overview } from "@/server/modules/staff";

export const maxDuration = 300;
export const GET = route({}, ({ auth }) => {
  kickIdle();
  return overview(auth);
});
