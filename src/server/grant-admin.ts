import { eq } from "drizzle-orm";
import { closeDb, schema, systemDb } from "./db/client";

/**
 * npm run admin:grant -- почта [--revoke]
 * Первый управляющий сервисом появляется только так: командой на сервере, у которого есть доступ к базе.
 * Дальше права раздают сами управляющие в /admin-shtat.
 */
async function main() {
  const args = process.argv.slice(2), revoke = args.includes("--revoke"), email = args.find((x) => !x.startsWith("--"))?.trim().toLowerCase();
  if (!email) throw new Error("Укажите почту: npm run admin:grant -- name@company.com");
  if (!process.env.DATABASE_URL) throw new Error("Нужна DATABASE_URL той базы, где зарегистрирован аккаунт");
  const db = await systemDb(), { users, adminLog } = schema;
  await db.transaction(async (tx) => {
    const [u] = await tx.update(users).set({ superadmin: !revoke }).where(eq(users.email, email)).returning({ id: users.id, name: users.name });
    if (!u) throw new Error("Аккаунта с такой почтой нет. Сначала зарегистрируйтесь на сайте");
    await tx.insert(adminLog).values({ actorId: null, actorName: "Server", action: revoke ? "user.demoted" : "user.promoted", subject: u.name });
  });
  console.log(revoke ? "Права управляющего сняты" : "Готово: аккаунт управляет сервисом, адрес /admin-shtat");
}

main().then(closeDb).catch((e) => {
  console.error("Права не изменены:", e instanceof Error ? e.message : e);
  process.exit(1);
});
