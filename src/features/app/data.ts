"use client";

import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, type Json } from "@/shared/api";
import { useT } from "@/shared/i18n";
import { openFresh } from "@/shared/navigate";
import type * as S from "@/server/modules/staff";
import type * as Tr from "@/server/modules/tasks";
import type * as Tt from "@/server/modules/schedule";
import type * as Sg from "@/server/modules/approvals";
import type * as C from "@/server/modules/clients";
import type * as Mo from "@/server/modules/models";
import type * as Si from "@/server/modules/sites";
import type * as Sp from "@/server/modules/spending";
import type * as A from "@/server/modules/accounts";
import type * as Id from "@/server/modules/identity";
import type * as K from "@/server/modules/knowledge";
import type * as E from "@/server/modules/events";
import type * as D from "@/server/modules/day";
import type * as Bi from "@/server/billing";
import type * as Ib from "@/server/modules/inbox";
import type { Auth } from "@/server/security/session";

type Out<F extends (...a: never[]) => Promise<unknown>> = Json<Awaited<ReturnType<F>>>;
export type Me = Omit<Auth, "sessionId"> & Out<typeof Id.myProfile> & { orgs: Out<typeof A.myOrgs>; /** Сервис берёт оплату. */ paid: boolean };
export type Plan = Out<typeof Bi.planOf>;
export type Overview = Out<typeof S.overview>;
export type Person = Overview["staff"][number];
export type Member = Out<typeof S.getStaff>;
export type Chat = Out<typeof S.chatHistory>;
export type TaskRow = Out<typeof Tr.listTasks>[number];
export type TaskFull = Out<typeof Tr.getTask>;
export type ApprovalRow = Out<typeof Sg.listApprovals>[number];
export type ScheduleRow = Out<typeof Tt.listSchedules>[number];
export type Contact = Out<typeof C.listContacts>[number];
export type ContactFull = Out<typeof C.getContact>;
export type Deal = Out<typeof C.listDeals>[number];
export type Connection = Out<typeof Mo.listConnections>[number];
export type Wire = Out<typeof Mo.wiring>[number];
export type Monitor = Out<typeof Si.listMonitors>[number];
export type Usage = Out<typeof Sp.usage>;
export type Budget = Out<typeof Sp.budget>;
export type People = Out<typeof A.orgPeople>;
export type DocRow = Out<typeof K.listDocs>[number];
export type Doc = Out<typeof K.getDoc>;
export type DocVersion = Out<typeof K.listVersions>[number];
export type DayData = Out<typeof D.companyDay>;
export type TeamLoad = Out<typeof D.teamLoad>;
export type LogRow = Out<typeof E.auditLog>[number];
export type Thread = Out<typeof Ib.listThreads>[number];
export type ThreadFull = Out<typeof Ib.threadMessages>;
export type Channel = Out<typeof Ib.channelState>;

const get = <T,>(key: QueryKey, path: string, every?: number, enabled = true) => ({ queryKey: key, queryFn: () => api.get<T>(path), refetchInterval: every, enabled });
const keep = <T,>(p: T | undefined) => p;

export const useMe = () => useQuery(get<Me>(["me"], "/me", 60_000));
/** Руководит ли человек. Пока ответ не пришёл — нет: иначе у сотрудника мелькнут чужие кнопки. */
export const useBoss = () => {
  const role = useMe().data?.role;
  return !!role && role !== "member";
};
/** Главная опрашивается чаще, пока кто-то работает. */
export const useOverview = () =>
  useQuery({ ...get<Overview>(["overview"], "/overview"), refetchInterval: (q) => (q.state.data?.tasks.some((t) => t.status === "running") ? 2500 : 6000) });
export const useMember = (id: string) => useQuery(get<Member>(["staff", id], `/staff/${id}`, 8000));
export const useChat = (id: string) => useQuery(get<Chat>(["chat", id], `/staff/${id}/chat`, 2500));
export const useTasks = () => useQuery(get<TaskRow[]>(["tasks"], "/tasks", 4000));
export const useTask = (id: string) => useQuery(get<TaskFull>(["task", id], `/tasks/${id}`, 2500));
export const useApprovals = () => useQuery(get<ApprovalRow[]>(["approvals"], "/approvals", 5000));
export const useSchedule = () => useQuery(get<ScheduleRow[]>(["schedule"], "/schedule", 20_000));
export const useContacts = (q: string) => useQuery({ ...get<Contact[]>(["contacts", q], `/contacts?q=${encodeURIComponent(q)}`), placeholderData: keep });
export const useContact = (id: string | null) => useQuery(get<ContactFull>(["contact", id ?? ""], `/contacts/${id}`, 15_000, !!id));
export const useDeals = () => useQuery(get<Deal[]>(["deals"], "/deals", 15_000));
export const useThreads = () => useQuery(get<Thread[]>(["threads"], "/threads", 5000));
/** Пока ИИ готовит ответ, спрашиваем чаще. */
export const useThread = (id: string | null) => useQuery({ ...get<ThreadFull>(["thread", id ?? ""], `/threads/${id}`, 4000, !!id), refetchInterval: (q) => (q.state.data?.draft.busy ? 1500 : 4000) });
export const useDocs = (q: string) => useQuery({ ...get<DocRow[]>(["docs", q], `/docs?q=${encodeURIComponent(q)}`), placeholderData: keep });
export const useDoc = (id: string | null) => useQuery(get<Doc>(["doc", id ?? ""], `/docs/${id}`, undefined, !!id));
export const useVersions = (id: string) => useQuery(get<DocVersion[]>(["versions", id], `/docs/${id}/versions`));
export const useDay = (date: string, tz: string, live: boolean) => useQuery({ ...get<DayData>(["day", date, tz], `/day?date=${date}&tz=${encodeURIComponent(tz)}`, live ? 10_000 : undefined), placeholderData: keep });
export const useLoad = () => useQuery(get<TeamLoad>(["load"], "/staff/load", 15_000));
export const useWiring = () => useQuery(get<Wire[]>(["wiring"], "/staff/wiring"));
export const useConnections = (on = true) => useQuery(get<Connection[]>(["connections"], "/connections", undefined, on));
export const useMonitors = () => useQuery(get<Monitor[]>(["monitors"], "/monitors", 15_000));
export const usePeople = () => useQuery(get<People>(["people"], "/org/people"));
export const useUsage = (days: number) => useQuery({ ...get<Usage>(["usage", days], `/usage?days=${days}`), placeholderData: keep });
export const usePlan = () => useQuery(get<Plan>(["plan"], "/billing"));
export const useBudget = () => useQuery(get<Budget>(["budget"], "/org/budget"));
export const useLog = () => useQuery(get<LogRow[]>(["log"], "/org/audit", 15_000));
export const useChannel = () => useQuery(get<Channel>(["channel"], "/channels"));
export const useSessions = () => useQuery(get<Out<typeof A.mySessions>>(["sessions"], "/me/sessions"));

/** Перейти в другую свою компанию. Страница открывается заново: чужих данных в памяти не остаётся. */
export const useEnter = () => useAct((orgId: string) => api.post("/auth/switch", { orgId }), () => openFresh("/app"));

/** Действие: ошибку показываем сразу, после успеха обновляем все списки. */
export function useAct<V = void, R = unknown>(fn: (v: V) => Promise<R>, done?: string | ((r: R, v: V) => void)) {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      if (typeof done === "string") toast.success(t(done));
      else done?.(r, v);
    },
    onError: (e: Error) => toast.error(t(e.message)),
    onSettled: () => qc.invalidateQueries(),
  });
}
