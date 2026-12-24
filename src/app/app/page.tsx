import { Suspense } from "react";
import { HomePage } from "@/features/home/page";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <HomePage />
    </Suspense>
  );
}
