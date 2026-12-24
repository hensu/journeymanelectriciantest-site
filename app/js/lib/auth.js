// Accounts. Sign-in is by Google or Apple ID token, or by email and password, exchanged with the auth
// backend (Supabase Auth) over plain fetch. No SDK and no secrets: every value in this file is a public client identifier.
// The core is pure logic over a Storage-like object and a fetch function, so it runs under Node.
import { t } from "./i18n.js";

export const AUTH = {
  url: "https://fpnzrbvgylfzypxfokoi.supabase.co",
  key: "sb_publishable_akgRj1lKz3DDDUjUr6AnRw_VXayDWDW",
  googleClientId: "1000162125963-eqphv3bkgeajfs6fhda3lqdscbgdpo9e.apps.googleusercontent.com",
  appleServicesId: "com.hensu.journeyman.web",
  appleOnWeb: true,
  welcomeUrl: "https://u5ntvmvgfln73y4e7pal5xzo2a0picri.lambda-url.us-east-1.on.aws/",           // endpoint that sends the welcome email after a first sign-in
};
export const SESSION_KEY = "jmt.session.v1";
const REFRESH_EARLY_S = 90;

export function randomNonce(bytes = 16) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Reads the fragment the auth backend adds when it sends someone back to the app (email confirm and
// password reset links). Returns { type, access_token, refresh_token, expires_in }, or { error }, or null for the app's own routes.
export function parseAuthHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw || raw.startsWith("/")) return null;
  const q = new URLSearchParams(raw);
  if (q.has("error") || q.has("error_description") || q.has("error_code")) return { error: q.get("error_description") || q.get("error") || q.get("error_code") };
  if (!q.get("access_token")) return null;
  return { type: q.get("type") || null, access_token: q.get("access_token"), refresh_token: q.get("refresh_token") || null, expires_in: Number(q.get("expires_in")) || 3600 };
}

// Turns a failed email sign-in, sign-up or reset into plain words. kind lets the page offer a next step.
export function authError(e) {
  const code = (e && e.code) || ""; const msg = (e && e.message) || ""; const status = e && e.status;
  const is = (codes, re) => codes.includes(code) || (!!re && re.test(msg));
  if (is(["invalid_credentials"], /invalid login credentials/i)) return { kind: "wrong", text: t("Wrong email or password.") };
  if (is(["user_already_exists", "email_exists"], /already (been )?registered/i)) return { kind: "exists", text: t("That email already has an account.") };
  if (is(["same_password"], /different from the old password/i)) return { kind: "same", text: t("That is your old password. Pick a new one.") };
  if (is(["weak_password"], /password should be at least/i)) return { kind: "short", text: t("Password is too short. Use at least 8 characters.") };
  if (is(["email_not_confirmed"], /email not confirmed/i)) return { kind: "confirm", text: t("Confirm your email first. Check your inbox for our link.") };
  if (is(["email_provider_disabled"], /logins are disabled/i)) return { kind: "off", text: t("Email sign-in is not on yet. Use Google or Apple.") };
  if (is(["email_address_invalid"], /email address.*invalid|unable to validate email/i)) return { kind: "email", text: t("That email does not look right.") };
  if (status === 429 || /rate_limit/.test(code)) return { kind: "rate", text: t("Too many tries. Wait a minute and try again.") };
  if (e instanceof TypeError) return { kind: "network", text: t("No connection. Check your signal and try again.") };
  return { kind: "other", text: msg || t("Something went wrong. Please try again.") };
}

const redirectQuery = (to) => (to ? `?redirect_to=${encodeURIComponent(to)}` : "");

export class Auth {
  constructor(storage, fetchFn, cfg = AUTH, now = () => Date.now()) {
    this.storage = storage; this.fetch = fetchFn; this.cfg = cfg; this.now = now;
    this.session = null;
    try { this.session = JSON.parse(storage.getItem(SESSION_KEY) || "null"); } catch { this.session = null; }
    if (!this.session || !this.session.refresh_token || !this.session.user) this.session = null;
    this.refreshing = null;
  }
  get signedIn() { return !!this.session; }
  get user() { return this.session ? this.session.user : null; }

  save(body) {
    this.session = {
      access_token: body.access_token, refresh_token: body.refresh_token,
      expires_at: Math.floor(this.now() / 1000) + (body.expires_in || 3600),
      user: { id: body.user.id, email: body.user.email || null, created_at: body.user.created_at || null },
    };
    try { this.storage.setItem(SESSION_KEY, JSON.stringify(this.session)); } catch { /* storage blocked */ }
  }
  clear() { this.session = null; try { this.storage.removeItem(SESSION_KEY); } catch { /* ignore */ } }

  async call(path, body, token, method = "POST") {
    const init = { method, headers: { "Content-Type": "application/json", apikey: this.cfg.key, Authorization: `Bearer ${token || this.cfg.key}` } };
    if (method !== "GET") init.body = JSON.stringify(body || {});
    const r = await this.fetch(this.cfg.url + path, init);
    let data = null; try { data = await r.json(); } catch { data = null; }
    if (!r.ok) {
      const e = new Error((data && (data.msg || data.error_description || data.message)) || t("Request failed ({status})", { status: r.status }));
      e.status = r.status; e.code = (data && data.error_code) || null; throw e;
    }
    return data;
  }

  // provider: "google" | "apple". nonce is the raw value; the provider was given its SHA-256.
  async signInWithIdToken(provider, idToken, nonce) {
    const body = await this.call("/auth/v1/token?grant_type=id_token", { provider, id_token: idToken, nonce });
    this.save(body);
    return this.session;
  }

  async signInWithPassword(email, password) {
    const body = await this.call("/auth/v1/token?grant_type=password", { email, password });
    this.save(body);
    return this.session;
  }

  // Creates the account. The backend normally emails a confirm link that comes back to redirectTo (the app's
  // own address): that returns { needsConfirm: true }. If it hands back a session instead, the user is signed in.
  async signUp(email, password, redirectTo) {
    const body = await this.call("/auth/v1/signup" + redirectQuery(redirectTo), { email, password });
    if (!body || !body.access_token || !body.user) return { needsConfirm: true };
    this.save(body);
    return this.session;
  }

  // Emails a reset link that comes back to redirectTo. The email address travels in the body only.
  async requestPasswordReset(email, redirectTo) {
    await this.call("/auth/v1/recover" + redirectQuery(redirectTo), { email });
  }

  // Sends the "confirm your email" link again for an account that has not been confirmed yet.
  async resendConfirmation(email, redirectTo) {
    await this.call("/auth/v1/resend" + redirectQuery(redirectTo), { type: "signup", email });
  }

  // Sets a new password for the account the access token belongs to. Returns the user.
  async updatePassword(newPassword, accessToken) {
    return this.call("/auth/v1/user", { password: newPassword }, accessToken, "PUT");
  }

  // Signs in with the tokens an email link came back with (what parseAuthHash returned). Looks up the user first,
  // which also proves the token is good.
  async signInWithLink(link) {
    if (!link || !link.access_token || !link.refresh_token) throw new Error("Link is missing its tokens");
    const user = await this.call("/auth/v1/user", null, link.access_token, "GET");
    this.save({ access_token: link.access_token, refresh_token: link.refresh_token, expires_in: link.expires_in, user });
    return this.session;
  }

  // A valid access token, refreshed when close to expiry. Signs out if the refresh token is rejected.
  async token() {
    if (!this.session) return null;
    if (this.session.expires_at - Math.floor(this.now() / 1000) > REFRESH_EARLY_S) return this.session.access_token;
    if (!this.refreshing) {
      this.refreshing = this.call("/auth/v1/token?grant_type=refresh_token", { refresh_token: this.session.refresh_token })
        .then((body) => { this.save(body); }, (e) => { if (e.status === 400 || e.status === 401 || e.status === 403) this.clear(); else throw e; })
        .finally(() => { this.refreshing = null; });
    }
    await this.refreshing;
    return this.session ? this.session.access_token : null;
  }

  async signOut() {
    const t = this.session && this.session.access_token;
    this.clear();
    if (t) { try { await this.call("/auth/v1/logout", {}, t); } catch { /* already signed out locally */ } }
  }

  // Permanently deletes the account on the server, then signs out.
  async deleteAccount() {
    const tok = await this.token();
    if (!tok) throw new Error(t("Not signed in"));
    await this.call("/rest/v1/rpc/delete_own_account", {}, tok);
    this.clear();
  }

  // Asks the backend to send the welcome email. It checks the token and sends at most once per account.
  async welcome() {
    if (!this.cfg.welcomeUrl) return;
    const t = await this.token(); if (!t) return;
    try { await this.fetch(this.cfg.welcomeUrl, { method: "POST", headers: { Authorization: `Bearer ${t}` } }); } catch { /* not critical */ }
  }
}
