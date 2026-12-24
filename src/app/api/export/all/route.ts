import { route } from "@/server/http/route";
import { exportAll } from "@/server/modules/export";

export const maxDuration = 300;

export const GET = route({ roles: ["owner"], unpaid: true, limit: [5, 3600] }, async ({ auth }) => {
  const name = `shtat-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(await exportAll(auth), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
});
