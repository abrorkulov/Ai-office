import { Suspense } from "react";
import { AdminPage } from "@/features/admin/page";

export const instant = false;

export default function Page() {
  return <Suspense><AdminPage /></Suspense>;
}
