import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Frame } from "@/features/app/frame";
import { PayGate } from "@/features/billing/gate";
import { VerifyGate } from "@/features/auth/forms";
import { Providers } from "@/features/app/providers";
import { currentAuth } from "@/server/security/session";

// Внутренние страницы зависят от входа, мгновенный статический показ для них не нужен.
export const instant = false;

async function Gate({ children }: { children: React.ReactNode }) {
  await connection(); // вход проверяется на каждый запрос
  const auth = await currentAuth();
  if (!auth) redirect("/login");
  if (!auth.verified) return <VerifyGate email={auth.email} />;
  if (!auth.open) return <Providers><PayGate /></Providers>;
  return (
    <Providers>
      <Frame>{children}</Frame>
    </Providers>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
