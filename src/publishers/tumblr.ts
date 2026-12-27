import { markdownToHtml } from "../markdown.js";
import type { Article } from "../types.js";
import { deleteConnection, loadConnection, saveConnection } from "./connections.js";
import type { Publisher, PublishResult } from "./types.js";

/**
 * Tumblr publisher, via Tumblr's API v2 with OAuth2.
 *
 * Needs an app registered at https://www.tumblr.com/oauth/apps (TUMBLR_CLIENT_ID = its
 * "OAuth consumer key", TUMBLR_CLIENT_SECRET = its "Secret key") with the OAuth2 redirect
 * URL <app>/auth/tumblr/callback, plus TUMBLR_BLOG (the blog name, e.g. "swapio") and a
 * one-time "Connect" from the dashboard. TUMBLR_PUBLISH=live publishes immediately;
 * anything else saves drafts on Tumblr.
 *
 * Tumblr access tokens last ~42 minutes, and every refresh returns a NEW refresh token
 * (the old one stops working), so the connection is re-saved after each refresh.
 */
const CLIENT_ID = process.env.TUMBLR_CLIENT_ID || "";
const CLIENT_SECRET = process.env.TUMBLR_CLIENT_SECRET || "";
// Accept "swapio", "swapio.tumblr.com" or "https://www.tumblr.com/swapio".
const BLOG = (process.env.TUMBLR_BLOG || "")
  .trim()
  .replace(/^https?:\/\//, "")
  .replace(/^www\.tumblr\.com\//, "")
  .replace(/\.tumblr\.com.*$/, "")
  .replace(/\/.*$/, "");
const LIVE = (process.env.TUMBLR_PUBLISH || "draft").toLowerCase() === "live";
const API = "https://api.tumblr.com/v2";

interface Connection {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  blog: string;
  account: string;
  connectedAt: string;
}

const load = () => loadConnection<Connection>("tumblr");
const ready = () => Boolean(CLIENT_ID && CLIENT_SECRET && BLOG);

interface TumblrError {
  meta?: { status?: number; msg?: string };
  errors?: { title?: string; detail?: string }[];
}
const describe = (j: TumblrError, status: number) =>
  j.errors?.[0]?.detail || j.errors?.[0]?.title || j.meta?.msg || `HTTP ${status}`;

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error === "invalid_grant"
        ? "Tumblr access expired or was revoked. Click Connect next to Tumblr in the sidebar again."
        : `Tumblr sign-in failed: ${json.error_description || json.error || `HTTP ${res.status}`}`
    );
  }
  return json as { access_token: string; refresh_token?: string; expires_in?: number };
}

/** A valid access token, refreshing (and re-saving the rotated refresh token) when needed. */
async function accessToken(c: Connection): Promise<string> {
  if (c.expiresAt - 60_000 > Date.now()) return c.accessToken;
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: c.refreshToken });
  saveConnection("tumblr", {
    ...c,
    accessToken: t.access_token,
    refreshToken: t.refresh_token || c.refreshToken,
    expiresAt: Date.now() + (t.expires_in ?? 2520) * 1000,
  } satisfies Connection);
  return t.access_token;
}

export const tumblrPublisher: Publisher = {
  id: "tumblr",
  name: LIVE ? "Tumblr" : "Tumblr (draft)",
  meta: { site: "tumblr", homepage: "https://www.tumblr.com/", category: "Guest Post", cost: "Free", contact: "Platform" },
  get configHint() {
    if (!CLIENT_ID || !CLIENT_SECRET) return "Needs a Tumblr app: set TUMBLR_CLIENT_ID and TUMBLR_CLIENT_SECRET in .env";
    if (!BLOG) return "Set TUMBLR_BLOG (the blog name) in .env";
    return "Click Connect to let the app post to your Tumblr (one time)";
  },
  oauth: {
    ready,
    connected: () => Boolean(load()),
    authUrl(redirectUri, state) {
      const params = new URLSearchParams({
        client_id: CLIENT_ID,
        response_type: "code",
        scope: "basic write offline_access",
        state,
        redirect_uri: redirectUri,
      });
      return `https://www.tumblr.com/oauth2/authorize?${params}`;
    },
    async complete(code, redirectUri) {
      const t = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
      if (!t.refresh_token) throw new Error("Tumblr didn't return a long-term key. Try connecting again.");

      // Check the signed-in account can post to the configured blog.
      const res = await fetch(`${API}/user/info`, {
        headers: { Authorization: `Bearer ${t.access_token}` },
        signal: AbortSignal.timeout(20_000),
      });
      const json = (await res.json().catch(() => ({}))) as TumblrError & {
        response?: { user?: { name?: string; blogs?: { name: string }[] } };
      };
      if (!res.ok || !json.response?.user) throw new Error(`Couldn't read the Tumblr account: ${describe(json, res.status)}`);
      const user = json.response.user;
      const blogs = (user.blogs || []).map((b) => b.name);
      if (!blogs.some((b) => b.toLowerCase() === BLOG.toLowerCase())) {
        throw new Error(`The Tumblr account "${user.name}" can't post to "${BLOG}". Its blogs: ${blogs.join(", ") || "none"}.`);
      }
      saveConnection("tumblr", {
        accessToken: t.access_token,
        refreshToken: t.refresh_token,
        expiresAt: Date.now() + (t.expires_in ?? 2520) * 1000,
        blog: BLOG,
        account: user.name || BLOG,
        connectedAt: new Date().toISOString(),
      } satisfies Connection);
      return { account: BLOG };
    },
    disconnect: () => deleteConnection("tumblr"),
  },
  isConfigured: () => ready() && Boolean(load()),
  async publish(article: Article): Promise<PublishResult> {
    const c = load();
    if (!c) throw new Error("Tumblr isn't connected yet. Click Connect next to Tumblr in the sidebar.");
    const token = await accessToken(c);
    const body =
      (article.subtitle ? `<p><em>${article.subtitle.replace(/</g, "&lt;")}</em></p>\n` : "") +
      markdownToHtml(article.contentMarkdown);

    // Tumblr's text-post endpoint (still supported) takes HTML, so formatting carries over as-is.
    const res = await fetch(`${API}/blog/${encodeURIComponent(BLOG)}/post`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        type: "text",
        state: LIVE ? "published" : "draft",
        format: "html",
        title: article.title,
        body,
        tags: article.tags.slice(0, 10).join(","),
      }).toString(),
      signal: AbortSignal.timeout(60_000),
    });
    const json = (await res.json().catch(() => ({}))) as TumblrError & { response?: { id?: number; id_string?: string } };
    const id = json.response?.id_string || (json.response?.id != null ? String(json.response.id) : "");
    if (!res.ok || !id) throw new Error(`Tumblr post failed: ${describe(json, res.status)}`);
    return LIVE ? { url: `https://www.tumblr.com/${BLOG}/${id}`, reference: id } : { reference: `Tumblr draft ${id}` };
  },
};

/** Delete a post on the connected blog (used to clean up a duplicate). */
export async function tumblrDeletePost(postId: string): Promise<void> {
  const c = load();
  if (!c) throw new Error("Tumblr isn't connected.");
  const token = await accessToken(c);
  const res = await fetch(`${API}/blog/${encodeURIComponent(BLOG)}/post/delete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id: postId }).toString(),
    signal: AbortSignal.timeout(30_000),
  });
  const json = (await res.json().catch(() => ({}))) as TumblrError;
  if (!res.ok) throw new Error(`Tumblr delete failed: ${describe(json, res.status)}`);
}
