import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { EN, UZ } from "@/shared/i18n-dict";

// Не для людей в приложении: журнал сервера, указания и примеры для кода, названия языков.
const SKIP = /demo\.ts$|i18n-dict|i18n\.tsx$|agent.(tools|prompt|worker)|migrate|rotate-keys|grant-admin|db.client|format\.ts$|crypto\.ts$/;
const INNER = /^(Карта света устарела:|Нет карты света|пароль12345)$/;
const numbered = (s: string) => { let i = 0; return s.replace(/«[^»]*»|@[\w.-]+|\d+/g, () => `{${i++}}`); };

function russian(file: string): string[] {
  const out: string[] = [], src = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const see = (n: ts.Node) => {
    const text = ts.isStringLiteralLike(n) ? n.text : ts.isJsxText(n) ? n.text.trim() : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => `0${s.literal.text}`).join("") : "";
    if (/[а-яё]/i.test(text) && !INNER.test(text)) out.push(text);
    ts.forEachChild(n, see);
  };
  see(src);
  return out;
}

describe("переводы", () => {
  it("каждый русский текст интерфейса и каждая ошибка сервера есть в словаре", () => {
    const files = (fs.readdirSync("src", { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !SKIP.test(f));
    const missing = files.flatMap((f) => russian(path.join("src", f)).filter((k) => !(k in EN) && !(numbered(k) in EN)).map((k) => `${f}: ${k}`));
    expect(missing).toEqual([]);
  });

  it("подстановки {…} одинаковы во всех языках", () => {
    const vars = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
    expect(Object.keys(EN).filter((k) => vars(k) !== vars(EN[k]) || vars(k) !== vars(UZ[k] ?? ""))).toEqual([]);
  });
});
