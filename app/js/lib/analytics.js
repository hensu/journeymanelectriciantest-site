// Google Analytics 4. Event names are shared with the iPhone app. Only short enums and numbers go out:
// never an email, a user id, a name or free text. Off on localhost, in automated browsers and under Node.

export const GA_ID = "G-PGM0D0LHZQ";
const LOCAL = ["localhost", "127.0.0.1", "[::1]"];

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
    track(name, params) { if (on) send("event", name, { ...params, platform: "web" }); },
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
