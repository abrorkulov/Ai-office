import { ChartNoAxesColumn, Contact, FileText, Handshake, ListChecks, MessageCircle, Orbit, Settings, UsersRound } from "lucide-react";

/**
 * Раздел — это комната со своей стеной. Цвета комнат лежат в globals.css под [data-room]:
 * внутри комнаты обычные цвета (ground, paper, ink…) сами становятся её оттенками.
 */
export const ROOMS = [
  { id: "office", href: "/app", label: "Офис", icon: Orbit },
  { id: "tasks", href: "/app/tasks", label: "Задачи", icon: ListChecks },
  { id: "team", href: "/app/team", label: "Команда", icon: UsersRound },
  { id: "docs", href: "/app/docs", label: "Документы", icon: FileText },
  { id: "summary", href: "/app/summary", label: "Сводка", icon: ChartNoAxesColumn },
  { id: "messages", href: "/app/messages", label: "Сообщения", icon: MessageCircle },
  { id: "clients", href: "/app/clients", label: "Клиенты", icon: Contact },
  { id: "deals", href: "/app/deals", label: "Сделки", icon: Handshake },
  { id: "settings", href: "/app/settings", label: "Настройки", icon: Settings },
] as const;
export type RoomId = (typeof ROOMS)[number]["id"];

/** Управление сервисом живёт в той же графитовой комнате, что и настройки. */
export const ADMIN = "/admin-shtat";
export const roomOf = (path: string): RoomId => (path.startsWith(ADMIN) ? "settings" : ROOMS.find((r) => r.id !== "office" && (path === r.href || path.startsWith(`${r.href}/`)))?.id ?? "office");
