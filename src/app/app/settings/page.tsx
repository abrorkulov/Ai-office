import { Suspense } from "react";
import { SettingsPage } from "@/features/settings/page";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}
