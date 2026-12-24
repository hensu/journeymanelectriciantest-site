import { Store } from "./lib/store.js";
import { Auth, parseAuthHash } from "./lib/auth.js";
import { signin, reset } from "./views/signin.js";
import { start } from "./views/start.js";
import { softPaywallDue } from "./lib/plan.js";
import { Access } from "./lib/access.js";
import { upgrade, planLabel } from "./views/upgrade.js";
import { loadStates, loadLabels } from "./data.js";
import { t, setLang, saveLang, preferredLang, currentLang } from "./lib/i18n.js";
import { h, icon } from "./dom.js";
import { track, screen, setUser } from "./lib/analytics.js";
import { home, onboarding, settings, progress } from "./views/main.js";
import { practiceHub, topicQuiz, drillQuiz, lawHome, lawQuiz, calcHome, calcQuiz, flashcards, mistakesQuiz, bookmarksHome, bookmarksQuiz } from "./views/practice.js";
import { mockHome, mockRun, mockResult } from "./views/mock.js";

const view = document.getElementById("view");
const tabs = document.getElementById("tabs");

// [pattern, view, active tab (null hides the tab bar), name sent to analytics]
const ROUTES = [
  [/^\/start$/, start, null, "start"],
  [/^\/signin(?:\/(create))?$/, signin, null, "signin"],
  [/^\/reset$/, reset, null, "reset"],
  [/^\/upgrade(?:\/(\w+))?$/, upgrade, "settings", "upgrade"],
  [/^\/$/, home, "home", "study"],
  [/^\/onboarding(?:\/([A-Z]{2}))?$/, onboarding, null, "onboarding"],
  [/^\/practice$/, practiceHub, "home", "practice"],
  [/^\/practice\/topic\/(\w+)$/, topicQuiz, "home", "practice_quiz"],
  [/^\/drills$/, drillQuiz, "home", "drill"],
  [/^\/flashcards$/, flashcards, "home", "flashcards"],
  [/^\/calc$/, calcHome, "home", "calc"],
  [/^\/calc\/(\w+)\/(\w+)$/, calcQuiz, "home", "calc_quiz"],
  [/^\/law$/, lawHome, "home", "law"],
  [/^\/law\/quiz(?:\/([\w-]+))?$/, lawQuiz, "home", "law_quiz"],
  [/^\/mistakes$/, mistakesQuiz, "home", "mistakes"],
  [/^\/bookmarks$/, bookmarksHome, "home", "bookmarks"],
  [/^\/bookmarks\/quiz$/, bookmarksQuiz, "home", "bookmarks_quiz"],
  [/^\/mock$/, mockHome, "mock", "mock_list"],
  [/^\/mock\/run$/, mockRun, null, "mock_exam"],
  [/^\/mock\/result\/([\w-]+)$/, mockResult, "mock", "mock_result"],
  [/^\/progress$/, progress, "progress", "progress"],
  [/^\/settings$/, settings, "settings", "settings"],
];

const ICONS = {
  home: "M4 11.5 12 4l8 7.5M6.5 10v9.5h11V10",
  mock: "M12 7.5v5l3 2M12 3.5a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  progress: "M5 20V11M12 20V4.5M19 20v-6",
  settings: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0",
};
const TABS = [["home", "#/"], ["mock", "#/mock"], ["progress", "#/progress"], ["settings", "#/settings"]];
const tabLabel = (id) => ({ home: t("Study"), mock: t("Mock exams"), progress: t("Progress"), settings: t("Account") })[id];

// One nav element: a bottom tab bar on phones (the last tab is Account); on wide screens a top bar with the
// logo and tabs on the left and the state pill and account menu on the right.
function accountMenu(active) {
  const email = (ctx.auth.user && ctx.auth.user.email) || "";
  const initial = (email[0] || "?").toUpperCase();
  const paid = ctx.access.paid; const sells = ctx.access.enforced;
  return h("details", { class: "acct" },
    h("summary", { class: active === "settings" ? "on" : null, "aria-label": email ? t("Account, signed in as {email}", { email }) : t("Account") },
      h("span", { class: "avatar", "aria-hidden": "true" }, initial), h("span", { class: "who" }, email || t("Account"))),
    h("div", { class: "acct-menu" },
      h("div", { class: "acct-head" }, h("span", { class: "avatar", "aria-hidden": "true" }, initial),
        h("div", { class: "grow" }, h("b", { class: "who" }, email || t("Signed in")), sells ? h("span", { class: "small muted" }, planLabel(ctx.access.info)) : null)),
      sells && !paid ? h("a", { class: "btn primary block", href: "#/upgrade/settings" }, t("Upgrade")) : null,
      h("div", { class: "acct-links" },
        h("a", { href: "#/settings" }, t("Account and settings")),
        sells && paid ? h("a", { href: "#/upgrade/settings" }, t("Plans")) : null,
        h("button", { type: "button", onclick: async () => { await ctx.auth.signOut(); ctx.go("#/signin"); } }, t("Sign out")))));
}
function renderTabs(active) {
  document.body.classList.toggle("no-tabs", !active);
  tabs.hidden = !active;
  tabs.setAttribute("aria-label", t("Main"));
  const cfg = ctx.cfg;
  tabs.replaceChildren(h("div", { class: "tabs-in" },
    h("a", { class: "navbrand", href: "#/" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, "Journeyman")),
    h("ul", null, TABS.map(([id, href]) =>
      h("li", { class: id === "settings" ? "tab-account" : null }, h("a", { href, "aria-current": id === active ? "page" : null }, icon(ICONS[id], ""), tabLabel(id))))),
    cfg ? h("a", { class: "statepill", href: "#/onboarding", "aria-label": t("{state}, {edition} code. Change state", { state: cfg.state_name, edition: cfg.nec_edition }) },
      t("{state} · {edition} code", { state: cfg.state_name, edition: cfg.nec_edition })) : null,
    ctx.auth.signedIn ? accountMenu(active) : null));
}
document.addEventListener("click", (e) => { const d = document.querySelector(".acct[open]"); if (d && !d.contains(e.target)) d.open = false; });

const ctx = {
  store: new Store(window.localStorage),
  auth: new Auth(window.localStorage, window.fetch.bind(window)),
  states: {},
  access: null,
  recovery: null,  // a password reset link the app was opened with, or { error } for a dead email link
  get cfg() { return this.states[this.store.state] || null; },
  keys: null,      // keyboard handler of the current view
  cleanup: null,   // called when the current view is left
  go(hash) { if (location.hash === hash) route(); else location.hash = hash; },
  rerender() { route(); },
  // Saves the choice as the default, switches every string and the question bank to it, and redraws the screen.
  // Progress, bookmarks and a practice exam in progress are kept: they hold ids, never text.
  async setLanguage(code, place) {
    const changed = code !== currentLang();
    saveLang(window.localStorage, code);
    if (changed) await setLang(code);
    track("language_selected", { language: currentLang(), place });
    if (!changed) return;
    try { await loadData(); } catch (e) { console.error(e); }
    route();
  },
};
// The state configs and the category names of the current language.
async function loadData() {
  const [states] = await Promise.all([loadStates(), loadLabels()]);
  ctx.states = states;
  const skip = document.querySelector("a.skip"); if (skip) skip.textContent = t("Skip to content");
}

ctx.access = new Access(window.localStorage, ctx.auth, window.fetch.bind(window));
const syncAccess = () => { const was = ctx.access.paid; ctx.access.refresh().then(() => { if (ctx.access.paid !== was) route(); }); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx.auth.signedIn) syncAccess(); });

// Email links (confirm, reset) come back with tokens in the fragment. Take them out of the address bar at once.
// A confirm link signs the user in here; a reset link goes to the new-password screen with the tokens kept in memory.
async function emailLink() {
  const link = parseAuthHash(location.hash);
  if (!link) return;
  const show = (hash) => history.replaceState(null, "", location.pathname + location.search + hash);
  if (link.error || link.type === "recovery") { ctx.recovery = link; show("#/reset"); return; }
  show("#/");
  if (link.type !== "signup" && link.type !== "magiclink") return;
  try { await ctx.auth.signInWithLink(link); track("login", { method: "email" }); ctx.auth.welcome(); await ctx.access.refresh(); }
  catch { if (!ctx.auth.signedIn) { ctx.recovery = { error: "expired" }; show("#/reset"); } }
}

let token = 0;
async function route() {
  await emailLink();
  const path = (location.hash || "#/").slice(1) || "/";
  const resetting = path === "/reset" && !!ctx.recovery;
  const signingIn = path === "/signin" || path === "/signin/create";
  // Signing in finishes the pre-sign-up flow. Until then a signed-out visitor starts there, not on the sign-in page.
  if (ctx.auth.signedIn && !ctx.store.onboarded) ctx.store.setOnboarded();
  const fresh = !ctx.auth.signedIn && !ctx.store.onboarded;
  if (!ctx.auth.signedIn && !signingIn && !resetting && !(fresh && path === "/start")) { location.replace(fresh ? "#/start" : "#/signin"); return; }
  if (ctx.auth.signedIn && !ctx.cfg && !path.startsWith("/onboarding") && !signingIn && !resetting) { location.replace("#/onboarding"); return; }
  // Once, on the first signed-in landing on Study: the plans screen, with a way to carry on free.
  if (path === "/" && ctx.cfg && softPaywallDue({ signedIn: ctx.auth.signedIn, enforced: ctx.access.enforced, paid: ctx.access.paid, seen: ctx.store.paywallSeen })) {
    ctx.store.setPaywallSeen(); location.replace("#/upgrade/post_signup"); return;
  }
  const match = ROUTES.map(([re, fn, tab, name]) => [re.exec(path), fn, tab, name]).find(([m]) => m);
  if (!match) { location.replace("#/"); return; }
  const [m, fn, tab, name] = match;
  const mine = ++token;
  if (ctx.cleanup) { try { ctx.cleanup(); } catch { /* ignore */ } }
  ctx.cleanup = null; ctx.keys = null;
  let node;
  try { node = await fn(ctx, ...m.slice(1)); }
  catch (e) {
    console.error(e);
    node = h("div", null, h("h1", null, t("Something went wrong")), h("p", { class: "muted" }, String(e.message || e)),
      h("p", null, h("a", { class: "btn", href: "#/" }, t("Back to Home"))));
  }
  if (mine !== token) return; // a newer navigation won
  view.replaceChildren(node);
  document.body.classList.toggle("full", fn === signin || fn === reset);
  renderTabs(tab);
  window.scrollTo(0, 0);
  if (ctx.auth.signedIn) setUser({ state: ctx.store.state || "none", plan: ctx.access.info.plan || "free", language: currentLang() });
  screen(name);
}

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const el = e.target;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return;
  if (ctx.keys) ctx.keys(e);
});
let ready = false; // the language and the state files are loaded
window.addEventListener("hashchange", () => { if (ready) route(); });

// Language first (the saved choice, else the browser's), then the data in that language, then the first screen.
(async () => {
  await setLang(preferredLang(window.localStorage, navigator.languages || [navigator.language])).catch(() => setLang("en"));
  const loading = view.querySelector(".loading"); if (loading) loading.textContent = t("Loading…");
  try {
    await loadData();
    if (!ctx.states[ctx.store.state]) ctx.store.data.state = null;
    ready = true;
    route(); if (ctx.auth.signedIn) syncAccess();
  } catch (e) { view.replaceChildren(h("p", { class: "loading" }, t("Could not load the app data. {error}", { error: e.message }))); }
})();
