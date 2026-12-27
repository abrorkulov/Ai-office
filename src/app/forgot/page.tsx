import type { Metadata } from "next";
import { ForgotForm } from "@/features/auth/forms";
import { mailEnabled } from "@/server/mail";

export const metadata: Metadata = { title: "Reset password" };

export default function Page() {
  return <ForgotForm mail={mailEnabled()} />;
}
