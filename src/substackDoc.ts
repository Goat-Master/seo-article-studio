/**
 * Markdown → Substack editor document (the ProseMirror-style JSON Substack stores drafts
 * in). Node and mark shapes follow the open-source python-substack client:
 * doc / paragraph / heading{level} / bullet_list / ordered_list / list_item / blockquote /
 * horizontal_rule, with text marks strong / em / code / link{href}.
 * Substack has no tables, so a table becomes a bullet list ("Raydium: Volume $352.8B").
 */
type Mark = { type: "strong" | "em" | "code" } | { type: "link"; attrs: { href: string } };
interface TextNode {
  type: "text";
  text: string;
  marks?: Mark[];
}
export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: (DocNode | TextNode)[];
}

/** Inline markdown (bold, italic, code, links) → text nodes with marks. */
function inline(src: string, outer: Mark[] = []): TextNode[] {
  const out: TextNode[] = [];
  const push = (text: string, marks: Mark[]) => {
    if (text) out.push(marks.length ? { type: "text", text, marks } : { type: "text", text });
  };
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    push(src.slice(last, m.index), outer);
    if (m[1] !== undefined) out.push(...inline(m[1], [...outer, { type: "strong" }]));
    else if (m[2] !== undefined) out.push(...inline(m[2], [...outer, { type: "em" }]));
    else if (m[3] !== undefined) push(m[3], [...outer, { type: "code" }]);
    else out.push(...inline(m[4], [...outer, { type: "link", attrs: { href: m[5] } }]));
    last = re.lastIndex;
  }
  push(src.slice(last), outer);
  return out;
}

const paragraph = (text: string): DocNode => ({ type: "paragraph", content: inline(text) });
const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

export function markdownToSubstackDoc(md: string, leadParagraph?: string): DocNode {
  const content: DocNode[] = [];
  if (leadParagraph) content.push({ type: "paragraph", content: inline(`*${leadParagraph}*`) });

  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let list: DocNode | null = null;
  const closeList = () => {
    if (list) content.push(list);
    list = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();

    // Pipe table → bullet list, one item per row: "First cell: Header2 value2, Header3 value3".
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || "")) {
      closeList();
      const head = cells(line);
      const items: DocNode[] = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const row = cells(lines[i++]);
        const rest = row.slice(1).map((v, k) => (head[k + 1] ? `${head[k + 1]} ${v}` : v)).join(", ");
        items.push({ type: "list_item", content: [paragraph(rest ? `**${row[0]}**: ${rest}` : `**${row[0]}**`)] });
      }
      i--;
      content.push({ type: "bullet_list", content: items });
      continue;
    }

    const item = line.match(/^\s*(?:([-*])|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const kind = item[1] ? "bullet_list" : "ordered_list";
      if (!list || list.type !== kind) {
        closeList();
        list = { type: kind, content: [] };
      }
      list.content!.push({ type: "list_item", content: [paragraph(item[3])] });
      continue;
    }
    closeList();

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) content.push({ type: "heading", attrs: { level: heading[1].length }, content: inline(heading[2]) });
    else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) content.push({ type: "horizontal_rule" });
    else if (/^>\s?/.test(line)) content.push({ type: "blockquote", content: [paragraph(line.replace(/^>\s?/, ""))] });
    else if (line.trim()) content.push(paragraph(line));
  }
  closeList();
  return { type: "doc", content };
}
