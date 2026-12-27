import { db } from "../db.js";
import { markdownToHtml } from "../markdown.js";
import type { Article } from "../types.js";
import { deleteConnection, loadConnection, saveConnection } from "./connections.js";
import type { Publisher, PublishResult } from "./types.js";

/**
 * Blogger publisher: posts straight to the blog through the Blogger API v3.
 *
 * Needs a Google OAuth client (BLOGGER_CLIENT_ID / BLOGGER_CLIENT_SECRET, a free
 * "Web application" client in Google Cloud with the Blogger API enabled) and a one-time
 * "Connect" from the dashboard, which stores a refresh token.
 * BLOGGER_PUBLISH=live publishes immediately; anything else saves drafts in Blogger.
 */
const CLIENT_ID = process.env.BLOGGER_CLIENT_ID || "";
const CLIENT_SECRET = process.env.BLOGGER_CLIENT_SECRET || "";
const BLOG_URL = process.env.BLOGGER_BLOG_URL || "";
const LIVE = (process.env.BLOGGER_PUBLISH || "draft").toLowerCase() === "live";
// Search Console (read-only) rides on the same Google sign-in, for index status and
// clicks per article (searchConsole.ts). Connections made before it was added need a reconnect.
// The platform agent reads the backlink tracker sheet with the same sign-in (read-only).
const SCOPE =
  "https://www.googleapis.com/auth/blogger https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/spreadsheets.readonly";
const API = "https://www.googleapis.com/blogger/v3";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

interface Connection {
  refreshToken: string;
  blogId?: string;
  blogUrl?: string;
  blogName?: string;
  connectedAt: string;
}

// The first version stored this under the settings key "blogger"; move it to the shared place.
const legacy = db.prepare("SELECT value FROM settings WHERE key = 'blogger'").get() as { value: string } | undefined;
if (legacy) {
  if (!loadConnection("blogger")) saveConnection("blogger", JSON.parse(legacy.value));
  db.prepare("DELETE FROM settings WHERE key = 'blogger'").run();
}

const load = () => loadConnection<Connection>("blogger");
let cachedToken: { token: string; expiresAt: number } | null = null;
const ready = () => Boolean(CLIENT_ID && CLIENT_SECRET && BLOG_URL);

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }).toString(),
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error === "invalid_grant"
        ? "Blogger access expired or was revoked. Click Connect next to Blogger in the sidebar again."
        : `Google sign-in failed: ${json.error_description || json.error || `HTTP ${res.status}`}`
    );
  }
  cachedToken = { token: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
  return json;
}

async function lookupBlog(token: string, url: string): Promise<{ id: string; name: string }> {
  const res = await fetch(`${API}/blogs/byurl?url=${encodeURIComponent(url)}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => ({}))) as { id?: string; name?: string; error?: { message?: string } };
  if (!res.ok || !json.id) {
    throw new Error(`Couldn't open the blog at ${url}: ${json.error?.message || `HTTP ${res.status}`}`);
  }
  return { id: json.id, name: json.name || url };
}

async function accessToken(c: Connection): Promise<string> {
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return cachedToken.token;
  return (await tokenRequest({ refresh_token: c.refreshToken, grant_type: "refresh_token" })).access_token!;
}

/** A Google access token from the Blogger connection, for other Google APIs (Search Console). */
export async function googleAccessToken(): Promise<string> {
  const c = load();
  if (!c) throw new Error("Connect Blogger in the sidebar first (the Google sign-in also covers Search Console).");
  return accessToken(c);
}

export const bloggerBlogUrl = () => BLOG_URL;

export const bloggerPublisher: Publisher = {
  id: "blogger",
  name: LIVE ? "Blogger" : "Blogger (draft)",
  meta: { site: "Blogger", homepage: "https://www.blogger.com/", category: "Blog Publishing Platform", cost: "Free", contact: "Self-post" },
  get configHint() {
    if (!CLIENT_ID || !CLIENT_SECRET) return "Needs a Google OAuth client: set BLOGGER_CLIENT_ID and BLOGGER_CLIENT_SECRET in .env";
    if (!BLOG_URL) return "Set BLOGGER_BLOG_URL in .env";
    return "Click Connect to let the app post to your blog (one time)";
  },
  oauth: {
    ready,
    connected: () => Boolean(load()),
    authUrl(redirectUri, state) {
      const params = new URLSearchParams({
        client_id: CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPE,
        access_type: "offline", // so we get a refresh token
        prompt: "consent", // always issue a fresh refresh token on reconnect
        state,
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
    },
    async complete(code, redirectUri) {
      const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri });
      if (!t.refresh_token) {
        throw new Error("Google didn't return a long-term key. Remove the app at myaccount.google.com/permissions, then connect again.");
      }
      const blog = await lookupBlog(t.access_token!, BLOG_URL);
      saveConnection("blogger", {
        refreshToken: t.refresh_token,
        blogId: blog.id,
        blogUrl: BLOG_URL,
        blogName: blog.name,
        connectedAt: new Date().toISOString(),
      } satisfies Connection);
      return { account: blog.name };
    },
    disconnect() {
      deleteConnection("blogger");
      cachedToken = null;
    },
  },
  isConfigured: () => ready() && Boolean(load()),
  async publish(article: Article): Promise<PublishResult> {
    const c = load();
    if (!c) throw new Error("Blogger isn't connected yet. Click Connect next to Blogger in the sidebar.");
    const token = await accessToken(c);

    // Re-find the blog if BLOGGER_BLOG_URL changed since connecting.
    let blogId = c.blogId;
    if (!blogId || c.blogUrl !== BLOG_URL) {
      const blog = await lookupBlog(token, BLOG_URL);
      blogId = blog.id;
      saveConnection("blogger", { ...c, blogId, blogUrl: BLOG_URL, blogName: blog.name });
    }

    const html =
      (article.subtitle ? `<p><em>${article.subtitle.replace(/</g, "&lt;")}</em></p>\n` : "") +
      markdownToHtml(article.contentMarkdown);
    const res = await fetch(`${API}/blogs/${blogId}/posts/?isDraft=${!LIVE}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "blogger#post",
        blog: { id: blogId },
        title: article.title,
        content: html,
        labels: article.tags.slice(0, 5),
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; url?: string; error?: { message?: string } };
    if (!res.ok || !json.id) {
      throw new Error(`Blogger post failed: ${json.error?.message || `HTTP ${res.status}`}`);
    }
    return LIVE && json.url ? { url: json.url, reference: json.id } : { reference: `Blogger draft ${json.id}` };
  },
};
