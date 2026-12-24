import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { officeOpen } from "../billing";
import { schema, systemDb } from "../db/client";
import { logError } from "../log";
import { absolute, letter, mailEnabled, sendMail } from "../mail";

const { memberships } = schema;

/** Человек считается отошедшим, если приложение не открыто пять минут. */
const AWAY = sql.raw("interval '5 minutes'");
/** Чаще одного письма в полчаса не присылаем, сколько бы ни накопилось. */
const GAP = sql.raw("interval '30 minutes'");

interface Row extends Record<string, unknown> { org_id: string; user_id: string; email: string; org: string; stamp: string; items: { kind: "ask" | "ready" | "task"; text: string; who: string }[] | null }

/**
 * «Вас ждут»: ИИ остановился и ждёт решения, работа готова к проверке или человеку дали задачу,
 * а приложение закрыто. Письмо отправляет один сервер: строка участника забирается условным обновлением.
 */
export async function mailWaiting(): Promise<number> {
  if (!mailEnabled()) return 0;
  const db = await systemDb();
  const { rows } = (await db.execute<Row>(sql`
    with away as (
      select m.org_id, m.user_id, m.role, u.email, o.name as org, m.notified_at, s.id as staff_id, greatest(m.notified_at, coalesce(s.last_seen_at, m.created_at)) as since
      from memberships m
      join users u on u.id = m.user_id and u.email_verified_at is not null
      join organizations o on o.id = m.org_id and o.demo_expires_at is null and ${officeOpen(sql`o.id`)}
      left join staff s on s.org_id = m.org_id and s.user_id = m.user_id and s.archived_at is null
      where m.notify_email and m.notified_at < now() - ${GAP} and coalesce(s.last_seen_at, m.created_at) < now() - ${AWAY}
    ), waiting as (
      select a.org_id, a.user_id, 'ask' as kind, x.summary as text, p.name as who, x.created_at as at
      from away a join approvals x on x.org_id = a.org_id and x.status = 'pending' join staff p on p.id = x.staff_id
      where a.role in ('owner', 'admin')
      union all
      select a.org_id, a.user_id, 'ready', t.title, p.name, t.updated_at
      from away a join tasks t on t.org_id = a.org_id and t.status = 'review' and t.parent_id is null join staff p on p.id = t.assignee_id
      where a.role in ('owner', 'admin') or t.created_by_id = a.user_id
      union all
      select a.org_id, a.user_id, 'task', t.title, t.created_by, t.created_at
      from away a join tasks t on t.org_id = a.org_id and t.assignee_id = a.staff_id and t.status = 'todo' and t.created_by_id is distinct from a.user_id
    )
    select a.org_id, a.user_id, a.email, a.org, a.notified_at::text as stamp,
      (select jsonb_agg(jsonb_build_object('kind', w.kind, 'text', w.text, 'who', w.who) order by w.at desc) from waiting w where w.org_id = a.org_id and w.user_id = a.user_id) as items
    from away a
    where exists (select 1 from waiting w where w.org_id = a.org_id and w.user_id = a.user_id and w.at > a.since)
    limit 50`)) as unknown as { rows: Row[] };
  let sent = 0;
  for (const r of rows) {
    const [mine] = await db.update(memberships).set({ notifiedAt: sql`now()` }).where(and(eq(memberships.orgId, r.org_id), eq(memberships.userId, r.user_id), sql`${memberships.notifiedAt} = ${r.stamp}::timestamptz`)).returning({ id: memberships.userId });
    if (!mine) continue;
    const list = r.items ?? [], verb = { ask: "needs your decision", ready: "has finished", task: "gave you a task" };
    const lines = list.slice(0, 8).map((x) => `${x.who} ${verb[x.kind]}: ${x.text}`);
    if (list.length > 8) lines.push(`And ${list.length - 8} more.`);
    try {
      if (await sendMail(r.email, list.length === 1 ? lines[0] : `${r.org}: ${list.length} things are waiting for you`, letter([...lines, "You can turn these emails off in Settings, My account."], { label: "Open the office", url: absolute("/app") }))) sent++;
    } catch (e) {
      logError("mail.waiting", e, { orgId: r.org_id });
    }
  }
  return sent;
}
