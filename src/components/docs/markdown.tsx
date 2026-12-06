import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";

/**
 * A small Markdown reader for the documentation page: headings, paragraphs, lists, tables, quotes, code and the usual inline marks.
 * It builds React elements (never raw HTML), so nothing in the text can inject markup.
 */
export const headingId = (t: string) => t.toLowerCase().replace(/<[^>]+>/g, "").replace(/[`*_]/g, "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");

function inline(text: string, k = ""): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0]; const key = `${k}${i++}`;
    if (m[1]) out.push(<code key={key} className="rounded bg-muted px-1.5 py-0.5 text-[0.9em] font-medium">{t.slice(1, -1)}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(t.slice(2, -2), key)}</strong>);
    else if (m[3]) out.push(<em key={key}>{inline(t.slice(1, -1), key)}</em>);
    else {
      const [, label, href] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(t) ?? [];
      if (!label || !href) out.push(t);
      else if (href.startsWith("#")) out.push(<a key={key} href={href} className="underline underline-offset-2 hover:text-primary">{inline(label, key)}</a>);
      else if (href.startsWith("/")) out.push(<Link key={key} to={href} className="underline underline-offset-2 hover:text-primary">{inline(label, key)}</Link>);
      else if (/^https?:\/\//.test(href)) out.push(<a key={key} href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary">{inline(label, key)}</a>);
      else out.push(label);
    }
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
const isRule = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l) && l.includes("-");
const listItem = (l: string) => /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(l);

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const nodes: ReactNode[] = [];
  let i = 0; let n = 0;
  const key = () => `b${n++}`;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (!line.trim()) { i++; continue; }
    if (line.startsWith("```")) {
      const code: string[] = []; i++;
      while (i < lines.length && !(lines[i] ?? "").startsWith("```")) code.push(lines[i++] ?? "");
      i++;
      nodes.push(<pre key={key()} className="my-5 overflow-x-auto rounded-2xl bg-muted p-4 text-[0.85rem] leading-relaxed"><code>{code.join("\n")}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1]!.length; const text = h[2]!; const id = headingId(text); i++;
      const cls = level === 1 ? "mt-2 text-3xl font-extrabold sm:text-5xl" : level === 2 ? "mt-14 scroll-mt-28 border-t border-border pt-8 text-2xl font-extrabold sm:text-3xl" : level === 3 ? "mt-8 scroll-mt-28 text-xl font-bold" : "mt-6 scroll-mt-28 text-lg font-bold";
      const Tag = (`h${level}`) as "h1" | "h2" | "h3" | "h4";
      nodes.push(<Tag key={key()} id={id} className={cls}>{inline(text)}</Tag>);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { nodes.push(<hr key={key()} className="my-8 border-border" />); i++; continue; }
    if (line.startsWith(">")) {
      const q: string[] = [];
      while (i < lines.length && (lines[i] ?? "").startsWith(">")) q.push((lines[i++] ?? "").replace(/^>\s?/, ""));
      nodes.push(<blockquote key={key()} className="my-5 border-l-4 border-primary/50 pl-4 text-muted-foreground">{inline(q.join(" "))}</blockquote>);
      continue;
    }
    if (line.includes("|") && isRule(lines[i + 1] ?? "")) {
      const head = cells(line); i += 2; const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) rows.push(cells(lines[i++] ?? ""));
      nodes.push(
        <div key={key()} className="my-5 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
            <thead className="bg-muted/60"><tr>{head.map((c, x) => <th key={x} className="px-4 py-3 font-bold">{inline(c)}</th>)}</tr></thead>
            <tbody>{rows.map((r, y) => <tr key={y} className="border-t border-border align-top">{r.map((c, x) => <td key={x} className="px-4 py-3">{inline(c)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (listItem(line)) {
      const first = listItem(line)!; const ordered = /\d/.test(first[2]!); const base = first[1]!.length;
      const items: { text: string; kids: string[] }[] = [];
      while (i < lines.length) {
        const l = lines[i] ?? ""; const m = listItem(l);
        if (m && m[1]!.length <= base + 1) { items.push({ text: m[3]!, kids: [] }); i++; }
        else if (m && items.length) { items[items.length - 1]!.kids.push(l.slice(base + 2)); i++; }
        else if (l.trim() && /^\s{2,}\S/.test(l) && items.length) { items[items.length - 1]!.text += " " + l.trim(); i++; }
        else break;
      }
      const List = ordered ? "ol" : "ul";
      nodes.push(
        <List key={key()} className={`my-4 space-y-1.5 pl-6 ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.map((it, x) => <li key={x}>{inline(it.text)}{it.kids.length > 0 && <Markdown source={it.kids.join("\n")} />}</li>)}
        </List>,
      );
      continue;
    }
    const p: string[] = [];
    while (i < lines.length && (lines[i] ?? "").trim() && !/^(#{1,4}\s|```|>|\s*(-{3,})\s*$)/.test(lines[i] ?? "") && !listItem(lines[i] ?? "") && !((lines[i] ?? "").includes("|") && isRule(lines[i + 1] ?? ""))) p.push(lines[i++] ?? "");
    if (!p.length) { i++; continue; }
    nodes.push(<p key={key()} className="my-4 leading-relaxed">{inline(p.join(" "))}</p>);
  }
  return <Fragment>{nodes}</Fragment>;
}
