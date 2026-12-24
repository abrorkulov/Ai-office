import { Suspense } from "react";
import { DealsPage } from "@/features/clients/deals";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <DealsPage />
    </Suspense>
  );
}
