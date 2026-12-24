import { Suspense } from "react";
import { TeamPage } from "@/features/team/page";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <TeamPage />
    </Suspense>
  );
}
