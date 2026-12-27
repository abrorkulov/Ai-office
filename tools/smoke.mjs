/**
 * Дымовая проверка готовой сборки: node tools/smoke.mjs [адрес]
 * Проходит путь новой компании: регистрация, работа с данными, выгрузка, удаление. Своих следов не оставляет.
 * Для проверки фоновых задач нужен тот же CRON_SECRET, что у сервера.
 */
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, ""), origin = new URL(base).origin;
let cookie = "", bad = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${extra}`}`); if (!ok) bad++; };
async function send(method, path, body, headers = {}) {
  const res = await fetch(base + path, { method, redirect: "manual", headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json", origin, "sec-fetch-site": "same-origin" }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const c of res.headers.getSetCookie()) cookie = c.split(";")[0];
  return { status: res.status, headers: res.headers, text: await res.text() };
}
const json = (r) => { try { return JSON.parse(r.text); } catch { return {}; } };

for (let i = 0; ; i++) {
  const r = await send("GET", "/api/health").catch(() => null);
  if (r?.status === 200) { check("сервер и база отвечают", true); break; }
  if (i > 40) { check("сервер и база отвечают", false, r?.text); process.exit(1); }
  await new Promise((s) => setTimeout(s, 500));
}
for (const p of ["/", "/login", "/register", "/forgot", "/privacy", "/terms", "/security", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/icon.svg", "/icons/192.png"]) check(p, (await send("GET", p)).status === 200);
const home = await send("GET", "/");
check("заголовки защиты", /default-src 'self'/.test(home.headers.get("content-security-policy") ?? "") && home.headers.get("x-frame-options") === "DENY" && !home.headers.has("x-powered-by"));
check("нет такой страницы", (await send("GET", "/no-such-page")).status === 404);
check("без входа данных нет", (await send("GET", "/api/contacts?q=")).status === 401);
check("чужой сайт не может писать", (await send("POST", "/api/auth/register", {}, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status === 403);

const id = crypto.randomUUID(), email = `smoke-${id}@example.com`, password = crypto.randomUUID();
const reg = await send("POST", "/api/auth/register", { company: "Smoke test", name: "Smoke", email, password });
const closed = reg.status === 403;
if (closed) console.log("--   витрина без базы: регистрация закрыта, работа с данными пропущена");
else check("регистрация", reg.status === 200 && !!cookie, reg.text);
const me = closed ? {} : json(await send("GET", "/api/me"));
if (me.verified && !me.open) {
  // оплата включена: офис закрыт, пока её нет
  check("без оплаты офис закрыт", (await send("GET", "/api/contacts?q=")).status === 402);
  check("страница оплаты", (await send("GET", "/app")).status === 200);
  check("Polar открывает оплату", /^https:\/\/([\w-]+\.)*polar\.sh\//.test(json(await send("POST", "/api/billing/checkout", { floors: 1, every: "month" })).url ?? ""));
} else if (me.verified) {
  check("офис открывается", (await send("GET", "/app")).status === 200);
  check("клиент записан", (await send("POST", "/api/contacts", { name: "Проверка" })).status === 200);
  check("поиск по-русски без учёта регистра", json(await send("GET", `/api/contacts?q=${encodeURIComponent("ПРОВЕРКА")}`)).length === 1);
  check("полная выгрузка", json(await send("GET", "/api/export/all")).contacts?.length === 1);
} else if (!closed) console.log("--   почта не подтверждена (отправка писем включена): работа с данными пропущена");
if (process.env.CRON_SECRET) {
  check("cron без секрета закрыт", (await send("GET", "/api/cron")).status === 401);
  check("cron работает", (await send("GET", "/api/cron", undefined, { authorization: `Bearer ${process.env.CRON_SECRET}` })).status === 200);
}
if (reg.status === 200) {
  check("компания и аккаунт удаляются", (await send("DELETE", "/api/org", { password, account: true })).status === 200);
  check("удалённый аккаунт не входит", (await send("POST", "/api/auth/login", { email, password })).status === 401);
}
console.log(bad ? `\nНе прошло: ${bad}` : "\nВсё работает");
process.exit(bad ? 1 : 0);
