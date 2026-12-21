// Accounts. Sign-in is by Google or Apple ID token, exchanged with the auth backend (Supabase Auth)
// over plain fetch. No SDK and no secrets: every value in this file is a public client identifier.
// The core is pure logic over a Storage-like object and a fetch function, so it runs under Node.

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

  async call(path, body, token) {
    const r = await this.fetch(this.cfg.url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: this.cfg.key, Authorization: `Bearer ${token || this.cfg.key}` },
      body: JSON.stringify(body || {}),
    });
    let data = null; try { data = await r.json(); } catch { data = null; }
    if (!r.ok) { const e = new Error((data && (data.msg || data.error_description || data.message)) || `Request failed (${r.status})`); e.status = r.status; throw e; }
    return data;
  }

  // provider: "google" | "apple". nonce is the raw value; the provider was given its SHA-256.
  async signInWithIdToken(provider, idToken, nonce) {
    const body = await this.call("/auth/v1/token?grant_type=id_token", { provider, id_token: idToken, nonce });
    this.save(body);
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
    const t = await this.token();
    if (!t) throw new Error("Not signed in");
    await this.call("/rest/v1/rpc/delete_own_account", {}, t);
    this.clear();
  }

  // Asks the backend to send the welcome email. It checks the token and sends at most once per account.
  async welcome() {
    if (!this.cfg.welcomeUrl) return;
    const t = await this.token(); if (!t) return;
    try { await this.fetch(this.cfg.welcomeUrl, { method: "POST", headers: { Authorization: `Bearer ${t}` } }); } catch { /* not critical */ }
  }
}
