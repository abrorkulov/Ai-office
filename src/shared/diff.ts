export type DiffLine = { kind: "same" | "add" | "del"; text: string };

/** Построчное сравнение двух текстов: самая длинная общая часть остаётся, остальное добавлено или убрано. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r/g, "").split("\n"), b = after.replace(/\r/g, "").split("\n");
  let from = 0, endA = a.length, endB = b.length;
  while (from < endA && from < endB && a[from] === b[from]) from++;
  while (endA > from && endB > from && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const x = a.slice(from, endA), y = b.slice(from, endB), out: DiffLine[] = a.slice(0, from).map((text) => ({ kind: "same", text }));
  // на очень больших правках таблица заняла бы сотни мегабайт: показываем замену целиком
  if (x.length * y.length > 4_000_000) out.push(...x.map((text): DiffLine => ({ kind: "del", text })), ...y.map((text): DiffLine => ({ kind: "add", text })));
  else {
    const w = y.length + 1, len = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) len[i * w + j] = x[i] === y[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push({ kind: "same", text: x[i++] }); j++; }
      else if (j >= y.length || (i < x.length && len[(i + 1) * w + j] >= len[i * w + j + 1])) out.push({ kind: "del", text: x[i++] });
      else out.push({ kind: "add", text: y[j++] });
    }
  }
  return [...out, ...a.slice(endA).map((text): DiffLine => ({ kind: "same", text }))];
}
