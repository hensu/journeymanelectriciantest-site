// Paid access. The billing backend is the source of truth and is shared with the iPhone app, so a
// purchase made on either one unlocks both. Pure logic over Storage, fetch and a clock, so it runs under Node.

export const BILLING = {
  url: "https://by3yun6p2a44wloyoert7c3wf40haqkz.lambda-url.us-east-1.on.aws",
  // Stripe Payment Links. While any of these is empty the paywall is off and everything is free.
  plans: [
    { id: "pass", name: "3-month Exam Pass", price: "$29.99", note: "One payment. Full access for 90 days. Does not renew.", best: true, url: "https://buy.stripe.com/9B628q6Ym4GNgCxgKd53O00" },
    { id: "monthly", name: "Monthly", price: "$14.99 / month", note: "Renews every month. Cancel any time.", url: "https://buy.stripe.com/cNi00ieqO7SZcmh9hL53O02" },
    { id: "lifetime", name: "Lifetime", price: "$59.99", note: "One payment. Full access for good.", url: "https://buy.stripe.com/7sY14m2I61uB9a5fG953O01" },
  ],
  portalUrl: "https://billing.stripe.com/p/login/9B628q6Ym4GNgCxgKd53O00",          // Stripe customer portal, for cancelling a monthly plan bought on the web
};
export const FREE_DAILY = 20;      // practice questions a day on the free plan
export const FREE_MOCKS = 1;       // mock exams per state on the free plan
export const ACCESS_KEY = "jmt.access.v1";

export const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export class Access {
  constructor(storage, auth, fetchFn, cfg = BILLING, now = () => Date.now()) {
    this.storage = storage; this.auth = auth; this.fetch = fetchFn; this.cfg = cfg; this.now = now;
    try { this.cache = JSON.parse(storage.getItem(ACCESS_KEY) || "null"); } catch { this.cache = null; }
  }
  // The paywall only applies once every plan can actually be bought.
  get enforced() { return this.cfg.plans.every((p) => p.url); }
  get info() {
    const c = this.cache; const u = this.auth.user;
    if (!c || !u || c.uid !== u.id || !c.active) return { active: false, plan: null, expires_at: null };
    if (c.expires_at != null && c.expires_at * 1000 <= this.now()) return { active: false, plan: null, expires_at: null };
    return { active: true, plan: c.plan, expires_at: c.expires_at };
  }
  get paid() { return this.info.active; }
  get unlimited() { return !this.enforced || this.paid; }

  questionsLeft(store) { return this.unlimited ? Infinity : Math.max(0, FREE_DAILY - store.answeredOn(dayKey(this.now()))); }
  canAnswer(store) { return this.questionsLeft(store) > 0; }
  canMock(index) { return this.unlimited || index < FREE_MOCKS; }

  // Asks the backend what this account has paid for. Keeps the last known answer if the request fails.
  async refresh() {
    const u = this.auth.user; if (!u) return this.info;
    try {
      const t = await this.auth.token(); if (!t) return this.info;
      const r = await this.fetch(this.cfg.url + "/entitlement", { headers: { Authorization: `Bearer ${t}` } });
      if (!r.ok) return this.info;
      const d = await r.json();
      this.cache = { uid: u.id, active: !!d.active, plan: d.plan || null, expires_at: d.expires_at ?? null, at: this.now() };
      try { this.storage.setItem(ACCESS_KEY, JSON.stringify(this.cache)); } catch { /* storage blocked */ }
    } catch { /* offline: keep what we had */ }
    return this.info;
  }
  checkoutUrl(plan) { const u = this.auth.user; return plan.url && u ? `${plan.url}?client_reference_id=${encodeURIComponent(u.id)}` : null; }
}
