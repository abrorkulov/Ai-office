import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AdminFrame } from "@/features/admin/frame";
import { Providers } from "@/features/app/providers";
import { env } from "@/server/env";
import { currentAuth } from "@/server/security/session";

export const metadata: Metadata = { title: "Service admin", robots: { index: false, follow: false } };
// вход и права проверяются на каждый запрос
export const instant = false;

async function Gate({ children }: { children: React.ReactNode }) {
  await connection();
  if (env().showcase) notFound();
  const auth = await currentAuth();
  if (!auth) redirect("/login#admin");
  // всем остальным страница отвечает так же, как несуществующая
  if (!auth.superadmin) notFound();
  return <Providers><AdminFrame name={auth.userName} email={auth.email}>{children}</AdminFrame></Providers>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Suspense><Gate>{children}</Gate></Suspense>;
}
