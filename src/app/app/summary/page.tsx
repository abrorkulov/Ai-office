import { Suspense } from "react";
import { SummaryPage } from "@/features/home/summary";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <SummaryPage />
    </Suspense>
  );
}
