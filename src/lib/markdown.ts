// A small markdown reader for recorded model answers: paragraphs, headings, lists (one nested
// level), pipe tables, **bold**, *italic* and `code`. It builds a tree; src/Markdown.tsx renders it
// as React elements, so no answer text is ever inserted as HTML.

export type Inline = { t: "text"; v: string } | { t: "code"; v: string } | { t: "strong"; c: Inline[] } | { t: "em"; c: Inline[] };
export type Item = { inl: Inline[]; sub?: Block };
export type Block =
  | { type: "p"; lines: Inline[][] }
  | { type: "h"; level: number; inl: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Item[] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] };

export function inline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /`([^`]+)`|\*\*(.+?)\*\*|(?<![*\w])\*(?!\s)([^*]+?)\*(?![*\w])/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    if (m[1] != null) out.push({ t: "code", v: m[1] });
    else if (m[2] != null) out.push({ t: "strong", c: inline(m[2]) });
    else out.push({ t: "em", c: inline(m[3]) });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}

const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => inline(c.trim()));

export function parse(text: string): Block[] {
  const lines = (text ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      out.push({ type: "h", level: h[1].length, inl: inline(h[2]) });
      i++;
      continue;
    }
    if (line.trim().startsWith("|") && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(cells(lines[i++]));
      out.push({ type: "table", head, rows });
      continue;
    }
    const li = LIST.exec(line);
    if (li) {
      const base = li[1].length;
      const ordered = /\d/.test(li[2]);
      const list: Block & { type: "list" } = { type: "list", ordered, start: ordered ? parseInt(li[2], 10) : 1, items: [] };
      while (i < lines.length) {
        const m = LIST.exec(lines[i]);
        if (!m) {
          // a wrapped line continues the previous item
          if (lines[i].trim() && /^\s+/.test(lines[i]) && list.items.length) {
            list.items[list.items.length - 1].inl.push({ t: "text", v: " " }, ...inline(lines[i].trim()));
            i++;
            continue;
          }
          break;
        }
        if (m[1].length > base && list.items.length) {
          const parent = list.items[list.items.length - 1];
          const subOrdered = /\d/.test(m[2]);
          if (!parent.sub || parent.sub.type !== "list") {
            parent.sub = { type: "list", ordered: subOrdered, start: subOrdered ? parseInt(m[2], 10) : 1, items: [] };
          }
          parent.sub.items.push({ inl: inline(m[3]) });
        } else if (/\d/.test(m[2]) !== ordered && m[1].length === base) {
          break;
        } else {
          list.items.push({ inl: inline(m[3]) });
        }
        i++;
      }
      out.push(list);
      continue;
    }
    const para: Inline[][] = [];
    while (i < lines.length && lines[i].trim() && !LIST.test(lines[i]) && !/^#{1,6}\s/.test(lines[i]) && !lines[i].trim().startsWith("|")) {
      para.push(inline(lines[i].trim()));
      i++;
    }
    if (para.length === 0) {
      // a lone pipe line that isn't a table
      para.push(inline(lines[i].trim()));
      i++;
    }
    out.push({ type: "p", lines: para });
  }
  return out;
}
