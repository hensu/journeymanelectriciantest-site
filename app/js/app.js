import { Store } from "./lib/store.js";
import { Auth } from "./lib/auth.js";
import { signin } from "./views/signin.js";
import { Access } from "./lib/access.js";
import { upgrade } from "./views/upgrade.js";
import { loadStates } from "./data.js";
import { h } from "./dom.js";
import { home, onboarding, settings, progress } from "./views/main.js";
import { practiceHub, topicQuiz, drillQuiz, lawHome, lawQuiz, calcHome, calcQuiz, flashcards, mistakesQuiz, bookmarksHome, bookmarksQuiz } from "./views/practice.js";
import { mockHome, mockRun, mockResult } from "./views/mock.js";

const view = document.getElementById("view");
const tabs = document.getElementById("tabs");

// [pattern, view, active tab (null hides the tab bar)]
const ROUTES = [
  [/^\/signin$/, signin, null],
  [/^\/upgrade$/, upgrade, null],
  [/^\/$/, home, "home"],
  [/^\/onboarding(?:\/([A-Z]{2}))?$/, onboarding, null],
  [/^\/practice$/, practiceHub, "practice"],
  [/^\/practice\/topic\/(\w+)$/, topicQuiz, "practice"],
  [/^\/drills$/, drillQuiz, "practice"],
  [/^\/flashcards$/, flashcards, "practice"],
  [/^\/calc$/, calcHome, "practice"],
  [/^\/calc\/(\w+)\/(\w+)$/, calcQuiz, "practice"],
  [/^\/law$/, lawHome, "practice"],
  [/^\/law\/quiz(?:\/([\w-]+))?$/, lawQuiz, "practice"],
  [/^\/mistakes$/, mistakesQuiz, "practice"],
  [/^\/bookmarks$/, bookmarksHome, "practice"],
  [/^\/bookmarks\/quiz$/, bookmarksQuiz, "practice"],
  [/^\/mock$/, mockHome, "mock"],
  [/^\/mock\/run$/, mockRun, null],
  [/^\/mock\/result\/([\w-]+)$/, mockResult, "mock"],
  [/^\/progress$/, progress, "progress"],
  [/^\/settings$/, settings, "settings"],
];

const ICONS = {
  home: "M4 11.5 12 4l8 7.5M6.5 10v9.5h11V10",
  practice: "M5 4.5h14v15H5zM8.5 9h7M8.5 12.5h7M8.5 16h4",
  mock: "M12 7.5v5l3 2M12 3.5a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  progress: "M5 20V11M12 20V4.5M19 20v-6",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
};
const TABS = [["home", "#/", "Home"], ["practice", "#/practice", "Practice"], ["mock", "#/mock", "Mock"], ["progress", "#/progress", "Progress"], ["settings", "#/settings", "Settings"]];

function svgIcon(d) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.append(p);
  return svg;
}
function renderTabs(active) {
  document.body.classList.toggle("no-tabs", !active);
  tabs.hidden = !active;
  tabs.replaceChildren(h("a", { class: "navbrand", href: "#/" }, h("img", { src: "icon.svg", alt: "" }), h("span", null, h("b", null, "Journeyman"), h("small", null, "Electrician Test"))), h("ul", null, TABS.map(([id, href, label]) =>
    h("li", null, h("a", { href, "aria-current": id === active ? "page" : null }, svgIcon(ICONS[id]), label)))));
}

const ctx = {
  store: new Store(window.localStorage),
  auth: new Auth(window.localStorage, window.fetch.bind(window)),
  states: {},
  access: null,
  get cfg() { return this.states[this.store.state] || null; },
  keys: null,      // keyboard handler of the current view
  cleanup: null,   // called when the current view is left
  go(hash) { if (location.hash === hash) route(); else location.hash = hash; },
  rerender() { route(); },
};

ctx.access = new Access(window.localStorage, ctx.auth, window.fetch.bind(window));
const syncAccess = () => { const was = ctx.access.paid; ctx.access.refresh().then(() => { if (ctx.access.paid !== was) route(); }); };
document.addEventListener("visibilitychange", () => { if (!document.hidden && ctx.auth.signedIn) syncAccess(); });

let token = 0;
async function route() {
  const path = (location.hash || "#/").slice(1) || "/";
  if (!ctx.auth.signedIn && path !== "/signin") { location.replace("#/signin"); return; }
  if (ctx.auth.signedIn && !ctx.cfg && !path.startsWith("/onboarding") && path !== "/signin") { location.replace("#/onboarding"); return; }
  const match = ROUTES.map(([re, fn, tab]) => [re.exec(path), fn, tab]).find(([m]) => m);
  if (!match) { location.replace("#/"); return; }
  const [m, fn, tab] = match;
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
  renderTabs(tab);
  window.scrollTo(0, 0);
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
