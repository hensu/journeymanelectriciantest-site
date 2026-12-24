// Plans screen, and the "you've hit today's limit" card used inside quizzes.
import { h, back } from "../dom.js";
import { FREE_DAILY, FREE_MOCKS } from "../lib/access.js";
import { track } from "../lib/analytics.js";
import { t, currentLang } from "../lib/i18n.js";

export function planLabel(info) {
  if (!info.active) return t("Free plan");
  if (info.plan === "lifetime") return t("Lifetime access");
  const date = info.expires_at ? new Date(info.expires_at * 1000).toLocaleDateString(currentLang()) : null;
  if (info.plan === "pass") return date ? t("Exam Pass, through {date}", { date }) : t("Exam Pass");
  return date ? t("Monthly plan, through {date}", { date }) : t("Monthly plan");
}

export function limitCard(text) {
  return h("div", { class: "card" }, h("h3", null, t("That's today's free practice")), h("p", { class: "muted" }, text),
    h("div", { class: "btns" }, h("a", { class: "btn primary", href: "#/upgrade/limit" }, t("See plans")), h("a", { class: "btn", href: "#/" }, t("Home"))));
}

// source says where the person came from (limit, home, mock, settings, post_signup). It goes to analytics, and
// post_signup (offered once after sign-up, see app.js) adds a t("Continue with free") button.
export async function upgrade(ctx, source) {
  const ac = ctx.access;
  const returning = new URLSearchParams(location.search).has("paid");
  const status = h("p", { class: "note", role: "status", hidden: true });
  const bought = () => { track("purchase_completed", { plan: ac.info.plan }); history.replaceState(null, "", location.pathname + location.hash); };
  if (returning && ac.paid) bought();   // the payment was already confirmed when the page loaded
  else if (returning) {
    // Stripe sends the buyer back here; the payment reaches us a few seconds later.
    status.hidden = false; status.textContent = t("Thanks. Confirming your payment…");
    let tries = 0, stop = false;
    ctx.cleanup = () => { stop = true; };
    (async function poll() {
      await ac.refresh();
      if (stop) return;
      if (ac.paid) { bought(); ctx.rerender(); return; }
      if (++tries < 15) setTimeout(poll, 2000);
      else status.textContent = t("We haven't seen the payment yet. It can take a minute; reload this page shortly. If it still isn't here, email coach@journeymanelectriciantest.com.");
    })();
  }
  const info = ac.info;
  if (!info.active && !returning) track("paywall_shown", { source: source || "direct" });
  const soft = source === "post_signup" && !info.active;
  const free = () => track("soft_paywall_dismissed");
  const home = back("#/", t("Study")); if (soft) home.addEventListener("click", free);
  return h("div", { class: "narrow" }, home, h("h1", null, info.active ? t("You have full access") : t("Unlock full access")),
    status,
    info.active ? h("div", { class: "card" }, h("p", null, planLabel(info)), h("p", { class: "small muted" }, t("Sign in with the same account on the iPhone app to use it there too.")))
      : h("p", { class: "muted" }, t("Free includes {daily} practice questions a day and practice exam {mocks} for your state. A plan removes the daily limit and opens every practice exam.", { daily: FREE_DAILY, mocks: FREE_MOCKS })),
    info.plan === "lifetime" ? null : h("ul", { class: "list plans" }, ac.cfg.plans.filter((p) => !(info.active && p.id === info.plan && p.id === "monthly")).map((p) => {
      const url = ac.checkoutUrl(p);
      return h("li", null, h(url ? "a" : "div", { class: "row link", href: url, onclick: url ? () => { track("plan_tapped", { plan: p.id }); track("checkout_started", { plan: p.id }); } : null },
        h("span", { class: "grow" }, h("span", { class: "title" }, t(p.name), p.best && !info.active ? h("span", { class: "tag pass", style: "margin-left:8px" }, t("Most popular")) : null),
          h("span", { class: "sub" }, t(p.note))),
        h("span", { class: "side num" }, url ? t(p.price) : t("Soon"))));
    })),
    soft ? h("div", { class: "btns" }, h("a", { class: "btn block", href: "#/", onclick: free }, t("Continue with free"))) : null,
    h("p", { class: "small muted" }, t("Payment is handled by Stripe. One account works on the website and the iPhone app. "),
      h("a", { href: "/terms/" }, t("Terms")), " · ", h("a", { href: "/privacy/" }, t("Privacy"))));
}
