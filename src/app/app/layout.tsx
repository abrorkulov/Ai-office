import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Frame } from "@/features/app/frame";
import { Closed, PayGate } from "@/features/billing/gate";
import { VerifyGate } from "@/features/auth/forms";
import { Providers } from "@/features/app/providers";
import { env } from "@/server/env";
import { expiryOf } from "@/server/modules/showcase";
import { currentAuth, rawToken } from "@/server/security/session";

// Внутренние страницы зависят от входа, мгновенный статический показ для них не нужен.
export const instant = false;

async function Gate({ children }: { children: React.ReactNode }) {
  await connection(); // вход проверяется на каждый запрос
  // в витрине гостя узнаёт API: странице не нужно поднимать вторую базу в памяти
  if (env().showcase) return expiryOf(await rawToken()) ? <Office>{children}</Office> : redirect("/login");
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (auth.blocked) return <Providers><Closed /></Providers>;
  if (!auth.verified) return <VerifyGate email={auth.email} />;
  if (!auth.open) return <Providers><PayGate /></Providers>;
  return <Office>{children}</Office>;
}

const Office = ({ children }: { children: React.ReactNode }) => (
  <Providers>
    <Frame>{children}</Frame>
  </Providers>
);

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
