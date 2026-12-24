import { Suspense } from "react";
import { MessagesPage } from "@/features/clients/chats";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <MessagesPage />
    </Suspense>
  );
}
