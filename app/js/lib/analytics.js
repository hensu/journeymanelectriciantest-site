// Google Analytics 4. Event names are shared with the iPhone app. Only short enums and numbers go out:
// never an email, a user id, a name or free text. Off on localhost, in automated browsers and under Node.

export const GA_ID = "G-PGM0D0LHZQ";
const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

// Activation and engagement, derived in one place so every screen reports them the same way:
// first_answer, first_quiz_completed and first_mock_completed fire once per device; study_day fires on the
// first answer of each calendar day with day_n (days studied so far); quiz_n and mock_n are lifetime counts.
export function expand(name, params, storage, day) {
  const get = (k) => Number(storage.getItem("ga." + k)) || 0;
  const bump = (k) => { const n = get(k) + 1; storage.setItem("ga." + k, String(n)); return n; };
  const out = [];
  const once = (k, extra) => { if (!get(k)) { storage.setItem("ga." + k, "1"); out.push([k, { ...extra }]); } };
  let p = { ...params };
  if (name === "question_answered") {
    once("first_answer", { mode: p.mode });
    if (storage.getItem("ga.day") !== day) { storage.setItem("ga.day", day); out.push(["study_day", { day_n: bump("days") }]); }
  } else if (name === "quiz_completed") { p.quiz_n = bump("quizzes"); once("first_quiz_completed", { mode: p.mode }); }
  else if (name === "mock_completed") { p.mock_n = bump("mocks"); once("first_mock_completed", { passed: p.passed }); }
  return [[name, p], ...out];
}

export function createAnalytics(win) {
  let on = false, lastUser = "";
  try {
    if (win && win.document && !LOCAL.includes(win.location.hostname) && !win.navigator.webdriver) {
      win.dataLayer = win.dataLayer || [];
      win.gtag = win.gtag || function () { win.dataLayer.push(arguments); };
      win.gtag("js", new Date());
      // page_location is set by hand so a sign-in token in the address (email links) can never be sent.
      win.gtag("config", GA_ID, { send_page_view: false, page_location: win.location.origin + win.location.pathname });
      const s = win.document.createElement("script"); s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
      win.document.head.append(s);
      on = true;
    }
  } catch { on = false; }
  const send = (...args) => { try { win.gtag(...args); } catch { /* analytics must never break the app */ } };
  return {
    track(name, params) {
      if (!on) return;
      let list = [[name, { ...params }]];
      try { list = expand(name, params, win.localStorage, new Date().toISOString().slice(0, 10)); } catch { /* no storage: plain event */ }
      for (const [n, p] of list) send("event", n, { ...p, platform: "web" });
    },
    // name is a stable route name ("study", "mock_exam"), so no ids reach the page address either.
    screen(name) { if (on) send("event", "page_view", { page_title: name, page_location: `${win.location.origin}${win.location.pathname}#/${name}`, platform: "web" }); },
    setUser(props) {
      const key = JSON.stringify(props);
      if (on && key !== lastUser) { lastUser = key; send("set", "user_properties", props); }
    },
  };
}

const ga = createAnalytics(globalThis.window);
export const track = ga.track, screen = ga.screen, setUser = ga.setUser;

// For "abandoned" events: calls fn when the current view is left (route change) or the page goes away.
// fn decides for itself whether there is still something to report, and must only report once.
export function onLeave(ctx, fn) {
  const prev = ctx.cleanup;
  ctx.cleanup = () => { removeEventListener("pagehide", fn); if (prev) prev(); fn(); };
  addEventListener("pagehide", fn);
}
