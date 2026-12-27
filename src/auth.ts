import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { db } from "./db.js";
import type { User } from "./types.js";

const SESSION_SECRET = process.env.SESSION_SECRET || "dev-insecure-secret-change-me";

function csv(v: string | undefined): string[] {
  return (v || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}

const ADMIN_EMAILS = csv(process.env.ADMIN_EMAILS);

// ── password hashing (scrypt, no deps) ───────────────────────────────────────
function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}
function verifyPassword(pw: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "base64");
  const expected = Buffer.from(parts[2], "base64");
  const actual = scryptSync(pw, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function isValidEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

// ── OAuth providers ─────────────────────────────────────────────────────────
interface Profile {
  id: string; // provider-prefixed, e.g. "google:12345"
  username: string; // handle or email
  name?: string;
  avatarUrl?: string;
  adminMatch: string; // lowercased handle/email to match against the admin list
}

interface OAuthProvider {
  id: string;
  name: string; // display name for the button
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string;
  adminList: string[];
  extraAuthParams?: Record<string, string>;
  fetchProfile(accessToken: string): Promise<Profile>;
}

const GOOGLE: OAuthProvider = {
  id: "google",
  name: "Google",
  clientId: process.env.GOOGLE_CLIENT_ID || "",
  clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  scopes: "openid email profile",
  adminList: csv(process.env.ADMIN_EMAILS),
  extraAuthParams: { access_type: "online", prompt: "select_account" },
  async fetchProfile(accessToken) {
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error(`Google userinfo failed (${res.status})`);
    const j = (await res.json()) as {
      sub: string; email?: string; name?: string; picture?: string;
    };
    const email = j.email || j.sub;
    return {
      id: `google:${j.sub}`,
      username: email,
      name: j.name,
      avatarUrl: j.picture,
      adminMatch: email.toLowerCase(),
    };
  },
};

const X: OAuthProvider = {
  id: "x",
  name: "X",
  clientId: process.env.X_CLIENT_ID || "",
  clientSecret: process.env.X_CLIENT_SECRET || "",
  authorizeUrl: "https://twitter.com/i/oauth2/authorize",
  tokenUrl: "https://api.twitter.com/2/oauth2/token",
  scopes: "tweet.read users.read",
  adminList: csv(process.env.ADMIN_X_HANDLES).map((h) => h.replace(/^@/, "")),
  async fetchProfile(accessToken) {
    const res = await fetch(
      "https://api.twitter.com/2/users/me?user.fields=profile_image_url,name,username",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) throw new Error(`X user fetch failed (${res.status})`);
    const j = (await res.json()) as {
      data: { id: string; username: string; name?: string; profile_image_url?: string };
    };
    return {
      id: `x:${j.data.id}`,
      username: j.data.username,
      name: j.data.name,
      avatarUrl: j.data.profile_image_url,
      adminMatch: j.data.username.toLowerCase(),
    };
  },
};

const PROVIDERS: Record<string, OAuthProvider> = { google: GOOGLE, x: X };

function isConfigured(p: OAuthProvider): boolean {
  return Boolean(p.clientId && p.clientSecret);
}

/** Providers that have credentials set — used by the sign-in screen. */
export function configuredProviders(): { id: string; name: string }[] {
  return Object.values(PROVIDERS)
    .filter(isConfigured)
    .map((p) => ({ id: p.id, name: p.name }));
}

function callbackUrl(providerId: string, req: Request): string {
  const base = process.env.BASE_URL || `${req.protocol}://${req.get("host")}`;
  return `${base.replace(/\/$/, "")}/auth/callback/${providerId}`;
}

// ── user store ──────────────────────────────────────────────────────────────
function rowToUser(r: any): User {
  return {
    id: r.id,
    username: r.username,
    name: r.name ?? undefined,
    avatarUrl: r.avatar_url ?? undefined,
    status: r.status,
    isAdmin: Boolean(r.is_admin),
    createdAt: r.created_at,
    approvedAt: r.approved_at ?? undefined,
  };
}

export const users = {
  get(id: string): User | undefined {
    const r = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    return r ? rowToUser(r) : undefined;
  },
  list(): User[] {
    return db.prepare("SELECT * FROM users ORDER BY created_at DESC").all().map(rowToUser);
  },
  upsertFromProfile(profile: Profile, isAdminMatch: boolean): User {
    const existing = this.get(profile.id);
    const now = new Date().toISOString();
    if (!existing) {
      const status = isAdminMatch ? "approved" : "pending";
      db.prepare(
        `INSERT INTO users (id, username, name, avatar_url, status, is_admin, created_at, approved_at)
         VALUES (?,?,?,?,?,?,?,?)`
      ).run(
        profile.id, profile.username, profile.name ?? null, profile.avatarUrl ?? null,
        status, isAdminMatch ? 1 : 0, now, isAdminMatch ? now : null
      );
      return this.get(profile.id)!;
    }
    const promote = isAdminMatch && existing.status !== "approved";
    db.prepare(
      `UPDATE users SET username = ?, name = ?, avatar_url = ?, is_admin = ?, status = ?, approved_at = ?
       WHERE id = ?`
    ).run(
      profile.username, profile.name ?? null, profile.avatarUrl ?? null,
      isAdminMatch || existing.isAdmin ? 1 : 0,
      promote ? "approved" : existing.status,
      promote ? now : existing.approvedAt ?? null,
      profile.id
    );
    return this.get(profile.id)!;
  },
  setStatus(id: string, status: User["status"]): User | undefined {
    const approvedAt = status === "approved" ? new Date().toISOString() : null;
    db.prepare("UPDATE users SET status = ?, approved_at = ? WHERE id = ?").run(status, approvedAt, id);
    return this.get(id);
  },

  /** Create an email+password account. Auto-admin if the email is in ADMIN_EMAILS. */
  createLocal(email: string, password: string): User {
    const id = `local:${email.toLowerCase()}`;
    if (this.get(id)) throw new Error("An account with this email already exists. Try logging in.");
    const isAdmin = ADMIN_EMAILS.includes(email.toLowerCase());
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, username, name, avatar_url, status, is_admin, password_hash, created_at, approved_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      id, email, null, null, isAdmin ? "approved" : "pending",
      isAdmin ? 1 : 0, hashPassword(password), now, isAdmin ? now : null
    );
    return this.get(id)!;
  },

  /** Verify email+password; throws on any mismatch (no user-enumeration leak). */
  verifyLogin(email: string, password: string): User {
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(`local:${email.toLowerCase()}`) as any;
    if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
      throw new Error("Invalid email or password.");
    }
    return rowToUser(row);
  },
};

// ── PKCE + OAuth flow ───────────────────────────────────────────────────────
function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Begin login: set the state cookie and return the provider's authorize URL. */
export function startLogin(providerId: string, req: Request, res: Response): string {
  const provider = PROVIDERS[providerId];
  if (!provider || !isConfigured(provider)) {
    throw new Error(`Sign-in provider "${providerId}" is not configured.`);
  }
  const redirectUri = callbackUrl(providerId, req);
  const state = randomBytes(16).toString("hex");
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  setOAuthCookie(res, { state, verifier, provider: providerId });
  const params = new URLSearchParams({
    response_type: "code",
    client_id: provider.clientId,
    redirect_uri: redirectUri,
    scope: provider.scopes,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    ...(provider.extraAuthParams || {}),
  });
  return `${provider.authorizeUrl}?${params.toString()}`;
}

/** Complete login: verify state, exchange code, fetch profile, upsert, set session. */
export async function handleCallback(providerId: string, req: Request, res: Response): Promise<User> {
  const provider = PROVIDERS[providerId];
  if (!provider) throw new Error("Unknown provider");
  const { code, state } = req.query as { code?: string; state?: string };
  const saved = readOAuthCookie(req);
  clearOAuthCookie(res);
  if (!code || !state || !saved || saved.state !== state || saved.provider !== providerId) {
    throw new Error("Invalid OAuth state — please try signing in again.");
  }
  const redirectUri = callbackUrl(providerId, req);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: saved.verifier,
    client_id: provider.clientId,
    client_secret: provider.clientSecret,
  });
  const tokenRes = await fetch(provider.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!tokenRes.ok) {
    throw new Error(`Token exchange failed (${tokenRes.status}): ${(await tokenRes.text()).slice(0, 200)}`);
  }
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) throw new Error("No access_token returned");

  const profile = await provider.fetchProfile(token.access_token);
  const isAdmin = provider.adminList.includes(profile.adminMatch);
  const user = users.upsertFromProfile(profile, isAdmin);
  setSession(res, user.id);
  return user;
}

// ── cookies / sessions ──────────────────────────────────────────────────────
function sign(value: string): string {
  const mac = createHmac("sha256", SESSION_SECRET).update(value).digest();
  return `${value}.${b64url(mac)}`;
}
function unsign(signed: string): string | null {
  const dot = signed.lastIndexOf(".");
  if (dot < 0) return null;
  const value = signed.slice(0, dot);
  const a = Buffer.from(signed);
  const b = Buffer.from(sign(value));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return value;
}
function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function serializeCookie(name: string, value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production";
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "SameSite=Lax", "HttpOnly"];
  if (secure) parts.push("Secure");
  parts.push(`Max-Age=${maxAge}`);
  return parts.join("; ");
}

const SID = "sid";
const OAUTH = "oauth";

export function setSession(res: Response, userId: string): void {
  res.append("Set-Cookie", serializeCookie(SID, sign(userId), 60 * 60 * 24 * 30));
}
export function clearSession(res: Response): void {
  res.append("Set-Cookie", serializeCookie(SID, "", 0));
}
export function currentUser(req: Request): User | null {
  const raw = parseCookies(req)[SID];
  if (!raw) return null;
  const userId = unsign(raw);
  return userId ? users.get(userId) ?? null : null;
}

interface OAuthState { state: string; verifier: string; provider: string; }
function setOAuthCookie(res: Response, data: OAuthState): void {
  const payload = b64url(Buffer.from(JSON.stringify(data)));
  res.append("Set-Cookie", serializeCookie(OAUTH, sign(payload), 600));
}
function readOAuthCookie(req: Request): OAuthState | null {
  const raw = parseCookies(req)[OAUTH];
  if (!raw) return null;
  const payload = unsign(raw);
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
  } catch {
    return null;
  }
}
function clearOAuthCookie(res: Response): void {
  res.append("Set-Cookie", serializeCookie(OAUTH, "", 0));
}

// ── middleware ──────────────────────────────────────────────────────────────
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = currentUser(req);
  if (!user) {
    res.status(401).json({ error: "Not signed in", code: "unauthenticated" });
    return;
  }
  if (user.status !== "approved") {
    res.status(403).json({ error: "Your access is pending approval", code: user.status });
    return;
  }
  req.user = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  next();
}
