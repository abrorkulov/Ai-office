"use client";

import { useQuery } from "@tanstack/react-query";
import { api, type Json } from "@/shared/api";
import type * as A from "@/server/modules/admin";

type Out<F extends (...a: never[]) => Promise<unknown>> = Json<Awaited<ReturnType<F>>>;
export type Stats = Out<typeof A.adminOverview>;
export type Org = Out<typeof A.adminOrgs>[number];
export type OrgFull = Out<typeof A.adminOrg>;
export type User = Out<typeof A.adminUsers>[number];
export type Entry = Out<typeof A.adminJournal>[number];

const keep = <T,>(p: T | undefined) => p;
const find = (q: string, kind: string) => `?${new URLSearchParams({ q, kind })}`;
export const useStats = () => useQuery({ queryKey: ["admin"], queryFn: () => api.get<Stats>("/admin"), refetchInterval: 30_000 });
export const useOrgs = (q: string, kind: string) => useQuery({ queryKey: ["admin", "orgs", q, kind], queryFn: () => api.get<Org[]>(`/admin/orgs${find(q, kind)}`), placeholderData: keep });
export const useOrg = (id: string) => useQuery({ queryKey: ["admin", "org", id], queryFn: () => api.get<OrgFull>(`/admin/orgs/${id}`) });
export const useUsers = (q: string, kind: string) => useQuery({ queryKey: ["admin", "users", q, kind], queryFn: () => api.get<User[]>(`/admin/users${find(q, kind)}`), placeholderData: keep });
export const useJournal = () => useQuery({ queryKey: ["admin", "log"], queryFn: () => api.get<Entry[]>("/admin/log") });
