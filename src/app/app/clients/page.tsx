import { Suspense } from "react";
import { ClientsPage } from "@/features/clients/clients";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <ClientsPage />
    </Suspense>
  );
}
