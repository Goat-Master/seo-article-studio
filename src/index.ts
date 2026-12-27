import "dotenv/config";
import express from "express";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  clearSession,
  configuredProviders,
  currentUser,
  handleCallback,
  isValidEmail,
  requireAdmin,
  requireAuth,
  setSession,
  startLogin,
  users,
} from "./auth.js";
import { apply as applyAutopilot, getStatus as autopilotStatus, runNow as autopilotRunNow, start as autopilotStart } from "./autopilot.js";
import { generateArticle } from "./generator.js";
import { optimizeAndSave, startOptimizerSweep } from "./optimizer.js";
import { getPublisher, publisherSummaries } from "./publishers/index.js";
import { existingGuides, nextFromPlan, planWithCoverage, toolPages } from "./plan.js";
import { LEARN_BASE } from "./publishers/learn.js";
import { markdownToHtml } from "./markdown.js";
import { fetchLearnPage } from "./refresh.js";
import { findSimilar } from "./related.js";
import { refreshSearchConsole, searchConsoleState, startSearchConsoleTimer } from "./searchConsole.js";
import { decideProposal, runSeoAgent, seoAgentState, startSeoAgentTimer } from "./seoAgent.js";
import { decideCandidate, platformAgentState, runPlatformAgent, startPlatformAgentTimer } from "./platformAgent.js";
import { cancelScheduled, requestPublish, startSyndicationTimer, syndicationInfo } from "./syndication.js";
import { store, usage } from "./store.js";
import { logPublication, sheetTrackingOn } from "./tracker.js";
import type { ArticleType, GenerateRequest } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 4000);
app.set("trust proxy", 1); // correct protocol/host behind the host's proxy (HTTPS)

const PER_USER_DAILY_CAP = Number(process.env.PER_USER_DAILY_CAP || 20);
const GLOBAL_DAILY_CAP = Number(process.env.GLOBAL_DAILY_CAP || 100);

app.use(express.json({ limit: "2mb" }));

const VALID_TYPES: ArticleType[] = ["educational", "news", "deep-dive", "opinion", "tool-page", "support"];

function runGeneration(id: string, req: GenerateRequest | (() => Promise<GenerateRequest>)): void {
  (typeof req === "function" ? req() : Promise.resolve(req))
    .then(generateArticle)
    .then((result) => {
      // Written: run the SEO pass before it shows up as a draft.
      store.update(id, {
        status: "optimizing",
        title: result.title,
        subtitle: result.subtitle,
        metaDescription: result.metaDescription,
        tags: result.tags,
        contentMarkdown: result.contentMarkdown,
        model: result.model,
        wordCount: result.wordCount,
      });
      console.log(`✓ Generated: ${result.title}`);
      void optimizeAndSave(id);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      store.update(id, { status: "error", error: message });
      console.error(`✗ Generation failed for ${id}:`, message);
    });
}

// ── Auth routes ─────────────────────────────────────────────────────────────
app.get("/auth/login/:provider", (req, res) => {
  try {
    res.redirect(startLogin(String(req.params.provider), req, res));
  } catch (err) {
    res.status(500).send(err instanceof Error ? err.message : "Sign-in unavailable");
  }
});

app.get("/auth/callback/:provider", async (req, res) => {
  try {
    await handleCallback(String(req.params.provider), req, res);
    res.redirect("/");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("OAuth callback error:", message);
    res.status(500).send(`Sign-in failed: ${message}`);
  }
});

// Email + password sign-up (open registration → lands pending until approved).
app.post("/auth/signup", (req, res) => {
  const email = String(req.body?.email || "").trim();
  const password = String(req.body?.password || "");
  if (!isValidEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
  try {
    const user = users.createLocal(email, password);
    setSession(res, user.id);
    res.json({ ok: true, status: user.status });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Sign-up failed" });
  }
});

// Email + password login, with a light per-email lockout.
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
app.post("/auth/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const rec = loginAttempts.get(email);
  if (rec && rec.count >= 10 && Date.now() < rec.resetAt) {
    return res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
  }
  try {
    const user = users.verifyLogin(email, password);
    loginAttempts.delete(email);
    setSession(res, user.id);
    res.json({ ok: true, status: user.status });
  } catch (err) {
    const next = rec && Date.now() < rec.resetAt ? rec.count + 1 : 1;
    loginAttempts.set(email, { count: next, resetAt: Date.now() + 15 * 60 * 1000 });
    res.status(401).json({ error: err instanceof Error ? err.message : "Login failed" });
  }
});

// ── Platform connect (one-time OAuth sign-in so the app can post; admin only) ──
// /auth/<platform>/connect → the platform's sign-in → /auth/<platform>/callback
const oauthStates = new Map<string, { platform: string; expires: number }>();
const oauthRedirect = (req: express.Request, platform: string) =>
  `${(process.env.BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "")}/auth/${platform}/callback`;

app.get("/auth/:platform/connect", requireAuth, requireAdmin, (req, res) => {
  const p = getPublisher(String(req.params.platform));
  if (!p?.oauth) return res.status(404).send("Unknown platform.");
  if (!p.oauth.ready()) return res.status(400).send(p.configHint);
  const state = randomUUID();
  oauthStates.set(state, { platform: p.id, expires: Date.now() + 10 * 60_000 });
  res.redirect(p.oauth.authUrl(oauthRedirect(req, p.id), state));
});

app.get("/auth/:platform/callback", requireAuth, requireAdmin, async (req, res) => {
  const p = getPublisher(String(req.params.platform));
  const { code, state, error } = req.query as Record<string, string | undefined>;
  const saved = state ? oauthStates.get(state) : undefined;
  if (state) oauthStates.delete(state);
  const name = (p?.name || "Platform").replace(/\s*\(.*\)$/, ""); // "Tumblr (draft)" → "Tumblr"
  const back = (q: Record<string, string>) => res.redirect(`/?${new URLSearchParams({ platform: name, ...q })}`);
  if (!p?.oauth) return back({ connectError: "Unknown platform." });
  if (error) return back({ connectError: `The sign-in was cancelled or refused (${error}).` });
  if (!code || !saved || saved.platform !== p.id || saved.expires < Date.now()) {
    return back({ connectError: `That sign-in expired. Click Connect next to ${name} again.` });
  }
  try {
    const { account } = await p.oauth.complete(code, oauthRedirect(req, p.id));
    back({ connected: account || "" });
  } catch (err) {
    back({ connectError: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/platforms/:platform/disconnect", requireAuth, requireAdmin, (req, res) => {
  const p = getPublisher(String(req.params.platform));
  if (!p?.oauth) return res.status(404).json({ error: "Unknown platform." });
  p.oauth.disconnect();
  res.json({ ok: true });
});

app.post("/auth/logout", (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

// Who am I (drives the UI: signed-out / pending / approved).
app.get("/api/session", (req, res) => {
  const user = currentUser(req);
  res.json({
    providers: configuredProviders(),
    passwordAuth: true,
    sheetTracking: sheetTrackingOn(),
    hasApiKey: Boolean(process.env.ANTHROPIC_API_KEY),
    user: user
      ? {
          id: user.id,
          username: user.username,
          name: user.name,
          avatarUrl: user.avatarUrl,
          status: user.status,
          isAdmin: user.isAdmin,
        }
      : null,
  });
});

// ── Admin routes ────────────────────────────────────────────────────────────
app.get("/api/admin/users", requireAuth, requireAdmin, (_req, res) => {
  res.json(users.list());
});

app.post("/api/admin/users/:id/approve", requireAuth, requireAdmin, (req, res) => {
  const u = users.setStatus(String(req.params.id), "approved");
  if (!u) return res.status(404).json({ error: "Not found" });
  res.json(u);
});

app.post("/api/admin/users/:id/revoke", requireAuth, requireAdmin, (req, res) => {
  if (String(req.params.id) === req.user!.id) {
    return res.status(400).json({ error: "You can't revoke your own access." });
  }
  const u = users.setStatus(String(req.params.id), "revoked");
  if (!u) return res.status(404).json({ error: "Not found" });
  res.json(u);
});

// ── Autopilot (admin only) ──────────────────────────────────────────────────
app.get("/api/autopilot", requireAuth, requireAdmin, (_req, res) => {
  res.json(autopilotStatus());
});

app.post("/api/autopilot", requireAuth, requireAdmin, (req, res) => {
  const { enabled, intervalMinutes, type, targets, lengthWords } = req.body ?? {};
  if (type != null && ![...VALID_TYPES, "rotate"].includes(type)) {
    return res.status(400).json({ error: "type must be an article type or 'rotate'" });
  }
  const patch: Record<string, unknown> = {};
  if (typeof enabled === "boolean") patch.enabled = enabled;
  if (intervalMinutes != null) patch.intervalMinutes = Number(intervalMinutes);
  if (type != null) patch.type = type;
  if (Array.isArray(targets)) patch.targets = targets;
  if (lengthWords != null) patch.lengthWords = Number(lengthWords);
  res.json(applyAutopilot(patch));
});

app.post("/api/autopilot/run-now", requireAuth, requireAdmin, (_req, res) => {
  if (autopilotStatus().running) {
    return res.status(409).json({ error: "A cycle is already running." });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set on the server" });
  }
  void autopilotRunNow();
  res.status(202).json({ ok: true });
});

// ── Article API (all require an approved user) ──────────────────────────────
app.get("/api/publishers", requireAuth, (_req, res) => {
  res.json(publisherSummaries());
});

app.get("/api/articles", requireAuth, (_req, res) => {
  res.json(store.list());
});

app.get("/api/articles/:id", requireAuth, (req, res) => {
  const article = store.get(String(req.params.id));
  if (!article) return res.status(404).json({ error: "Not found" });
  res.json(article);
});

app.get("/api/limits", requireAuth, (req, res) => {
  res.json({
    perUser: { used: usage.countUserToday(req.user!.id), cap: PER_USER_DAILY_CAP },
    global: { used: usage.countGlobalToday(), cap: GLOBAL_DAILY_CAP },
  });
});

app.post("/api/articles/generate", requireAuth, (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set on the server" });
  }
  // Spend caps.
  if (usage.countGlobalToday() >= GLOBAL_DAILY_CAP) {
    return res.status(429).json({ error: `Daily team limit reached (${GLOBAL_DAILY_CAP}). Try again tomorrow.` });
  }
  if (usage.countUserToday(req.user!.id) >= PER_USER_DAILY_CAP) {
    return res.status(429).json({ error: `Your daily limit is reached (${PER_USER_DAILY_CAP}). Try again tomorrow.` });
  }

  const { type, topic, title, keywords, audience, lengthWords, linkTarget } = req.body ?? {};
  if (!type || !VALID_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of: ${VALID_TYPES.join(", ")}` });
  }
  const t = typeof topic === "string" ? topic.trim() : "";
  const ti = typeof title === "string" ? title.trim() : "";
  const kw = typeof keywords === "string" ? keywords.trim() : "";
  if (!t && !ti && !kw) {
    return res.status(400).json({ error: "Enter a title, a topic, or a keyword." });
  }

  const genReq: GenerateRequest = {
    type,
    topic: t || undefined,
    title: ti || undefined,
    keywords: kw || undefined,
    audience: audience?.trim() || undefined,
    // Tool page copy is always 300 to 600 words, whatever the form's length says.
    lengthWords: type === "tool-page" ? 450 : Number(lengthWords) > 0 ? Number(lengthWords) : undefined,
    linkTarget: typeof linkTarget === "string" && /^https:\/\/(www\.)?swap\.io\//.test(linkTarget) ? linkTarget : undefined,
  };

  const label = ti || t || kw; // what to show while it generates + store as the record's topic
  const article = store.create({
    type: genReq.type,
    destination: genReq.linkTarget,
    topic: t || ti || kw,
    keywords: genReq.keywords,
    audience: genReq.audience,
    lengthWords: genReq.lengthWords,
    status: "generating",
    title: `Generating: ${label}`,
    tags: [],
    contentMarkdown: "",
    createdBy: req.user!.id,
    createdByName: req.user!.username,
  });

  usage.record(req.user!.id);
  runGeneration(article.id, genReq);
  res.status(202).json(article);
});

app.patch("/api/articles/:id", requireAuth, (req, res) => {
  const existing = store.get(String(req.params.id));
  if (!existing) return res.status(404).json({ error: "Not found" });

  const { title, subtitle, metaDescription, tags, contentMarkdown, destination } = req.body ?? {};
  const patch: Record<string, unknown> = {};
  if (typeof destination === "string") patch.destination = /^https:\/\/(www\.)?swap\.io\//.test(destination.trim()) ? destination.trim() : undefined;
  if (typeof title === "string") patch.title = title;
  if (typeof subtitle === "string") patch.subtitle = subtitle;
  if (typeof metaDescription === "string") patch.metaDescription = metaDescription;
  if (Array.isArray(tags)) patch.tags = tags;
  else if (typeof tags === "string")
    patch.tags = tags.split(",").map((t: string) => t.trim()).filter(Boolean);
  if (typeof contentMarkdown === "string") {
    patch.contentMarkdown = contentMarkdown;
    patch.wordCount = contentMarkdown.split(/\s+/).filter(Boolean).length;
  }

  res.json(store.update(String(req.params.id), patch));
});

app.post("/api/articles/:id/status", requireAuth, (req, res) => {
  const { status } = req.body ?? {};
  if (!["draft", "reviewed"].includes(status)) {
    return res.status(400).json({ error: "status must be 'draft' or 'reviewed'" });
  }
  const existing = store.get(String(req.params.id));
  if (!existing) return res.status(404).json({ error: "Not found" });
  res.json(store.update(String(req.params.id), { status }));
});

// Re-run the SEO pass, e.g. after editing the article by hand.
app.post("/api/articles/:id/optimize", requireAuth, (req, res) => {
  const existing = store.get(String(req.params.id));
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (!["draft", "reviewed"].includes(existing.status)) {
    return res.status(409).json({ error: `Can't re-check an article that is ${existing.status}.` });
  }
  if (!process.env.ANTHROPIC_API_KEY) return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set on the server" });
  store.update(existing.id, { status: "optimizing" });
  void optimizeAndSave(existing.id);
  res.json(store.get(existing.id));
});

app.post("/api/articles/:id/retry", requireAuth, (req, res) => {
  const existing = store.get(String(req.params.id));
  if (!existing) return res.status(404).json({ error: "Not found" });
  if (usage.countGlobalToday() >= GLOBAL_DAILY_CAP || usage.countUserToday(req.user!.id) >= PER_USER_DAILY_CAP) {
    return res.status(429).json({ error: "Daily generation limit reached." });
  }
  store.update(existing.id, { status: "generating", error: undefined });
  usage.record(req.user!.id);
  runGeneration(
    existing.id,
    // A refresh stores the guide's URL as its topic: re-read the page and rewrite it again.
    existing.topic.startsWith(`${LEARN_BASE}/`)
      ? () => refreshRequest(existing.topic, existing.keywords)
      : {
          type: existing.type,
          topic: existing.topic,
          keywords: existing.keywords,
          audience: existing.audience,
          lengthWords: existing.lengthWords,
        }
  );
  res.json(store.get(existing.id));
});

/** Generation request for rewriting an existing /learn guide in place. */
async function refreshRequest(url: string, keywords?: string): Promise<GenerateRequest> {
  const page = await fetchLearnPage(url);
  const guide = existingGuides().find((g) => g.url === url);
  return {
    type: "educational",
    title: page.title,
    topic: page.title,
    keywords: keywords || guide?.keywords[0],
    lengthWords: Math.max(1200, Math.round(page.wordCount / 100) * 100),
    refresh: { url, title: page.title, markdown: page.markdown, figures: page.figures, faq: page.faq },
  };
}

// Refresh an existing swap.io/learn guide (SEO brief T4): rewritten with figures, sources and
// app links, then the usual SEO pass. The result is exported back to the same URL.
app.post("/api/articles/refresh", requireAuth, (req, res) => {
  if (!process.env.ANTHROPIC_API_KEY) return res.status(400).json({ error: "ANTHROPIC_API_KEY is not set on the server" });
  if (usage.countGlobalToday() >= GLOBAL_DAILY_CAP || usage.countUserToday(req.user!.id) >= PER_USER_DAILY_CAP) {
    return res.status(429).json({ error: "Daily generation limit reached." });
  }
  const url = String(req.body?.url || "").trim().replace(/\/?$/, "/");
  if (!url.startsWith(`${LEARN_BASE}/`)) return res.status(400).json({ error: `Pick a guide under ${LEARN_BASE}/.` });
  const guide = existingGuides().find((g) => g.url === url);
  const article = store.create({
    type: "educational",
    topic: url,
    keywords: guide?.keywords[0],
    status: "generating",
    title: `Refreshing: ${guide?.title || url}`,
    tags: [],
    contentMarkdown: "",
    createdBy: req.user!.id,
    createdByName: req.user!.username,
  });
  usage.record(req.user!.id);
  runGeneration(article.id, () => refreshRequest(url, guide?.keywords[0]));
  res.status(202).json(article);
});

app.post("/api/articles/:id/publish", requireAuth, async (req, res) => {
  const article = store.get(String(req.params.id));
  if (!article) return res.status(404).json({ error: "Not found" });

  const { target } = req.body ?? {};
  const publisher = getPublisher(target);
  if (!publisher) return res.status(400).json({ error: `Unknown target: ${target}` });
  if (!publisher.isConfigured()) {
    return res.status(400).json({ error: `${publisher.name} is not configured. ${publisher.configHint}` });
  }

  try {
    // Copies on other platforms wait for the original (syndication.ts): this either
    // publishes now, queues it, or refuses until the original is live.
    const outcome = await requestPublish(article, publisher, `manual (@${req.user!.username})`);
    res.json(outcome.kind === "scheduled" ? { ...outcome.article, scheduledFor: outcome.dueAt } : outcome.article);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.delete("/api/articles/:id/scheduled/:target", requireAuth, (req, res) => {
  const updated = cancelScheduled(String(req.params.id), String(req.params.target));
  if (!updated) return res.status(404).json({ error: "Not found" });
  res.json(updated);
});

// Search Console: index status and clicks per published article (cached; refresh on demand).
app.get("/api/search-console", requireAuth, (_req, res) => {
  res.json(searchConsoleState());
});
app.post("/api/search-console/refresh", requireAuth, async (_req, res) => {
  res.json(await refreshSearchConsole());
});

// The content plan (content-plan.json) with coverage, plus the tool pages for page copy.
app.get("/api/plan", requireAuth, (_req, res) => {
  res.json({
    clusters: planWithCoverage(),
    toolPages: toolPages(),
    existingGuides: existingGuides(),
    next: nextFromPlan() ?? null,
  });
});

// Change requests for swap.io (change-requests/*.md), newest first. The site is never edited directly.
app.get("/api/change-requests", requireAuth, (_req, res) => {
  const dir = join(__dirname, "..", "change-requests");
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".md")).sort().reverse() : [];
  res.json(
    files.map((file) => {
      const markdown = readFileSync(join(dir, file), "utf8");
      const title = markdown.match(/^#\s+(.+)$/m)?.[1] ?? file;
      return { file, title, markdown, html: markdownToHtml(markdown.replace(/^#\s+.+\n/, "")) };
    })
  );
});

// Agent 1 (SEO agent): weekly reports with proposals that apply only once accepted here.
app.get("/api/seo-agent", requireAuth, (_req, res) => {
  res.json(seoAgentState());
});

app.post("/api/seo-agent/run-now", requireAuth, requireAdmin, (_req, res) => {
  void runSeoAgent();
  res.json(seoAgentState());
});

app.post("/api/seo-agent/:reportId/proposals/:proposalId", requireAuth, requireAdmin, (req, res) => {
  try {
    const by = currentUser(req)?.username ?? "unknown";
    res.json(decideProposal(String(req.params.reportId), String(req.params.proposalId), req.body?.accept === true, by));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Agent 3 (platform agent): weekly platform suggestions that wait for Approve here.
app.get("/api/platform-agent", requireAuth, (_req, res) => {
  res.json(platformAgentState());
});

app.post("/api/platform-agent/run-now", requireAuth, requireAdmin, (_req, res) => {
  void runPlatformAgent();
  res.json(platformAgentState());
});

app.post("/api/platform-agent/:runId/candidates/:candidateId", requireAuth, requireAdmin, (req, res) => {
  try {
    const by = currentUser(req)?.username ?? "unknown";
    res.json(decideCandidate(String(req.params.runId), String(req.params.candidateId), req.body?.approve === true, by));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

// Existing articles whose topic overlaps a planned one, so two pages don't compete in search.
app.post("/api/articles/similar", requireAuth, (req, res) => {
  const { title, topic, keywords } = req.body ?? {};
  const texts = [title, topic, keywords].filter((t): t is string => typeof t === "string" && Boolean(t.trim()));
  res.json(findSimilar(texts).slice(0, 3).map(({ article, overlap }) => ({ id: article.id, title: article.title, status: article.status, overlap })));
});

// Record a post the team made by hand (platforms without an API) and log it to the sheet.
app.post("/api/articles/:id/manual-publish", requireAuth, (req, res) => {
  const article = store.get(String(req.params.id));
  if (!article) return res.status(404).json({ error: "Not found" });
  const publisher = getPublisher(String(req.body?.target || ""));
  if (!publisher) return res.status(400).json({ error: "Pick the platform you posted on." });
  const url = String(req.body?.url || "").trim();
  if (!/^https?:\/\/\S+$/i.test(url)) {
    return res.status(400).json({ error: "Paste the full live link (starting with https://)." });
  }
  const record = {
    target: publisher.id,
    targetName: publisher.meta?.site || publisher.name,
    publishedAt: new Date().toISOString(),
    url,
    reference: "posted manually",
  };
  const published = [...article.published.filter((p) => p.target !== publisher.id), record];
  const updated = store.update(article.id, { status: "published", published })!;
  void logPublication(updated, record, `manual post (@${req.user!.username})`);
  res.json(updated);
});

app.delete("/api/articles/:id", requireAuth, (req, res) => {
  const ok = store.remove(String(req.params.id));
  if (!ok) return res.status(404).json({ error: "Not found" });
  res.status(204).end();
});

// Static dashboard (served last so /auth and /api take precedence).
app.use(express.static(join(__dirname, "..", "public")));

// Writing runs inside this process, so anything still "generating" at startup was cut off
// by a restart. Mark it failed so the dashboard shows Retry instead of spinning forever.
for (const a of store.list()) {
  if (a.status === "generating") {
    store.update(a.id, { status: "error", error: "Interrupted: the app restarted while this was being written. Click Retry." });
  }
}

app.listen(PORT, () => {
  console.log(`\n  DeFi Article Studio → http://localhost:${PORT}`);
  if (!process.env.ANTHROPIC_API_KEY) console.log("  ⚠  ANTHROPIC_API_KEY is not set.");
  const provs = configuredProviders();
  if (provs.length === 0) console.log("  ⚠  No OAuth provider configured — email+password login is active.");
  else console.log(`  ✓ Sign-in: ${provs.map((p) => p.name).join(", ")} + password`);
  console.log(sheetTrackingOn() ? "  📊 Logging publications to Google Sheet" : "  ·  Google Sheet tracking off (set SHEET_WEBHOOK_URL)");
  autopilotStart(); // resume schedule if it was left enabled
  startOptimizerSweep(); // SEO pass for imported articles and ones cut off by a restart
  startSyndicationTimer(); // sends copies queued behind the original
  startSearchConsoleTimer(); // daily index status + clicks, once Blogger is connected
  startSeoAgentTimer(); // weekly SEO report (Agent 1)
  startPlatformAgentTimer(); // weekly platform suggestions (Agent 3), a day after Agent 1
  const syn = syndicationInfo();
  if (syn.primary) console.log(`  🔗 Originals on ${syn.primary}; copies elsewhere ${syn.delayDays} day(s) later`);
  const ap = autopilotStatus();
  if (ap.enabled) console.log(`  🤖 Autopilot ON — every ${ap.intervalMinutes} min, next ${ap.nextRunAt}`);
  console.log("");
});
