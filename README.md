# DeFi Article Studio

A team app that writes DeFi articles with Claude and lets your team review and
publish them. Sign in with X, admin-approved access, shared workspace.

- **Writer** — educational explainers, news/market analysis, protocol deep-dives,
  and opinion pieces via `claude-opus-4-8`. News + deep-dive use live **web search**.
- **Team access** — everyone signs in with **Google** (or X); you (admin) approve
  who gets in. Everyone shares one article pool.
- **Dashboard** — watch the agent work, review/edit drafts, mark reviewed, publish.
- **Spend caps** — one shared Anthropic key powers everyone, with per-user and
  team-wide daily generation limits so costs can't run away.
- **Publishing** — Markdown export + WordPress (draft) work today; Medium / Mirror /
  Substack are stubbed and ready to wire up.

## Results

Built for [swap.io](https://swap.io), a Solana swap aggregator, and run from late
September to December 2026.

- **59 articles written, 47 published** across swap.io/learn, Blogger, Substack, Tumblr
  and other platforms, on autopilot with human review available.
- **Google Search Console, November to December 2026:** monthly clicks went from about
  2 to about 90 and impressions from about 700 to about 6,000 (92 clicks and 6.71K
  impressions in total, average position 26.4).
- **SEO routine:** the agent reads Search Console and the site's sitemap, proposes new
  keywords and writing rules, and saves change requests for the site team in
  `change-requests/`. It never edits the site directly.

![Search Console clicks and impressions, November to December 2026](docs/search-console-nov-dec-2026.png)

The project stopped when swap.io paused marketing in December 2026. This is a cleaned
copy of the code: the live database and credentials are not included.

## Run locally

```bash
cd ~/defi-article-studio
npm install
cp .env.example .env          # fill in the values below
npm run dev                    # http://localhost:4000
```

Minimum to boot: `ANTHROPIC_API_KEY`, `SESSION_SECRET`, and the two X keys. Put
your own X handle in `ADMIN_X_HANDLES` so your first sign-in is auto-approved as admin.

## Set up "Sign in with Google"

1. Go to [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials)
   (create/select any project).
2. **Configure consent screen** (once): User type **External**, add your app name
   and your email. You can leave it in "Testing" mode and add test users, or publish it.
3. **Create Credentials → OAuth client ID → Web application.**
4. Under **Authorized redirect URIs** add:
   - Local: `http://localhost:4000/auth/callback/google`
   - Production: `https://YOUR-DOMAIN/auth/callback/google`
5. Copy the **Client ID** and **Client Secret** into `.env` as `GOOGLE_CLIENT_ID` /
   `GOOGLE_CLIENT_SECRET`.
6. Put your Google email in `ADMIN_EMAILS`.

First time you sign in with that email, you become an admin. Everyone else lands
as **pending** — approve them from the **Admin** button in the top bar.

> "Sign in with X" also works — fill `X_CLIENT_ID` / `X_CLIENT_SECRET` /
> `ADMIN_X_HANDLES` and its redirect is `<domain>/auth/callback/x`. Any provider
> with credentials set shows up as a button on the login screen.

## Deploy to Railway (recommended)

Railway gives you push-to-deploy, free HTTPS, and a persistent volume for the database.

1. Push this folder to a GitHub repo.
2. On [railway.app](https://railway.app): **New Project → Deploy from GitHub repo**.
   Nixpacks auto-detects Node 24 (from `.nvmrc`), runs `npm run build`, then `npm start`.
3. **Add a Volume** to the service, mount path `/data`. Then set `DB_PATH=/data/studio.db`
   so articles + users survive redeploys.
4. Set the environment variables (Variables tab): `ANTHROPIC_API_KEY`,
   `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS`,
   `NODE_ENV=production`, and optionally the caps + publishing vars.
5. Generate a domain (Settings → Networking → Generate Domain), then set
   `BASE_URL=https://YOUR-DOMAIN` and add `https://YOUR-DOMAIN/auth/callback/google`
   to your Google OAuth client's redirect URIs.

That's it — share the URL with your team; they sign in with X and wait for your approval.

> Render / Fly.io work the same way — any host that runs Node 24 with a persistent
> disk for `DB_PATH`. Keep `NODE_ENV=production` so session cookies are `Secure`.

## How it works

1. **Compose** — pick a type, enter a topic (+ optional keywords/audience/length).
2. **Generate** — created with status `generating`; the agent writes in the
   background; the card flips to `draft` when done (dashboard auto-refreshes).
3. **Review** — **View / edit** to fix title/meta/tags/body (markdown) with a live
   preview, then **Mark reviewed**.
4. **Publish** — the **Publish to…** dropdown pushes it to a target.

## Writing on your Claude subscription (`/article`)

In Claude Code, run `/article` to write an article on your Claude subscription instead
of API credits. It follows the same style and SEO rules as the app (it reads them from
`src/generator.ts`), then imports the result into the dashboard as a draft via
`scripts/import-article.mjs`.

```
/article "Why Jupiter Dominates Solana DEX Aggregation"
/article topic: Solana liquid staking | keyword: best Solana LST | type: deep-dive
/article
```

The command lives at `~/.claude/commands/article.md`. Articles written this way show
as "by @claude-code" and don't count toward the app's daily caps. Autopilot still uses
the API, since unattended generation can't run on a subscription.

## Google Sheet tracking

Every successful publish (manual or autopilot) appends a row to the tracking sheet:
published at, title, platform, link, type, keyword, words, written by, trigger. It goes
through a small Apps Script web app pasted into the sheet (`scripts/google-sheet-webhook.gs`),
so no Google Cloud project or API keys are needed. Values go under the matching headers of
the tab's last header row (so a sheet split into batches gets rows in its latest batch, with
S.No continued); an empty tab gets default headers. Live Link only ever gets a real web URL. A
sheet error never blocks a publish; it's only logged. Set `SHEET_WEBHOOK_URL`,
`SHEET_WEBHOOK_TOKEN` (matching the script), `SHEET_SPREADSHEET_ID` and `SHEET_TAB` (tab name, created if missing) in `.env`;
changing the last two switches sheets without redeploying the script.

## Blogger

The app posts straight to Blogger through the Blogger API v3. One-time setup: in Google Cloud
(free, no billing) create a project, enable **Blogger API v3**, set up the OAuth consent screen
(External, then **Publish app → In production** so the connection doesn't expire every 7 days), and
create an OAuth client of type **Web application** with the redirect URI
`http://localhost:4000/auth/blogger/callback`. Put its ID and secret in `.env` as
`BLOGGER_CLIENT_ID` / `BLOGGER_CLIENT_SECRET`, set `BLOGGER_BLOG_URL`, restart, then click
**Connect** next to Blogger in the sidebar and approve. `BLOGGER_PUBLISH=live` publishes immediately
(the live link is logged to the sheet); `draft` saves drafts in Blogger.

## Substack (unofficial)

Substack has no public API (and no post-by-email). The app creates **drafts** on
`SUBSTACK_PUBLICATION_URL` through the private endpoints Substack's own website uses (request
shapes from the open-source python-substack client), signed in with the `substack.sid` cookie from
your browser (`SUBSTACK_SID`). With `SUBSTACK_PUBLISH=live` it then publishes the draft to the web and
logs the live link; it only emails subscribers if `SUBSTACK_SEND_EMAIL=true` (off by default). It can break if Substack changes things, and the cookie needs
refreshing when it expires.

## Tumblr

Posts go straight to Tumblr through its API (OAuth2). One-time setup: register an app at
https://www.tumblr.com/oauth/apps with the OAuth2 redirect URL
`http://localhost:4000/auth/tumblr/callback`, put its **OAuth consumer key** and **Secret key** in
`.env` as `TUMBLR_CLIENT_ID` / `TUMBLR_CLIENT_SECRET`, set `TUMBLR_BLOG` (e.g. `swapio`), restart,
then click **Connect** next to Tumblr in the sidebar. `TUMBLR_PUBLISH=live` publishes immediately.

Connected platforms (Blogger, Tumblr) store their sign-in in the database (`settings`,
`connection:<id>`); **disconnect** in the sidebar removes it. New OAuth platforms implement the
`oauth` hooks on `Publisher` and get `/auth/<id>/connect` and `/auth/<id>/callback` for free.

## Posting manually

For platforms without an API (Medium without an integration token, Vocal, HackerNoon and the
other "Manual only" ones), open an article and use the **Post manually** tab: copy the formatted
article, paste it into the platform's editor, publish there, then paste the live link and click
**Log it**. The link is saved on the article and logged to the tracking sheet like any other publish.

## Platform catalog

`src/publishers/catalog.ts` lists the article platforms from the SEO placement sheet. Ones with
a public posting API (Reddit, Blogger, Tumblr, LiveJournal) show as "Needs API setup" with the
credentials each needs; the integration is written once those exist. The rest have no posting
API and are listed as "Manual only" for reference.

## Brand brief (`brand.md`)

`brand.md` holds the facts about swap.io that the writer is allowed to use (what it is, its features,
where it fits, what never to claim). Articles mention swap.io 2 to 3 times, at least once inside the
body as a practical example, with 1 to 2 varied links, written as an independent writer with no
superlatives or hard sell. Edit the file to update the facts; the next article picks it up without a
restart. The Claude Code `/article` command reads it too.

## Autopilot (hands-free)

Admins get an **Autopilot** button (top bar). It runs the whole loop with no human
step: the agent picks a fresh, timely DeFi topic, writes the article, and publishes
it to the platforms you tick — on a schedule.

- **Interval** — minutes / hours / days between runs.
- **Article type** — a fixed type or "rotate through all".
- **Publish to** — checkboxes for each platform (unconfigured ones are disabled;
  leave all unchecked to auto-generate drafts only).
- **Run one now** — trigger an immediate cycle to test it.

It respects `GLOBAL_DAILY_CAP` (skips a cycle if the team cap is hit), survives
restarts (config is stored in the DB and the schedule resumes on boot), and never
overlaps runs. Autopilot articles are attributed to `autopilot`.

## Publishing targets

| Target | Status | Needs |
| --- | --- | --- |
| **Markdown file** | ✅ works | nothing — writes to `exports/` |
| **WordPress (draft)** | ✅ works | `WORDPRESS_URL`, `WORDPRESS_USERNAME`, `WORDPRESS_APP_PASSWORD` |
| **Medium (draft)** | ⚠️ works *if* you have a token | `MEDIUM_TOKEN` (Medium restricts new API tokens) |
| **Substack** | ⚠️ unofficial | `SUBSTACK_PUBLICATION_URL` + `SUBSTACK_SID` (browser login cookie); `SUBSTACK_PUBLISH=live` publishes to the web, email off |
| **Mirror** | export only | nothing — writes a paste-ready file (on-chain publishing needs wallet signing) |

Everything publishes as a **draft** where the platform supports it, so nothing goes
fully live without a final human click on that platform.

## Config

| Env var                 | Purpose                                             | Default           |
| ----------------------- | --------------------------------------------------- | ----------------- |
| `ANTHROPIC_API_KEY`     | Required — one shared key for all generation        | —                 |
| `SESSION_SECRET`        | Required — signs session cookies (long random)      | —                 |
| `GOOGLE_CLIENT_ID` / `_SECRET` | Google OAuth credentials (or use the X pair)  | —                 |
| `ADMIN_EMAILS`          | Emails auto-approved as admins (comma-separated)    | —                 |
| `X_CLIENT_ID` / `_SECRET` / `ADMIN_X_HANDLES` | Optional — enable "Sign in with X"  | —                 |
| `PER_USER_DAILY_CAP`    | Max generations per user per day                    | `20`              |
| `GLOBAL_DAILY_CAP`      | Max generations across the whole team per day       | `100`             |
| `MODEL`                 | Generation model                                    | `claude-opus-4-8` |
| `PORT`                  | Server port                                         | `4000`            |
| `DB_PATH`               | SQLite file path (point at a persistent volume)     | `data/studio.db`  |
| `BASE_URL`              | Public URL (for the OAuth callback in prod)         | auto-detected     |
| `NODE_ENV`              | Set to `production` in prod (enables Secure cookies) | —                |

## Data

- SQLite at `DB_PATH` (`users`, `articles`, `usage_log`). On a host, put it on a
  persistent volume. Delete the file to reset.
- Markdown exports land in `exports/` (ephemeral on most hosts — WordPress is the
  durable publishing path).

## Extending publishing

Add a platform by implementing the `Publisher` interface (`src/publishers/types.ts`)
and registering it in the `publishers` array in `src/publishers/index.ts`. It then
appears automatically in the Publish dropdown and the Autopilot checkboxes. See the
existing `wordpress.ts` / `medium.ts` / `substack.ts` for working examples.
