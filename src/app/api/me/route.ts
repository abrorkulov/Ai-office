import { billingEnabled } from "@/server/billing/polar";
import { route } from "@/server/http/route";
import { myOrgs } from "@/server/modules/accounts";
import { deleteAccount, myProfile, passwordOnly, profileSchema, updateProfile } from "@/server/modules/identity";

export const GET = route({ unverified: true, unpaid: true }, async ({ auth }) => {
  const { sessionId: _, ...me } = auth;
  const [orgs, profile] = await Promise.all([myOrgs(auth), myProfile(auth)]);
  return { ...me, ...profile, orgs, paid: billingEnabled() };
});
export const PATCH = route({ unpaid: true, body: profileSchema }, ({ auth, body }) => updateProfile(auth, body));
export const DELETE = route({ unverified: true, unpaid: true, body: passwordOnly }, ({ auth, body }) => deleteAccount(auth, body.password));
