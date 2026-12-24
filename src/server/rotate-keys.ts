import { eq, isNotNull, or } from "drizzle-orm";
import { closeDb, schema, systemDb, tenant } from "./db/client";
import { env } from "./env";
import { decryptSecret, encryptSecret } from "./security/crypto";

/** npm run keys:rotate — перешифровывает все секреты новым ENCRYPTION_KEY. Повторный запуск безопасен. */
async function main() {
  if (!env().ENCRYPTION_KEY || !env().ENCRYPTION_KEY_PREVIOUS) throw new Error("Нужны ENCRYPTION_KEY (новый) и ENCRYPTION_KEY_PREVIOUS (прежний)");
  const db = await systemDb(), { organizations, connections, channels, users } = schema;
  let n = 0;
  const again = (id: string, v: string) => { n++; return encryptSecret(id, decryptSecret(id, v)); };
  for (const { id } of await db.select({ id: organizations.id }).from(organizations)) {
    await tenant(id, async (tx) => {
      for (const c of await tx.select({ id: connections.id, v: connections.keyEnc }).from(connections)) await tx.update(connections).set({ keyEnc: again(id, c.v) }).where(eq(connections.id, c.id));
      for (const c of await tx.select({ id: channels.id, v: channels.tokenEnc }).from(channels)) await tx.update(channels).set({ tokenEnc: again(id, c.v) }).where(eq(channels.id, c.id));
    });
  }
  for (const u of await db.select().from(users).where(or(isNotNull(users.totpEnc), isNotNull(users.totpPendingEnc)))) {
    await db.update(users).set({ totpEnc: u.totpEnc && again(`user:${u.id}`, u.totpEnc), totpPendingEnc: u.totpPendingEnc && again(`user:${u.id}`, u.totpPendingEnc) }).where(eq(users.id, u.id));
  }
  await closeDb();
  console.log(`Перешифровано секретов: ${n}`);
}

main().catch((e) => {
  console.error("Ключ не заменён:", e instanceof Error ? e.message : e);
  process.exit(1);
});
