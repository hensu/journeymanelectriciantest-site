import { Store } from "./lib/store.js";
import { Auth, parseAuthHash } from "./lib/auth.js";
import { signin, reset } from "./views/signin.js";
import { Access } from "./lib/access.js";
import { upgrade } from "./views/upgrade.js";
import { loadStates } from "./data.js";
import { h, icon } from "./dom.js";
import { track, screen, setUser } from "./lib/analytics.js";
import { home, onboarding, settings, progress } from "./views/main.js";
import { practiceHub, topicQuiz, drillQuiz, lawHome, lawQuiz, calcHome, calcQuiz, flashcards, mistakesQuiz, bookmarksHome, bookmarksQuiz } from "./views/practice.js";
import { mockHome, mockRun, mockResult } from "./views/mock.js";

const view = document.getElementById("view");
const tabs = document.getElementById("tabs");

// [pattern, view, active tab (null hides the tab bar), name sent to analytics]
const ROUTES = [
  [/^\/signin$/, signin, null, "signin"],
  [/^\/reset$/, reset, null, "reset"],
  [/^\/upgrade(?:\/(\w+))?$/, upgrade, null, "upgrade"],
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
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
};
const TABS = [["home", "#/", "Study"], ["mock", "#/mock", "Mock exams"], ["progress", "#/progress", "Progress"], ["settings", "#/settings", "Settings"]];

// One nav element: a bottom tab bar on phones, a top bar (logo, tabs, state pill) on wide screens.
function renderTabs(active) {
  document.body.classList.toggle("no-tabs", !active);
  tabs.hidden = !active;
  const cfg = ctx.cfg;
  tabs.replaceChildren(h("div", { class: "tabs-in" },
    h("a", { class: "navbrand", href: "#/" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, "Journeyman")),
    h("ul", null, TABS.map(([id, href, label]) =>
      h("li", null, h("a", { href, "aria-current": id === active ? "page" : null }, icon(ICONS[id], ""), label)))),
    cfg ? h("a", { class: "statepill", href: "#/onboarding", "aria-label": `${cfg.state_name}, ${cfg.nec_edition} code. Change state` }, `${cfg.state_name} · ${cfg.nec_edition} code`) : null));
}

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
};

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
  if (!ctx.auth.signedIn && path !== "/signin" && !resetting) { location.replace("#/signin"); return; }
  if (ctx.auth.signedIn && !ctx.cfg && !path.startsWith("/onboarding") && path !== "/signin" && !resetting) { location.replace("#/onboarding"); return; }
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
    node = h("div", null, h("h1", null, "Something went wrong"), h("p", { class: "muted" }, String(e.message || e)),
      h("p", null, h("a", { class: "btn", href: "#/" }, "Back to Home")));
  }
  if (mine !== token) return; // a newer navigation won
  view.replaceChildren(node);
  document.body.classList.toggle("full", fn === signin || fn === reset);
  renderTabs(tab);
  window.scrollTo(0, 0);
  if (ctx.auth.signedIn) setUser({ state: ctx.store.state || "none", plan: ctx.access.info.plan || "free" });
  screen(name);
}

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
  if (ctx.keys) ctx.keys(e);
});
window.addEventListener("hashchange", route);

loadStates().then((states) => { ctx.states = states; if (!states[ctx.store.state]) ctx.store.data.state = null; route(); if (ctx.auth.signedIn) syncAccess(); })
  .catch((e) => { view.replaceChildren(h("p", { class: "loading" }, `Could not load the app data. ${e.message}`)); });
