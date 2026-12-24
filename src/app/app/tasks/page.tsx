import { Suspense } from "react";
import { TasksPage } from "@/features/tasks/page";

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <TasksPage />
    </Suspense>
  );
}
