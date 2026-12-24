import { Suspense } from "react";
import { MemberPage } from "@/features/team/member";

async function Open({ params }: { params: Promise<{ id: string }> }) {
  return <MemberPage id={(await params).id} />;
}

// вместо страницы может стоять экран оплаты или подтверждения почты
export const instant = false;

export default function Page(p: { params: Promise<{ id: string }> }) {
  return (
    <Suspense>
      <Open params={p.params} />
    </Suspense>
  );
}
