import type { Metadata } from "next";
import { RegisterForm, RegisterSoon } from "@/features/auth/forms";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "New company", referrer: "no-referrer" };

export default function Page() {
  return env().showcase ? <RegisterSoon /> : <RegisterForm />;
}
