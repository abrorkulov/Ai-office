import type { Metadata } from "next";
import { ConfirmForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Confirm email", referrer: "no-referrer", robots: { index: false } };

export default function Page() {
  return <ConfirmForm />;
}
