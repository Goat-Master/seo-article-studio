const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

let publishers = [];
let currentId = null;
let pollTimer = null;
let session = null;

const TYPE_HINTS = {
  educational: "Evergreen explainer, taught from first principles. No web search.",
  news: "Timely analysis grounded in live data via web search. Cites sources.",
  "deep-dive": "In-depth protocol breakdown — mechanism, tokenomics, risks. Uses web search.",
  opinion: "Sharp take with a clear thesis and a prediction. No web search.",
  "tool-page": "300 to 600 words plus FAQs for one of swap.io's own app pages, handed to its developers. Not a blog post.",
  support: "500 to 800 words for Blogger, Substack or CMC Community that sends readers into the /learn guides. Publishes straight to those platforms.",
};

let plan = { clusters: [], toolPages: [], next: null }; // content-plan.json with coverage
let gsc = { pages: {} }; // Search Console stats per URL
let pendingLinkTarget = null; // swap.io page to link, set when writing from the plan

// Same tagging the server does at publish time, for articles copied by hand.
function tagBrandLinks(md, source, campaign) {
  return md.replace(/\]\((https?:\/\/[^)\s]+)\)/g, (whole, href) => {
    try {
      const u = new URL(href);
      if (u.host.replace(/^www\./, "") !== "swap.io" || u.searchParams.has("utm_source")) return whole;
      u.searchParams.set("utm_source", source);
      u.searchParams.set("utm_medium", "article");
      u.searchParams.set("utm_campaign", campaign);
      return `](${u.toString()})`;
    } catch {
      return whole;
    }
  });
}
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// ── helpers ────────────────────────────────────────────────────────────────
function toast(msg, kind = "") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast " + kind;
  setTimeout(() => t.classList.add("hidden"), 3800);
}

async function api(path, opts) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (res.status === 401 || res.status === 403) {
    // Session ended or access revoked — re-gate.
    await loadSession();
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Access denied");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function escapeHtml(s) {
  return (s || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

function renderMarkdown(md) {
  const lines = (md || "").split("\n");
  let html = "";
  let list = null; // "ul" | "ol" while inside a list
  const inline = (t) =>
    escapeHtml(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const item = line.match(/^\s*(?:([-*])|(\d+)[.)])\s+(.*)$/);
    if (item) {
      const kind = item[1] ? "ul" : "ol";
      if (list !== kind) { closeList(); html += `<${kind}>`; list = kind; }
      html += `<li>${inline(item[3])}</li>`;
      continue;
    }
    closeList();
    if (/^###\s+/.test(line)) html += `<h3>${inline(line.slice(4))}</h3>`;
    else if (/^##\s+/.test(line)) html += `<h2>${inline(line.slice(3))}</h2>`;
    else if (/^#\s+/.test(line)) html += `<h1>${inline(line.slice(2))}</h1>`;
    else if (/^>\s?/.test(line)) html += `<blockquote>${inline(line.replace(/^>\s?/, ""))}</blockquote>`;
    else if (line === "") html += "";
    else html += `<p>${inline(line)}</p>`;
  }
  closeList();
  return html;
}

function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// ── auth gate ────────────────────────────────────────────────────────────────
async function loadSession() {
  session = await (await fetch("/api/session")).json();
  const gate = $("#gate");
  const app = document.body;

  if (!session.user) {
    app.classList.add("gated");
    gate.classList.remove("hidden");
    const providers = session.providers || [];
    const oauth = providers.length
      ? `<div class="auth-divider"><span>or</span></div>` +
        providers
          .map((p) => `<a class="oauth-btn ${p.id}" href="/auth/login/${p.id}">Continue with ${escapeHtml(p.name)}</a>`)
          .join("")
      : "";
    $("#gateBody").innerHTML = `
      <div class="auth-tabs">
        <button class="auth-tab active" data-mode="login">Log in</button>
        <button class="auth-tab" data-mode="signup">Sign up</button>
      </div>
      <form id="authForm" autocomplete="on">
        <input id="authEmail" type="email" placeholder="you@email.com" autocomplete="username" required />
        <input id="authPassword" type="password" placeholder="Password (min 8 chars)" autocomplete="current-password" minlength="8" required />
        <button type="submit" id="authSubmit">Log in</button>
      </form>
      <p class="auth-err" id="authErr"></p>
      ${oauth}`;
    wireAuthForm();
    return false;
  }

  if (session.user.status !== "approved") {
    app.classList.add("gated");
    gate.classList.remove("hidden");
    const label = session.user.status === "revoked" ? "revoked" : "pending approval";
    $("#gateBody").innerHTML = `
      <p class="gate-msg">Hey @${escapeHtml(session.user.username)} 👋</p>
      <p class="gate-msg">Your access is <strong>${label}</strong>. An admin needs to approve your account before you can use the studio.</p>
      <button class="ghost" onclick="location.reload()">Check again</button>
      <a class="ghost-link" href="#" id="gateLogout">Log out</a>`;
    $("#gateLogout")?.addEventListener("click", async (e) => {
      e.preventDefault();
      await fetch("/auth/logout", { method: "POST" });
      location.reload();
    });
    return false;
  }

  // Approved.
  app.classList.remove("gated");
  gate.classList.add("hidden");
  const u = session.user;
  $("#userBadge").innerHTML = `
    ${u.avatarUrl ? `<img src="${escapeHtml(u.avatarUrl)}" alt="" />` : ""}
    <span>@${escapeHtml(u.username)}</span>`;
  $("#adminBtn").style.display = u.isAdmin ? "" : "none";
  $("#autopilotBtn").style.display = u.isAdmin ? "" : "none";
  $("#sheetStatus").textContent = session.sheetTracking
    ? "📊 Every publish is logged to the Google Sheet."
    : "Google Sheet tracking is off.";
  return true;
}

function wireAuthForm() {
  let mode = "login";
  const setMode = (m) => {
    mode = m;
    $$(".auth-tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === m));
    $("#authSubmit").textContent = m === "login" ? "Log in" : "Sign up";
    $("#authPassword").setAttribute("autocomplete", m === "login" ? "current-password" : "new-password");
    $("#authErr").textContent = "";
  };
  $$(".auth-tab").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));
  $("#authForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;
    const btn = $("#authSubmit");
    btn.disabled = true;
    $("#authErr").textContent = "";
    try {
      const res = await fetch(`/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong");
      location.reload(); // re-run init → shows app or the pending screen
    } catch (err) {
      $("#authErr").textContent = err.message;
      btn.disabled = false;
    }
  });
}

// ── render ───────────────────────────────────────────────────────────────
function renderStats(list) {
  const by = (s) => list.filter((a) => a.status === s).length;
  const stats = [
    { num: list.length, label: "Total" },
    { num: by("generating") + by("optimizing"), label: "Generating" },
    { num: by("draft"), label: "Drafts" },
    { num: by("reviewed"), label: "Reviewed" },
    { num: by("published"), label: "Published" },
  ];
  $("#stats").innerHTML = stats
    .map((s) => `<div class="stat"><div class="num">${s.num}</div><div class="label">${s.label}</div></div>`)
    .join("");
}

// Manual-only platforms that also get listed in the "Publish to…" menu.
const MENU_MANUAL = ["coinmarketcap", "mirror", "theomnibuzz", "calameo"];

function publishMenu(article) {
  // App page copy only goes to the developers, as a markdown export.
  if (article.type === "tool-page") {
    return `<select data-pub="${article.id}"><option value="">Export…</option><option value="markdown">Markdown file for developers</option></select>`;
  }
  const options = postable()
    .filter((p) => !MENU_MANUAL.includes(p.id))
    .map((p) => {
      const done = article.published.some((x) => x.target === p.id);
      const queued = (article.scheduled || []).some((x) => x.target === p.id);
      const label = (p.configured ? p.name : `${p.name} (not configured)`) + (p.isPrimary ? " · original" : "");
      return `<option value="${p.id}">${done ? "✓ " : queued ? "⏳ " : ""}${label}</option>`;
    })
    .join("");
  // Manual-only platforms in the menu: picking one opens the Post manually tab for it.
  const manual = publishers
    .filter((p) => MENU_MANUAL.includes(p.id))
    .map((p) => {
      const done = article.published.some((x) => x.target === p.id);
      return `<option value="${p.id}">${done ? "✓ " : ""}${escapeHtml(p.name)} (post manually)</option>`;
    })
    .join("");
  return `<select data-pub="${article.id}"><option value="">Publish to…</option>${options}${manual}</select>`;
}

function seoBadge(a) {
  if (!a.seo || !a.seo.checks.length) return a.seo ? `<span class="badge seo-bad" title="SEO pass failed">SEO ?</span>` : "";
  const s = a.seo.score;
  const cls = s >= 85 ? "seo-good" : s >= 65 ? "seo-ok" : "seo-bad";
  return `<span class="badge ${cls}" title="SEO score from the last check">SEO ${s}</span>`;
}

// The article's public link: the original platform's copy if live, else any live copy.
function liveUrl(a) {
  const withUrl = a.published.filter((p) => p.url);
  const primary = publishers.find((p) => p.isPrimary)?.id;
  return (withUrl.find((p) => p.target === primary) || withUrl[0])?.url;
}

// Where the article links to on swap.io: guides, the hub, tool pages and docs, by name with the exact URL.
function linksLine(a) {
  const links = a.links || [];
  const dest = a.destination
    ? `<div class="pub-links">Destination: <a href="${escapeHtml(a.destination)}" target="_blank" rel="noopener">${escapeHtml(a.destination.replace(/^https?:\/\/(www\.)?/, ""))}</a>${
        links.some((l) => l.url.replace(/\/+$/, "") === a.destination.replace(/\/+$/, "")) ? "" : ' <span style="color:var(--danger)">(not linked yet)</span>'
      }</div>`
    : "";
  if (!links.length) return dest;
  // swap.io pages only (guides, hub, tool pages, docs); sources show in the SEO tab, not here or in the sheet.
  const back = links.filter((l) => l.kind !== "source" && l.kind !== "article");
  // Label plus the exact address, so "which guide" is never ambiguous.
  const items = back.map(
    (l) => `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.label)}</a> <span class="muted">(${escapeHtml(l.url.replace(/^https?:\/\/(www\.)?/, ""))})</span>`
  );
  return `<div class="pub-links">${items.length ? `Links to: ${items.join(" · ")}` : "No swap.io links"}</div>`;
}

function gscLine(a) {
  const url = liveUrl(a);
  const s = url && gsc.pages[url];
  if (!s) return "";
  const indexed = s.verdict === "PASS";
  return `<div class="gsc-line">Google: <span class="${indexed ? "ok" : "bad"}">${escapeHtml(s.coverage || (indexed ? "Indexed" : "Not indexed"))}</span>
    · ${s.impressions28} impressions · ${s.clicks28} clicks (28 days)${s.position28 ? ` · avg position ${s.position28.toFixed(1)}` : ""}</div>`;
}

function articleCard(a) {
  const isGen = a.status === "generating" || a.status === "optimizing";
  const isErr = a.status === "error";
  const pubLinks = a.published.length
    ? `<div class="pub-links">Published: ${a.published
        .map((p) => {
          if (p.url) return `<a href="${p.url}" target="_blank" rel="noopener">${p.targetName}</a>`;
          // No live link yet (e.g. a merge request awaiting the team): link any URL in the reference.
          const ref = escapeHtml(p.reference || "done").replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
          return `${p.targetName} (${ref})`;
        })
        .join(", ")}</div>`
    : "";
  const sched = (a.scheduled || []).length
    ? `<div class="pub-links">Scheduled: ${a.scheduled
        .map(
          (s) =>
            `${escapeHtml(s.targetName)} ${s.error ? `<span style="color:var(--danger)" title="${escapeHtml(s.error)}">(failed${s.attempts >= 3 ? "" : ", retrying"})</span>` : `on ${new Date(s.dueAt).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`} ` +
            `<a href="#" data-unschedule="${a.id}" data-target="${s.target}">cancel</a>`
        )
        .join(" · ")}</div>`
    : "";

  let actions = "";
  if (isGen) {
    const step = a.status === "optimizing" ? "SEO pass: keyword cluster, SEO check, schema…" : "writing…";
    actions = `<span class="meta"><span class="spinner"></span> ${step}</span>`;
  } else if (isErr) {
    actions = `
      <button class="ghost" data-retry="${a.id}">Retry</button>
      <button class="ghost" data-del="${a.id}">Delete</button>`;
  } else {
    const reviewBtn =
      a.status === "reviewed"
        ? `<button class="ghost" data-status="draft" data-id="${a.id}">Unmark reviewed</button>`
        : `<button data-status="reviewed" data-id="${a.id}">Mark reviewed</button>`;
    // One click sends a guide to the swap.io team as a merge request on /learn.
    const sentToLearn = a.published.some((p) => p.target === "learn");
    const learnBtn =
      a.type !== "tool-page" && !sentToLearn && publishers.some((p) => p.id === "learn" && p.configured)
        ? `<button data-learn="${a.id}" title="Opens a merge request on swap.io/learn for the team to review">Send to /learn</button>`
        : "";
    actions = `
      <button class="ghost" data-edit="${a.id}">View / edit</button>
      ${learnBtn}
      ${reviewBtn}
      ${publishMenu(a)}
      <button class="ghost" data-del="${a.id}">Delete</button>`;
  }

  const wc = a.wordCount ? ` · ${a.wordCount} words` : "";
  const author = a.createdByName ? ` · by @${escapeHtml(a.createdByName)}` : "";
  return `
    <div class="card">
      <div class="row1">
        <div>
          <h3>${escapeHtml(a.title)}</h3>
          <div class="meta">
            <span class="badge type">${a.type === "tool-page" ? `app page copy · ${escapeHtml(a.topic)}` : a.type}</span>
            ${seoBadge(a)}
            · ${timeAgo(a.createdAt)}${wc}${author}
          </div>
        </div>
        <span class="badge ${a.status}">${a.status}</span>
      </div>
      ${a.subtitle ? `<p class="sub">${escapeHtml(a.subtitle)}</p>` : ""}
      ${isErr ? `<p class="sub" style="color:var(--danger)">${escapeHtml(a.error || "Generation failed")}</p>` : ""}
      ${pubLinks}
      ${sched}
      ${linksLine(a)}
      ${gscLine(a)}
      <div class="actions">${actions}</div>
    </div>`;
}

async function refresh() {
  if (!session?.user || session.user.status !== "approved") return;
  const [list] = await Promise.all([
    api("/api/articles"),
    loadLimits(),
    api("/api/search-console").then((s) => (gsc = s), () => {}),
  ]);
  renderStats(list);
  window.__articles = list;
  if (plan.toolPages?.length) fillDestinations();
  const el = $("#articleList");
  el.innerHTML = list.length
    ? list.map(articleCard).join("")
    : `<div class="empty">No articles yet. Generate your first one on the left.</div>`;
  const generating = list.some((a) => a.status === "generating" || a.status === "optimizing");
  if (generating && !pollTimer) pollTimer = setInterval(refresh, 3000);
  if (!generating && pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

async function loadLimits() {
  try {
    const l = await api("/api/limits");
    $("#usageMeter").innerHTML =
      `<span title="Your generations today">${l.perUser.used}/${l.perUser.cap} you</span>` +
      `<span class="sep">·</span>` +
      `<span title="Team generations today">${l.global.used}/${l.global.cap} team</span>`;
  } catch { /* gated */ }
}

// Platforms the agent can post to (now or once set up). Manual-only ones are listed, not offered.
const postable = () => publishers.filter((p) => p.status !== "manual");

async function loadPublishers() {
  publishers = await api("/api/publishers");
  const groups = [
    ["ready", "Ready"],
    ["setup", "Needs API setup"],
    ["manual", "Manual only (no posting API)"],
  ];
  const item = (p) => {
    const name = p.homepage
      ? `<a href="${escapeHtml(p.homepage)}" target="_blank" rel="noopener">${escapeHtml(p.name)}</a>`
      : escapeHtml(p.name);
    const isAdmin = session?.user?.isAdmin;
    const connect = p.connectUrl && isAdmin ? ` <a class="pub-action" href="${escapeHtml(p.connectUrl)}">Connect →</a>` : "";
    const disconnect =
      p.canDisconnect && isAdmin
        ? ` <a class="pub-action muted-action" href="#" data-disconnect="${p.id}">disconnect</a>`
        : "";
    const hint = p.status === "ready" ? "" : `<div class="pub-hint">${escapeHtml(p.hint)}</div>`;
    return `<li><span class="dot ${p.configured ? "on" : "off"}"></span><div>${name}${connect}${disconnect}${hint}</div></li>`;
  };
  $("#publisherList").innerHTML = groups
    .map(([status, label]) => {
      const list = publishers.filter((p) => p.status === status);
      if (!list.length) return "";
      const body = list.map(item).join("");
      return status === "manual"
        ? `<li class="pub-group"><details><summary>${label} · ${list.length}</summary><ul>${body}</ul></details></li>`
        : `<li class="pub-group">${label}</li>${body}`;
    })
    .join("");
}

// ── admin panel ──────────────────────────────────────────────────────────────
async function openAdmin() {
  $("#adminModal").classList.remove("hidden");
  await renderUsers();
}
async function renderUsers() {
  const list = await api("/api/admin/users");
  $("#userList").innerHTML = list.length
    ? list
        .map((u) => {
          const btns =
            u.status === "approved"
              ? (u.isAdmin ? `<span class="tag">admin</span>` : `<button class="ghost small" data-revoke="${u.id}">Revoke</button>`)
              : `<button class="small" data-approve="${u.id}">Approve</button>` +
                (u.status === "revoked" ? "" : "");
          return `
            <div class="user-row">
              ${u.avatarUrl ? `<img src="${escapeHtml(u.avatarUrl)}" alt="" />` : `<div class="avatar-blank"></div>`}
              <div class="user-info">
                <div>@${escapeHtml(u.username)} ${u.name ? `<span class="muted">· ${escapeHtml(u.name)}</span>` : ""}</div>
                <div class="muted small">${u.status} · joined ${timeAgo(u.createdAt)}</div>
              </div>
              <div class="user-actions">${btns}</div>
            </div>`;
        })
        .join("")
    : `<div class="empty">No users yet.</div>`;
}

// ── autopilot ────────────────────────────────────────────────────────────────
function fmtInterval(mins) {
  if (mins % 1440 === 0) return [mins / 1440, "days"];
  if (mins % 60 === 0) return [mins / 60, "hours"];
  return [mins, "minutes"];
}
function toMinutes(value, unit) {
  const n = Number(value) || 0;
  return unit === "days" ? n * 1440 : unit === "hours" ? n * 60 : n;
}

async function openAutopilot() {
  const st = await api("/api/autopilot");
  $("#apEnabled").checked = !!st.enabled;
  const [val, unit] = fmtInterval(st.intervalMinutes || 720);
  $("#apInterval").value = val;
  $("#apUnit").value = unit;
  $("#apType").value = st.type || "rotate";
  $("#apLength").value = st.lengthWords || 1200;
  // Platform checkboxes from the known publishers.
  $("#apTargets").innerHTML = postable()
    .map((p) => {
      const checked = (st.targets || []).includes(p.id) ? "checked" : "";
      const dis = p.configured ? "" : "disabled";
      const note = p.configured ? "" : ` <span class="muted">(not configured)</span>`;
      return `<label class="ap-target ${dis ? "off" : ""}">
        <input type="checkbox" value="${p.id}" ${checked} ${dis} /> ${p.name}${note}
      </label>`;
    })
    .join("");
  renderApStatus(st);
  $("#autopilotModal").classList.remove("hidden");
}

function renderApStatus(st) {
  const bits = [];
  if (st.running) bits.push("● running a cycle now…");
  else if (st.enabled && st.nextRunAt) bits.push(`next run ${new Date(st.nextRunAt).toLocaleString()}`);
  else bits.push(st.enabled ? "enabled" : "off");
  if (st.lastResult) bits.push(`last: ${st.lastResult}`);
  $("#apStatus").textContent = bits.join(" · ");
}

async function saveAutopilot() {
  const targets = [...$("#apTargets").querySelectorAll("input:checked")].map((c) => c.value);
  const intervalMinutes = toMinutes($("#apInterval").value, $("#apUnit").value);
  try {
    const st = await api("/api/autopilot", {
      method: "POST",
      body: JSON.stringify({
        enabled: $("#apEnabled").checked,
        intervalMinutes,
        type: $("#apType").value,
        targets,
        lengthWords: Number($("#apLength").value),
      }),
    });
    renderApStatus(st);
    toast(st.enabled ? "Autopilot saved & scheduled ✓" : "Autopilot saved (off)", "ok");
  } catch (e) {
    toast(e.message, "err");
  }
}

async function autopilotRunNow() {
  try {
    await api("/api/autopilot/run-now", { method: "POST" });
    toast("Autopilot cycle started — writing now.", "ok");
    refresh();
    setTimeout(async () => renderApStatus(await api("/api/autopilot")), 1500);
  } catch (e) {
    toast(e.message, "err");
  }
}

// ── modal (editor) ───────────────────────────────────────────────────────────
async function openEditor(id) {
  const a = await api(`/api/articles/${id}`);
  currentId = id;
  $("#mTitle").value = a.title || "";
  $("#mSubtitle").value = a.subtitle || "";
  $("#mMeta").value = a.metaDescription || "";
  $("#mTags").value = (a.tags || []).join(", ");
  $("#mBody").value = a.contentMarkdown || "";
  $("#previewBody").innerHTML = renderMarkdown(a.contentMarkdown || "");
  renderSeo(a);
  $("#saveState").textContent = "";
  switchTab("edit");
  $("#modal").classList.remove("hidden");
}

function switchTab(tab) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === tab));
  $("#tabEdit").classList.toggle("hidden", tab !== "edit");
  $("#tabPreview").classList.toggle("hidden", tab !== "preview");
  $("#tabManual").classList.toggle("hidden", tab !== "manual");
  $("#tabSeo").classList.toggle("hidden", tab !== "seo");
  if (tab === "preview") $("#previewBody").innerHTML = renderMarkdown($("#mBody").value);
  if (tab === "manual") setupManual();
}

// ── SEO tab ──────────────────────────────────────────────────────────────────
function renderSeo(a) {
  const r = a.seo;
  const rerun = `<button class="ghost" id="seoRerun">Save &amp; re-run SEO pass</button>`;
  if (!r) {
    $("#seoReport").innerHTML = `<div class="seo-head"><p class="hint">This article hasn't been through the SEO pass yet.</p>${rerun}</div>`;
    return;
  }
  const kw = (list) =>
    list.length
      ? `<div class="seo-kw">${list
          .map((k) => `<span class="${k.covered ? "covered" : "missing"}" title="${k.covered ? "Used in the article" : "Not used yet"}">${escapeHtml(k.keyword)}</span>`)
          .join("")}</div>`
      : `<p class="hint">None.</p>`;
  const c = r.cluster;
  const schema = r.schema.length
    ? r.schema.map((s) => `<script type="application/ld+json">\n${JSON.stringify(s, null, 2)}\n</script>`).join("\n")
    : "";
  $("#seoReport").innerHTML = `
    <div class="seo-head">
      <div class="seo-score">${r.checks.length ? r.score : "?"}<small> / 100 · checked ${timeAgo(r.optimizedAt)}${r.revised ? " · auto-fixed" : ""}</small></div>
      ${rerun}
    </div>
    ${r.notes.length ? `<ul class="seo-notes">${r.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join("")}</ul>` : ""}
    ${r.checks.length ? `<div class="seo-section">SEO check</div>
    <ul class="seo-checks">${r.checks
      .map((x) => `<li><span class="st ${x.status}">${x.status}</span><span>${escapeHtml(x.label)} <span class="detail">· ${escapeHtml(x.detail)}</span></span></li>`)
      .join("")}</ul>` : ""}
    ${c ? `<div class="seo-section">Keyword cluster · ${escapeHtml(c.intent)}</div>
    <p>Primary: <strong>${escapeHtml(c.primary)}</strong></p>
    <p class="hint">Secondary</p>${kw(c.secondary)}
    <p class="hint">Supporting (long-tail and questions)</p>${kw(c.supporting)}` : ""}
    ${(a.links || []).length ? `<div class="seo-section">Links in this article</div>
    <ul class="seo-checks">${a.links
      .map((l) => `<li><span class="st ${l.kind === "source" ? "warn" : "pass"}" style="width:60px">${escapeHtml(l.kind)}</span><span>${escapeHtml(l.label.replace(/^[A-Za-z ]+: /, ""))} <span class="detail">· <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener">${escapeHtml(l.url.replace(/^https?:\/\//, ""))}</a>${l.anchor ? ` · anchor "${escapeHtml(l.anchor)}"` : ""}</span></span></li>`)
      .join("")}</ul>` : ""}
    ${schema ? `<div class="seo-section">Schema markup (JSON-LD)</div>
    <p class="hint">Paste into the post's HTML where the platform allows scripts. <button class="ghost" id="seoCopySchema">Copy</button></p>
    <textarea class="seo-schema" id="seoSchema" rows="12" readonly>${escapeHtml(schema)}</textarea>` : ""}`;
}

async function rerunSeo() {
  if (!currentId) return;
  await saveEditor();
  try {
    await api(`/api/articles/${currentId}/optimize`, { method: "POST" });
    toast("Running the SEO pass. The card updates when it's done.", "ok");
    $("#modal").classList.add("hidden");
    refresh();
  } catch (e) {
    toast(e.message, "err");
  }
}

// ── post manually (platforms without an API) ─────────────────────────────────
function setupManual() {
  // Every platform except the local file export; Medium first, then the manual-only ones.
  const order = { medium: 0 };
  const list = publishers
    .filter((p) => p.id !== "markdown")
    .sort((a, b) => (order[a.id] ?? (a.status === "manual" ? 1 : 2)) - (order[b.id] ?? (b.status === "manual" ? 1 : 2)));
  const sel = $("#manPlatform");
  const keep = sel.value;
  sel.innerHTML = list.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join("");
  if (keep && list.some((p) => p.id === keep)) sel.value = keep;
  updateManualLink();
  $("#manCopyState").textContent = "Keeps headings, bold, links and lists.";
}

function updateManualLink() {
  const p = publishers.find((x) => x.id === $("#manPlatform").value);
  const a = $("#manOpen");
  a.href = p?.postUrl || p?.homepage || "#";
  a.textContent = `Open ${p ? p.name.replace(/\s*\(.*\)$/, "") : "editor"} ↗`;
}

async function copyFormatted() {
  const title = $("#mTitle").value.trim();
  const subtitle = $("#mSubtitle").value.trim();
  // Same tracking tags on swap.io links as automatic publishing.
  const body = tagBrandLinks($("#mBody").value, $("#manPlatform").value || "manual", slugify(title));
  // The first line becomes the story title when pasted into Medium's editor.
  const html = `<h1>${escapeHtml(title)}</h1>` + (subtitle ? `<p><em>${escapeHtml(subtitle)}</em></p>` : "") + renderMarkdown(body);
  const plain = `${title}\n\n${subtitle ? subtitle + "\n\n" : ""}${body}`;
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([plain], { type: "text/plain" }),
      }),
    ]);
  } catch {
    // Fallback: select a rendered copy and use the legacy copy command.
    const div = document.createElement("div");
    div.innerHTML = html;
    div.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(div);
    const range = document.createRange();
    range.selectNodeContents(div);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("copy");
    selection.removeAllRanges();
    div.remove();
  }
  $("#manCopyState").textContent = "Copied ✓ Now open the editor and paste.";
}

async function logManualPost() {
  const url = $("#manUrl").value.trim();
  try {
    await api(`/api/articles/${currentId}/manual-publish`, {
      method: "POST",
      body: JSON.stringify({ target: $("#manPlatform").value, url }),
    });
    $("#manUrl").value = "";
    toast(session?.sheetTracking ? "Logged ✓ and added to the sheet" : "Logged ✓", "ok");
    refresh();
  } catch (e) {
    toast(e.message, "err");
  }
}

async function saveEditor() {
  if (!currentId) return;
  $("#saveState").textContent = "Saving…";
  try {
    await api(`/api/articles/${currentId}`, {
      method: "PATCH",
      body: JSON.stringify({
        title: $("#mTitle").value,
        subtitle: $("#mSubtitle").value,
        metaDescription: $("#mMeta").value,
        tags: $("#mTags").value,
        contentMarkdown: $("#mBody").value,
      }),
    });
    $("#saveState").textContent = "Saved ✓";
    refresh();
  } catch (e) {
    $("#saveState").textContent = "";
    toast(e.message, "err");
  }
}

// ── events ───────────────────────────────────────────────────────────────
$("#type").addEventListener("change", (e) => {
  $("#typeHint").textContent = TYPE_HINTS[e.target.value] || "";
  const tool = e.target.value === "tool-page";
  $("#toolPageRow").classList.toggle("hidden", !tool);
  if (tool) fillToolPage();
});

// App page copy: the page decides the topic (its path) and keyword.
function fillToolPage() {
  const p = plan.toolPages.find((x) => x.path === $("#toolPage").value) || plan.toolPages[0];
  if (!p) return;
  $("#topic").value = p.path;
  $("#keywords").value = p.keyword;
  $("#title").value = "";
}
$("#toolPage").addEventListener("change", fillToolPage);

// Typing a new topic by hand drops the plan's link target.
$("#topic").addEventListener("input", () => (pendingLinkTarget = null));

// ── content plan + Search Console ───────────────────────────────────────────
async function loadPlan() {
  try {
    plan = await api("/api/plan");
    $("#toolPage").innerHTML = plan.toolPages.map((p) => `<option value="${escapeHtml(p.path)}">${escapeHtml(p.name)} (${escapeHtml(p.path)})</option>`).join("");
    $("#refreshUrl").innerHTML = (plan.existingGuides || []).map((g) => `<option value="${escapeHtml(g.url)}">${escapeHtml(g.title)}</option>`).join("");
    fillDestinations();
  } catch { /* gated */ }
}

// Backlink targets: the live /learn guides, our own /learn articles once live, and the tool pages.
function fillDestinations() {
  const guides = [...(plan.existingGuides || []).map((g) => ({ url: g.url, label: `Guide: ${g.title}` }))];
  for (const a of window.__articles || []) {
    const learn = (a.published || []).find((p) => p.target === "learn" && p.url);
    if (learn && !guides.some((g) => g.url === learn.url)) guides.push({ url: learn.url, label: `Guide: ${a.title}` });
  }
  const tools = (plan.toolPages || []).map((p) => ({ url: `https://swap.io${p.path}`, label: `Tool: ${p.name}` }));
  const keep = $("#destination").value;
  $("#destination").innerHTML =
    `<option value="">Pick a /learn guide or tool page…</option>` +
    [...guides, ...tools].map((o) => `<option value="${escapeHtml(o.url)}">${escapeHtml(o.label)}</option>`).join("");
  if (keep) $("#destination").value = keep;
}

const STATUS_LABEL = { active: "", "site-only": "belongs on swap.io", hold: "on hold", skip: "skipped" };

// 90-day SEO report (brief T1/T10): baseline vs the last 28 days, brand vs non-brand.
function reportHtml(g) {
  const b = g.baseline;
  if (!b) return "";
  const r = g.report;
  const row = (label, base, now) =>
    `<tr><td>${label}</td><td>${base.toLocaleString()}</td><td>${now == null ? "–" : now.toLocaleString()}</td></tr>`;
  const scale = (n) => Math.round((n * 28) / b.days);
  return `<div class="report">
    <strong>90-day SEO report</strong> <span class="hint">clock started ${b.startDate}; baseline ${b.period}</span>
    ${r ? `<p>${escapeHtml(r.verdict)}</p>` : `<p class="hint">Connect Search Console for swap.io to track this. Wallet connects from organic visits need analytics events (see the team tickets).</p>`}
    <table class="report-table">
      <tr><th></th><th>Baseline (per 28 days)</th><th>Last 28 days</th></tr>
      ${row("Non-brand impressions", scale(b.nonBrandImpressions), r?.nonBrandImpressions)}
      ${row("Non-brand clicks", scale(b.nonBrandClicks), r?.nonBrandClicks)}
      ${row("Brand impressions", scale(b.brandImpressions), r?.brandImpressions)}
      ${row("Brand clicks", scale(b.brandClicks), r?.brandClicks)}
    </table>
    ${r?.topNonBrand?.length ? `<p class="hint">Top non-brand searches: ${r.topNonBrand.slice(0, 5).map((q) => `${escapeHtml(q.query)} (${q.impressions} impr, pos ${q.position})`).join(" · ")}</p>` : ""}
  </div>`;
}

function renderPlan() {
  const byId = Object.fromEntries((window.__articles || []).map((a) => [a.id, a]));
  const next = plan.next;
  const g = gsc;
  $("#gscBox").innerHTML = `
    <span>Search Console${g.site ? ` · ${escapeHtml(g.site)}` : ""}:
      ${g.error ? `<span class="err">${escapeHtml(g.error)}</span>` : g.updatedAt ? `updated ${timeAgo(g.updatedAt)}, ${Object.keys(g.pages).length} page(s)` : "not checked yet"}</span>
    <button class="ghost small" id="gscRefresh">Refresh from Google</button>
    ${reportHtml(g)}`;
  const head = next
    ? `<div class="plan-next">Next up: <strong>${escapeHtml(next.keyword)}</strong> (${escapeHtml(next.cluster)}) <button class="small" data-write="${escapeHtml(next.keyword)}" data-target="${escapeHtml(next.target || "")}" data-type="${next.type}">Write it</button></div>`
    : `<div class="plan-next">Every active keyword is covered. Add more to content-plan.json.</div>`;
  $("#planBody").innerHTML =
    head +
    plan.clusters
      .map((c) => {
        const active = c.status === "active";
        // 90-day check from the audit: covered pages that have had 90+ days and no impressions.
        const pages = c.keywords.map((k) => k.coveredBy && byId[k.coveredBy.id]).filter(Boolean);
        const old = pages.filter((a) => {
          const first = a.published.map((p) => p.publishedAt).sort()[0];
          return first && Date.now() - new Date(first).getTime() > 90 * 86_400_000;
        });
        const impressions = pages.reduce((s, a) => s + (gsc.pages[liveUrl(a)]?.impressions90 || 0), 0);
        const gate =
          old.length && Object.keys(gsc.pages).length && impressions === 0
            ? `<div class="gate">No Google impressions after 90 days: pause this cluster and rethink it (audit's stop rule).</div>`
            : pages.length && Object.keys(gsc.pages).length
              ? `<div class="meta">${impressions} Google impressions in 90 days across ${pages.length} article(s)</div>`
              : "";
        return `
        <div class="plan-cluster ${active ? "" : "dim"}">
          <h3>${c.order}. ${escapeHtml(c.name)} ${STATUS_LABEL[c.status] ? `<span class="badge draft">${STATUS_LABEL[c.status]}</span>` : ""}</h3>
          <div class="meta">${[c.intent, c.competition && `competition: ${c.competition}`].filter(Boolean).map(escapeHtml).join(" · ")}${c.note ? `<br>${escapeHtml(c.note)}` : ""}</div>
          ${gate}
          ${c.keywords
            .map(
              (k) => `<div class="plan-kw"><span>${escapeHtml(k.keyword)}</span>${
                k.coveredBy
                  ? `<span class="covered" title="${escapeHtml(k.coveredBy.title)}">✓ ${escapeHtml(k.coveredBy.title.slice(0, 42))}${k.coveredBy.title.length > 42 ? "…" : ""}</span>`
                  : active
                    ? `<button class="ghost" data-write="${escapeHtml(k.keyword)}" data-target="${escapeHtml(k.target || "")}" data-type="${c.type || "educational"}">Write</button>`
                    : ""
              }</div>`
            )
            .join("")}
        </div>`;
      })
      .join("");
}

async function openPlan() {
  await Promise.all([loadPlan(), api("/api/search-console").then((s) => (gsc = s), () => {}), api("/api/articles").then((l) => (window.__articles = l))]);
  renderPlan();
  $("#planModal").classList.remove("hidden");
}

$("#refreshBtn2").addEventListener("click", async () => {
  const url = $("#refreshUrl").value;
  if (!url) return;
  try {
    await api("/api/articles/refresh", { method: "POST", body: JSON.stringify({ url }) });
    toast("Refreshing: researching and rewriting the guide now.", "ok");
    refresh();
  } catch (err) {
    toast(err.message, "err");
  }
});

$("#planBtn").addEventListener("click", openPlan);

// ── change requests ───────────────────────────────────────────────────────
let changeRequests = [];

async function openChangeRequests() {
  try {
    changeRequests = await api("/api/change-requests");
  } catch (err) {
    return toast(err.message, "err");
  }
  $("#crBody").innerHTML = changeRequests.length
    ? changeRequests
        .map(
          (cr, i) => `<div class="card cr-card">
        <div class="row1"><h3>${escapeHtml(cr.title)}</h3><button class="ghost small" data-cr-copy="${i}">Copy markdown</button></div>
        <div class="meta">${escapeHtml(cr.file)}</div>
        <div class="cr-doc">${cr.html}</div>
      </div>`
        )
        .join("")
    : `<p class="muted">No change requests yet.</p>`;
  $("#crModal").classList.remove("hidden");
}

$("#crBtn").addEventListener("click", openChangeRequests);
$("#closeCr").addEventListener("click", () => $("#crModal").classList.add("hidden"));
$("#crModal").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.id === "crModal") return $("#crModal").classList.add("hidden");
  if (t.dataset.crCopy) {
    await navigator.clipboard.writeText(changeRequests[Number(t.dataset.crCopy)].markdown);
    toast("Copied ✓", "ok");
  }
});
$("#closePlan").addEventListener("click", () => $("#planModal").classList.add("hidden"));
$("#planModal").addEventListener("click", async (e) => {
  const t = e.target;
  if (t.id === "planModal") return $("#planModal").classList.add("hidden");
  if (t.id === "gscRefresh") {
    t.disabled = true;
    t.textContent = "Checking…";
    gsc = await api("/api/search-console/refresh", { method: "POST" }).catch((err) => ({ ...gsc, error: err.message }));
    renderPlan();
    refresh();
    return;
  }
  if (t.dataset.write) {
    // Fill the form so the keyword and link target can be reviewed before writing.
    $("#type").value = t.dataset.type || "educational";
    $("#type").dispatchEvent(new Event("change"));
    $("#title").value = "";
    $("#topic").value = t.dataset.write;
    $("#keywords").value = t.dataset.write;
    pendingLinkTarget = t.dataset.target || null;
    if (pendingLinkTarget) $("#destination").value = pendingLinkTarget;
    $("#planModal").classList.add("hidden");
    $("#genBtn").focus();
    toast("Filled in from the plan. Check it and click Generate.", "ok");
  }
});

$("#genForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = $("#title").value.trim();
  const topic = $("#topic").value.trim();
  const keywords = $("#keywords").value.trim();
  if (!title && !topic && !keywords) {
    return toast("Enter a title, a topic, or a keyword.", "err");
  }
  // Two articles on the same topic compete with each other in Google, so check first.
  // A support article exists to point at a guide, so it needs a target.
  if ($("#type").value === "support" && !$("#destination").value) {
    return toast("Pick the /learn guide this support article should send readers to (Backlink target).", "err");
  }
  if ($("#type").value !== "tool-page") try {
    const similar = await api("/api/articles/similar", { method: "POST", body: JSON.stringify({ title, topic, keywords }) });
    if (similar.length) {
      const list = similar.map((s) => `• ${s.title} (${s.status})`).join("\n");
      if (!confirm(`You already have an article on this topic:\n\n${list}\n\nA second one would compete with it in Google. Write it anyway?`)) return;
    }
  } catch { /* the check is advisory */ }
  const btn = $("#genBtn");
  btn.disabled = true;
  btn.textContent = "Starting…";
  try {
    await api("/api/articles/generate", {
      method: "POST",
      body: JSON.stringify({
        type: $("#type").value,
        title,
        topic,
        keywords,
        audience: $("#audience").value,
        lengthWords: $("#lengthWords").value,
        linkTarget: $("#destination").value || pendingLinkTarget || undefined,
      }),
    });
    $("#title").value = "";
    $("#topic").value = "";
    $("#keywords").value = "";
    pendingLinkTarget = null;
    toast("Generating — the agent is writing now.", "ok");
    refresh();
  } catch (err) {
    toast(err.message, "err");
  } finally {
    btn.disabled = false;
    btn.textContent = "Generate article";
  }
});

$("#articleList").addEventListener("click", async (e) => {
  const t = e.target;
  try {
    if (t.dataset.edit) return openEditor(t.dataset.edit);
    if (t.dataset.learn) {
      t.disabled = true;
      t.textContent = "Building & pushing…";
      toast("Sending to /learn: writing the page, building the site, opening the merge request (about 30 seconds).");
      try {
        const r = await api(`/api/articles/${t.dataset.learn}/publish`, { method: "POST", body: JSON.stringify({ target: "learn" }) });
        const ref = (r.published || []).find((p) => p.target === "learn")?.reference || "";
        toast(ref.includes("merge_requests/") ? "Merge request opened for the team ✓" : "Branch pushed ✓ (see the card for the merge request link)", "ok");
      } finally {
        refresh();
      }
      return;
    }
    if (t.dataset.unschedule) {
      e.preventDefault();
      await api(`/api/articles/${t.dataset.unschedule}/scheduled/${t.dataset.target}`, { method: "DELETE" });
      toast("Scheduled copy cancelled.");
      return refresh();
    }
    if (t.dataset.del) {
      if (!confirm("Delete this article?")) return;
      await api(`/api/articles/${t.dataset.del}`, { method: "DELETE" });
      toast("Deleted.");
      return refresh();
    }
    if (t.dataset.retry) {
      await api(`/api/articles/${t.dataset.retry}/retry`, { method: "POST" });
      toast("Retrying…", "ok");
      return refresh();
    }
    if (t.dataset.status) {
      await api(`/api/articles/${t.dataset.id}/status`, {
        method: "POST",
        body: JSON.stringify({ status: t.dataset.status }),
      });
      return refresh();
    }
  } catch (err) {
    toast(err.message, "err");
  }
});

$("#seoReport").addEventListener("click", async (e) => {
  if (e.target.id === "seoRerun") return rerunSeo();
  if (e.target.id === "seoCopySchema") {
    await navigator.clipboard.writeText($("#seoSchema").value);
    toast("Schema copied ✓", "ok");
  }
});

$("#articleList").addEventListener("change", async (e) => {
  const sel = e.target;
  if (!sel.dataset.pub || !sel.value) return;
  const id = sel.dataset.pub;
  const target = sel.value;
  sel.value = "";
  if (MENU_MANUAL.includes(target)) {
    await openEditor(id);
    switchTab("manual");
    $("#manPlatform").value = target;
    updateManualLink();
    return;
  }
  const name = publishers.find((p) => p.id === target)?.name || target;
  toast(`Publishing to ${name}…`);
  try {
    const r = await api(`/api/articles/${id}/publish`, { method: "POST", body: JSON.stringify({ target }) });
    if (r.scheduledFor) {
      const when = new Date(r.scheduledFor).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
      toast(`Scheduled for ${when}, after the original has been live a few days ✓`, "ok");
    } else toast("Published ✓", "ok");
    refresh();
  } catch (err) {
    toast(err.message, "err");
  }
});

$("#userList").addEventListener("click", async (e) => {
  const t = e.target;
  try {
    if (t.dataset.approve) {
      await api(`/api/admin/users/${t.dataset.approve}/approve`, { method: "POST" });
      toast("Approved ✓", "ok");
      return renderUsers();
    }
    if (t.dataset.revoke) {
      if (!confirm("Revoke this user's access?")) return;
      await api(`/api/admin/users/${t.dataset.revoke}/revoke`, { method: "POST" });
      toast("Revoked.");
      return renderUsers();
    }
  } catch (err) {
    toast(err.message, "err");
  }
});

$$(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));
$("#closeModal").addEventListener("click", () => $("#modal").classList.add("hidden"));
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") $("#modal").classList.add("hidden"); });
$("#closeAdmin").addEventListener("click", () => $("#adminModal").classList.add("hidden"));
$("#adminModal").addEventListener("click", (e) => { if (e.target.id === "adminModal") $("#adminModal").classList.add("hidden"); });
$("#adminBtn").addEventListener("click", openAdmin);
$("#autopilotBtn").addEventListener("click", openAutopilot);
$("#closeAutopilot").addEventListener("click", () => $("#autopilotModal").classList.add("hidden"));
$("#autopilotModal").addEventListener("click", (e) => { if (e.target.id === "autopilotModal") $("#autopilotModal").classList.add("hidden"); });
$("#apSave").addEventListener("click", saveAutopilot);
$("#apRunNow").addEventListener("click", autopilotRunNow);
$("#saveBtn").addEventListener("click", saveEditor);
$("#manPlatform").addEventListener("change", updateManualLink);
$("#manCopy").addEventListener("click", copyFormatted);
$("#manLog").addEventListener("click", logManualPost);
$("#refreshBtn").addEventListener("click", refresh);
$("#logoutBtn").addEventListener("click", async () => {
  await fetch("/auth/logout", { method: "POST" });
  location.reload();
});

// ── init ───────────────────────────────────────────────────────────────────
// Coming back from a one-time platform sign-in (Blogger, Tumblr…): show how it went, then tidy the URL.
function showConnectResult() {
  const q = new URLSearchParams(location.search);
  const platform = q.get("platform");
  if (!platform) return;
  if (q.has("connected")) {
    const account = q.get("connected");
    toast(`${platform} connected ✓${account ? ` (${account})` : ""}. You can publish to it now.`, "ok");
  } else if (q.has("connectError")) {
    toast(`${platform}: ${q.get("connectError")}`, "err");
  }
  history.replaceState(null, "", location.pathname);
}

$("#publisherList").addEventListener("click", async (e) => {
  const id = e.target.dataset.disconnect;
  if (!id) return;
  e.preventDefault();
  const name = publishers.find((p) => p.id === id)?.name || id;
  if (!confirm(`Disconnect ${name}? The app will stop being able to post there until you connect again.`)) return;
  try {
    await api(`/api/platforms/${id}/disconnect`, { method: "POST" });
    toast(`${name} disconnected.`);
    loadPublishers();
  } catch (err) {
    toast(err.message, "err");
  }
});

async function init() {
  $("#typeHint").textContent = TYPE_HINTS.educational;
  const ok = await loadSession();
  if (!ok) return;
  await loadPublishers();
  await loadPlan();
  showConnectResult();
  await refresh();
}
init();
