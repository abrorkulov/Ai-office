import { Suspense } from "react";
import { DocsPage } from "@/features/docs/page";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <DocsPage />
    </Suspense>
  );
}
