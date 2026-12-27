import { markdownToSubstackDoc } from "../substackDoc.js";
import type { Article } from "../types.js";
import type { Publisher, PublishResult } from "./types.js";

/**
 * Substack publisher (UNOFFICIAL). Substack has no public API, so this uses the same
 * private endpoints its website uses, signed in with the browser login cookie
 * `substack.sid` (SUBSTACK_SID). It creates the post as a draft on the publication
 * (SUBSTACK_PUBLICATION_URL) and, with SUBSTACK_PUBLISH=live, publishes it straight away
 * to the web. Emailing subscribers stays off unless SUBSTACK_SEND_EMAIL=true.
 *
 * Request shapes follow the open-source python-substack client. Substack can change these
 * endpoints without notice; if drafts start failing, that's the first thing to check.
 * The cookie expires after a while and then needs copying from the browser again.
 */
const PUB_URL = (process.env.SUBSTACK_PUBLICATION_URL || "").replace(/\/$/, "");
const SID = (process.env.SUBSTACK_SID || "").trim();
// "live" publishes the draft straight away; anything else leaves it as a draft to review.
const LIVE = (process.env.SUBSTACK_PUBLISH || "draft").toLowerCase() === "live";
// Emailing subscribers can't be undone, so it stays off unless explicitly set to "true".
const SEND_EMAIL = (process.env.SUBSTACK_SEND_EMAIL || "false").toLowerCase() === "true";

let cachedUserId: number | null = null;

async function call(url: string, init: RequestInit = {}): Promise<{ status: number; json: any }> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Cookie: `substack.sid=${SID}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    throw new Error("Substack login has expired. Copy a fresh substack.sid cookie from your browser into .env.");
  }
  return { status: res.status, json };
}

/** The signed-in Substack user, plus the publications they can post to. */
export async function substackProfile(): Promise<{ id: number; name: string; publications: string[] }> {
  const { status, json } = await call("https://substack.com/api/v1/user/profile/self");
  if (status !== 200 || !json?.id) throw new Error(`Couldn't read the Substack account (HTTP ${status}).`);
  const publications = ((json.publicationUsers || []) as { publication?: { subdomain?: string; custom_domain?: string } }[])
    .map((u) => u.publication)
    .filter(Boolean)
    .map((p) => (p!.custom_domain ? `https://${p!.custom_domain}` : `https://${p!.subdomain}.substack.com`));
  return { id: Number(json.id), name: json.name || json.handle || "", publications };
}

export const substackPublisher: Publisher = {
  id: "substack",
  name: LIVE ? "Substack" : "Substack (draft)",
  meta: { site: "Substack", homepage: "https://substack.com", category: "Newsletter / Blog", cost: "Free", contact: "Self-post" },
  get configHint() {
    if (!PUB_URL) return "Set SUBSTACK_PUBLICATION_URL (e.g. https://swapio.substack.com) in .env";
    return "Set SUBSTACK_SID in .env: the substack.sid login cookie from your browser (unofficial connection)";
  },
  isConfigured: () => Boolean(PUB_URL && SID),
  async publish(article: Article): Promise<PublishResult> {
    if (cachedUserId === null) cachedUserId = (await substackProfile()).id;
    const doc = markdownToSubstackDoc(article.contentMarkdown);
    const { status, json } = await call(`${PUB_URL}/api/v1/drafts`, {
      method: "POST",
      body: JSON.stringify({
        draft_title: article.title,
        draft_subtitle: article.subtitle || "",
        draft_body: JSON.stringify(doc),
        draft_bylines: [{ id: cachedUserId, is_guest: false }],
        audience: "everyone",
        draft_section_id: null,
        section_chosen: true,
        write_comment_permissions: "everyone",
        type: "newsletter",
      }),
    });
    if (status >= 300 || !json?.id) {
      throw new Error(`Substack draft failed (HTTP ${status}): ${json?.error || json?.errors?.[0]?.msg || "unexpected response"}`);
    }
    const draftId = json.id;
    // The search description (meta description) is a draft setting, so it goes in a follow-up
    // update, as python-substack does. Not fatal: without it Substack falls back to the subtitle.
    if (article.metaDescription) {
      const seo = await call(`${PUB_URL}/api/v1/drafts/${draftId}`, {
        method: "PUT",
        body: JSON.stringify({ search_engine_description: article.metaDescription }),
      });
      if (seo.status >= 300) console.warn(`Substack: search description not saved for draft ${draftId} (HTTP ${seo.status})`);
    }
    // Draft mode: no public link yet, so the sheet's Live Link stays blank until it's published.
    if (!LIVE) return { reference: `Substack draft, review it at ${PUB_URL}/publish/post/${draftId}` };

    // Publish it (same two calls Substack's editor makes). send=false: web only, no email.
    await call(`${PUB_URL}/api/v1/drafts/${draftId}/prepublish`);
    const pub = await call(`${PUB_URL}/api/v1/drafts/${draftId}/publish`, {
      method: "POST",
      body: JSON.stringify({ send: SEND_EMAIL, share_automatically: false }),
    });
    if (pub.status >= 300) {
      throw new Error(
        `Substack saved the draft but publishing failed (HTTP ${pub.status}): ${pub.json?.error || pub.json?.errors?.[0]?.msg || "unexpected response"}. ` +
          `It's still a draft at ${PUB_URL}/publish/post/${draftId}.`
      );
    }
    const url = pub.json?.canonical_url || (pub.json?.slug ? `${PUB_URL}/p/${pub.json.slug}` : await findLiveUrl(draftId));
    return url
      ? { url, reference: String(draftId) }
      : { reference: `Published on Substack (live link not found yet, see ${PUB_URL}/archive)` };
  },
};

/** Fallback: find the post's public link in the publication's archive by its id. */
async function findLiveUrl(postId: number): Promise<string | undefined> {
  try {
    const res = await fetch(`${PUB_URL}/api/v1/archive?sort=new&limit=10`, { signal: AbortSignal.timeout(20_000) });
    const posts = (await res.json()) as { id?: number; canonical_url?: string; slug?: string }[];
    const post = posts.find((p) => p.id === postId);
    return post?.canonical_url || (post?.slug ? `${PUB_URL}/p/${post.slug}` : undefined);
  } catch {
    return undefined;
  }
}
