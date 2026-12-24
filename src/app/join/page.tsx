import type { Metadata } from "next";
import { JoinForm } from "@/features/auth/forms";

export const metadata: Metadata = { title: "Join the team", referrer: "no-referrer" };

export default function Page() {
  return <JoinForm />;
}
