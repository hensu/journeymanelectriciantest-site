// Plans screen, and the "you've hit today's limit" card used inside quizzes.
import { h, back } from "../dom.js";
import { FREE_DAILY, FREE_MOCKS } from "../lib/access.js";
import { track } from "../lib/analytics.js";

export const planLabel = (info) => !info.active ? "Free plan"
  : info.plan === "lifetime" ? "Lifetime access"
  : `${info.plan === "pass" ? "Exam Pass" : "Monthly plan"}${info.expires_at ? `, through ${new Date(info.expires_at * 1000).toLocaleDateString()}` : ""}`;

export function limitCard(text) {
  return h("div", { class: "card" }, h("h3", null, "That's today's free practice"), h("p", { class: "muted" }, text),
    h("div", { class: "btns" }, h("a", { class: "btn primary", href: "#/upgrade/limit" }, "See plans"), h("a", { class: "btn", href: "#/" }, "Home")));
}

// source says where the person came from (limit, home, mock, settings, post_signup). It goes to analytics, and
// post_signup (offered once after sign-up, see app.js) adds a "Continue with free" button.
export async function upgrade(ctx, source) {
  const ac = ctx.access;
  const returning = new URLSearchParams(location.search).has("paid");
  const status = h("p", { class: "note", role: "status", hidden: true });
  const bought = () => { track("purchase_completed", { plan: ac.info.plan }); history.replaceState(null, "", location.pathname + location.hash); };
  if (returning && ac.paid) bought();   // the payment was already confirmed when the page loaded
  else if (returning) {
    // Stripe sends the buyer back here; the payment reaches us a few seconds later.
    status.hidden = false; status.textContent = "Thanks. Confirming your payment…";
    let tries = 0, stop = false;
    ctx.cleanup = () => { stop = true; };
    (async function poll() {
      await ac.refresh();
      if (stop) return;
      if (ac.paid) { bought(); ctx.rerender(); return; }
      if (++tries < 15) setTimeout(poll, 2000);
      else status.textContent = "We haven't seen the payment yet. It can take a minute; reload this page shortly. If it still isn't here, email coach@journeymanelectriciantest.com.";
    })();
  }
  const info = ac.info;
  if (!info.active && !returning) track("paywall_shown", { source: source || "direct" });
  const soft = source === "post_signup" && !info.active;
  const free = () => track("soft_paywall_dismissed");
  const home = back("#/", "Study"); if (soft) home.addEventListener("click", free);
  return h("div", { class: "narrow" }, home, h("h1", null, info.active ? "You have full access" : "Unlock full access"),
    status,
    info.active ? h("div", { class: "card" }, h("p", null, planLabel(info)), h("p", { class: "small muted" }, "Sign in with the same account on the iPhone app to use it there too."))
      : h("p", { class: "muted" }, `Free includes ${FREE_DAILY} practice questions a day and practice exam ${FREE_MOCKS} for your state. A plan removes the daily limit and opens every practice exam.`),
    info.plan === "lifetime" ? null : h("ul", { class: "list plans" }, ac.cfg.plans.filter((p) => !(info.active && p.id === info.plan && p.id === "monthly")).map((p) => {
      const url = ac.checkoutUrl(p);
      return h("li", null, h(url ? "a" : "div", { class: "row link", href: url, onclick: url ? () => { track("plan_tapped", { plan: p.id }); track("checkout_started", { plan: p.id }); } : null },
        h("span", { class: "grow" }, h("span", { class: "title" }, p.name, p.best && !info.active ? h("span", { class: "tag pass", style: "margin-left:8px" }, "Most popular") : null),
          h("span", { class: "sub" }, p.note)),
        h("span", { class: "side num" }, url ? p.price : "Soon")));
    })),
    soft ? h("div", { class: "btns" }, h("a", { class: "btn block", href: "#/", onclick: free }, "Continue with free")) : null,
    h("p", { class: "small muted" }, "Payment is handled by Stripe. One account works on the website and the iPhone app. ",
      h("a", { href: "/terms/" }, "Terms"), " · ", h("a", { href: "/privacy/" }, "Privacy")));
}
