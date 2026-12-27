import { LEARN_BASE } from "./publishers/learn.js";

/**
 * Reads an existing swap.io/learn guide so it can be rewritten in place (SEO brief T4:
 * refresh the existing guides with figures, sources and app links before writing new ones).
 * /learn is a pre-rendered Astro Starlight site, so the article is in the raw HTML.
 *
 * The page's <figure> blocks and FAQ entries come back separately as well. A refresh has to
 * keep both (team review of MR !19: the rewrite had dropped three figures and two FAQ
 * questions), so the writer sees them in the markdown and the optimizer restores any it drops.
 */

export interface FaqEntry {
  question: string;
  answer: string; // markdown
}

export interface ExistingPage {
  url: string;
  title: string;
  description: string;
  markdown: string; // the body as markdown; <figure> blocks kept as raw HTML, FAQ entries as "### Question"
  wordCount: number;
  figures: string[]; // the page's <figure> blocks in the repo's house format, in page order
  faq: FaqEntry[]; // the page's FAQ, in page order
}

const decode = (s: string) =>
  s
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");

/** A <figure> block in the repo's house format: the image (site path, alt, lazy) and its caption. */
function houseFigure(block: string): string | undefined {
  const src = block.match(/<img[^>]*\ssrc="([^"]+)"/i)?.[1];
  if (!src) return undefined;
  const alt = decode(block.match(/<img[^>]*\salt="([^"]*)"/i)?.[1] || "");
  const caption = decode((block.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1] || "").replace(/<[^>]+>/g, "").trim());
  const path = src.replace(/^https?:\/\/[^/]+/, "");
  return `<figure>\n<img src="${path}" alt="${alt.replace(/"/g, "&quot;")}" loading="lazy" />${caption ? `\n<figcaption>${caption}</figcaption>` : ""}\n</figure>`;
}

/** Minimal HTML → markdown for Starlight article bodies (headings, paragraphs, lists, links, emphasis, FAQ entries). */
function toMarkdown(html: string, base: string): string {
  return decode(
    html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, "")
      // Starlight heading anchors ("Section titled …") and other screen-reader-only text
      .replace(/<a[^>]*class="[^"]*sl-anchor-link[^"]*"[\s\S]*?<\/a>/gi, "")
      .replace(/<span[^>]*class="[^"]*sr-only[^"]*"[\s\S]*?<\/span>/gi, "")
      // FAQ entries (<details><summary>Question</summary>answer</details>) become "### Question" + answer.
      .replace(/<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi, (_, q, a) => `\n\n### ${q.replace(/<[^>]+>/g, "").trim()}\n\n${a}\n\n`)
      .replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, l, t) => `\n\n${"#".repeat(Math.max(2, Number(l)))} ${t.replace(/<[^>]+>/g, "").trim()}\n\n`)
      .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, t) => {
        const text = t.replace(/<[^>]+>/g, "").trim();
        if (!text) return "";
        try {
          return `[${text}](${new URL(href, base).toString()})`;
        } catch {
          return text;
        }
      })
      .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**")
      .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(p|div|ul|ol|li|figure|figcaption|table|tr)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/Section titled “[^”]*”/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The page's FAQ entries, question and answer as markdown. */
function readFaq(body: string, base: string): FaqEntry[] {
  const out: FaqEntry[] = [];
  for (const m of body.matchAll(/<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi)) {
    const question = decode(m[1].replace(/<[^>]+>/g, "").trim());
    const answer = toMarkdown(m[2], base);
    if (question) out.push({ question, answer });
  }
  return out;
}

export async function fetchLearnPage(url: string): Promise<ExistingPage> {
  if (!url.startsWith(`${LEARN_BASE}/`)) throw new Error(`Only guides under ${LEARN_BASE}/ can be refreshed.`);
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 ArticleStudio" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Couldn't fetch ${url} (HTTP ${res.status}).`);
  const html = await res.text();
  const title = decode(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || html.match(/<title>([^<|]*)/)?.[1] || "").trim();
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || "").trim();
  // Starlight puts the article in .sl-markdown-content; fall back to <main>.
  const body =
    html.match(/<div class="sl-markdown-content[^"]*">([\s\S]*?)<\/div>\s*<\/div>\s*<footer/)?.[1] ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] ||
    "";
  // Figures survive the conversion as raw HTML (the repo renders them as written).
  const figures: string[] = [];
  const marked = body.replace(/<figure[^>]*>[\s\S]*?<\/figure>/gi, (block) => {
    const fig = houseFigure(block);
    if (!fig) return "";
    figures.push(fig);
    return `\n\n<p>@@FIGURE${figures.length - 1}@@</p>\n\n`;
  });
  // Drop the page footer ("Last updated" and previous/next links).
  const markdown = toMarkdown(marked, url)
    .replace(/\n+Last updated:[\s\S]*$/, "")
    .replace(/@@FIGURE(\d+)@@/g, (_, i) => figures[Number(i)] ?? "")
    .trim();
  const words = markdown.replace(/<figure>[\s\S]*?<\/figure>/g, "").split(/\s+/).filter(Boolean).length;
  if (words < 150) throw new Error(`Couldn't read the article text on ${url}.`);
  return { url, title, description, markdown, wordCount: words, figures, faq: readFaq(body, url) };
}
