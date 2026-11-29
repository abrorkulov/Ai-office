import type { Metadata } from "next";
import { CalendarPage } from "@/features/calendar/calendar";

export const metadata: Metadata = { title: "Календарь" };

export default function Page() {
  return <CalendarPage />;
}
