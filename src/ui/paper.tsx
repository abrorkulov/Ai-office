import { Fragment, type ReactNode } from "react";

/** Небольшая разметка из ответов ИИ: заголовки, списки, жирный, таблицы, ссылки. HTML не исполняется. */
function inline(s: string, plain?: boolean): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)<>"]+)/g).map((x, i) =>
    x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <b key={i}>{x.slice(2, -2)}</b>
      : x.startsWith("`") && x.endsWith("`") && x.length > 2 ? <code key={i} className="rounded bg-ink/8 px-1 font-[inherit]">{x.slice(1, -1)}</code>
        : !plain && /^https?:\/\//.test(x) ? <a key={i} href={x} target="_blank" rel="noreferrer noopener nofollow" className="break-all font-medium underline decoration-2 underline-offset-2">{x}</a>
          : <Fragment key={i}>{x}</Fragment>,
  );
}
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function Paper({ text, className, plain }: { text: string; className?: string; /** Без ссылок: внутри кнопки. */ plain?: boolean }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    const l = lines[i], key = i;
    if (!l.trim()) { i++; continue; }
    if (l.trim().startsWith("|") && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1] ?? "")) {
      const head = cells(l), rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      out.push(
        <div key={key} className="overflow-x-auto"><table className="w-full border-collapse text-left">
          <thead><tr>{head.map((c, k) => <th key={k} className="border-b-2 border-ink py-2 pr-4 align-bottom font-bold">{inline(c, plain)}</th>)}</tr></thead>
          <tbody>{rows.map((r, k) => <tr key={k} className="border-b border-line">{head.map((_, m) => <td key={m} className="py-2 pr-4 align-top">{inline(r[m] ?? "", plain)}</td>)}</tr>)}</tbody>
        </table></div>,
      );
      continue;
    }
    const h = /^(#{1,4})\s+(.*)/.exec(l);
    if (h) { out.push(<p key={key} className={h[1].length < 2 ? "head pt-2 text-[22px]" : "head pt-2 text-[18px]"}>{inline(h[2], plain)}</p>); i++; continue; }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const num = /^\s*\d/.test(l), items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && /^\s*\d/.test(lines[i]) === num) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const L = num ? "ol" : "ul";
      out.push(<L key={key} className={num ? "list-decimal space-y-1.5 pl-6" : "list-disc space-y-1.5 pl-5"}>{items.map((x, k) => <li key={k}>{inline(x, plain)}</li>)}</L>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*([-*•]|\d+[.)])\s+|\s*\|)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) para.push(lines[i++]);
    out.push(<p key={key}>{para.map((x, k) => <Fragment key={k}>{k > 0 && <br />}{inline(x, plain)}</Fragment>)}</p>);
  }
  return <div className={`space-y-3 [overflow-wrap:anywhere] ${className ?? ""}`}>{out}</div>;
}
/** Первые строки без разметки: для бирок и списков. */
export const plainText = (s: string) => s.replace(/[#*`|]/g, " ").replace(/-{3,}/g, " ").replace(/\s+/g, " ").trim();
