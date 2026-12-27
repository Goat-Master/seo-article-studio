import type { Article } from "../types.js";

export interface PublishResult {
  url?: string;
  reference?: string; // remote id, or local file path
}

/** How the platform is described in the tracking sheet. */
export interface PlatformMeta {
  site: string; // name as it appears in the sheet's "Platform / Website" column
  homepage?: string;
  category?: string;
  cost?: string; // "Free / Paid"
  contact?: string; // "Contact Method"
  newPostUrl?: string; // where to write a new post by hand, if the site has a direct link
}

export interface Publisher {
  id: string;
  name: string;
  /**
   * "api": the agent can post here once configured (or will, once the integration is built).
   * "manual": no public posting API; the team posts by hand. Listed for reference only.
   */
  kind?: "api" | "manual";
  meta?: PlatformMeta;
  /**
   * Platforms connected with a one-time sign-in from the dashboard (OAuth). The app
   * serves /auth/<id>/connect and /auth/<id>/callback for them.
   */
  oauth?: {
    /** Client ID/secret (and any other settings) are present in .env. */
    ready(): boolean;
    /** The sign-in has been completed and its tokens are stored. */
    connected(): boolean;
    authUrl(redirectUri: string, state: string): string;
    /** Exchange the callback code for tokens; returns the connected account/blog name. */
    complete(code: string, redirectUri: string): Promise<{ account?: string }>;
    disconnect(): void;
  };
  /** Whether the required credentials/config are present. */
  isConfigured(): boolean;
  /** A one-line hint shown in the UI when not configured. */
  configHint: string;
  publish(article: Article, opts?: PublishOptions): Promise<PublishResult>;
}

export interface PublishOptions {
  /** Live URL of the original copy (PRIMARY_PUBLISHER), for platforms that accept a canonical link. */
  canonicalUrl?: string;
}
