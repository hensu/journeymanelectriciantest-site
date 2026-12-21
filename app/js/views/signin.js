// Sign-in screen. Loads Google's and Apple's own sign-in scripts only here.
import { h } from "../dom.js";
import { AUTH, randomNonce, sha256Hex } from "../lib/auth.js";
import { DISCLAIMER } from "../data.js";

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const have = document.querySelector(`script[src="${src}"]`);
    if (have) { if (have.dataset.ready) resolve(); else { have.addEventListener("load", resolve); have.addEventListener("error", reject); } return; }
    const s = document.createElement("script"); s.src = src; s.async = true;
    s.addEventListener("load", () => { s.dataset.ready = "1"; resolve(); }); s.addEventListener("error", () => reject(new Error("Could not load the sign-in script")));
    document.head.append(s);
  });
}

export async function signin(ctx) {
  if (ctx.auth.signedIn) { ctx.go("#/"); return h("div"); }
  const status = h("p", { class: "small muted", role: "status", "aria-live": "polite" });
  const fail = (e) => { status.textContent = `Sign-in did not finish. ${e && e.message ? e.message : "Please try again."}`; };
  const done = async (provider, idToken, nonce) => {
    status.textContent = "Signing you in…";
    try { await ctx.auth.signInWithIdToken(provider, idToken, nonce); ctx.auth.welcome(); await ctx.access.refresh(); ctx.go("#/"); }
    catch (e) { fail(e); }
  };

  const googleBox = h("div", { class: "signin-btn" });
  const nonce = randomNonce(); const hashed = await sha256Hex(nonce);
  loadScript("https://accounts.google.com/gsi/client").then(() => {
    google.accounts.id.initialize({ client_id: AUTH.googleClientId, nonce: hashed, callback: (r) => done("google", r.credential, nonce) });
    google.accounts.id.renderButton(googleBox, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "left", width: Math.min(360, Math.max(240, googleBox.clientWidth || 320)) });
  }).catch(fail);

  let appleBtn = null;
  if (AUTH.appleOnWeb) {
    appleBtn = h("button", { class: "btn block apple", type: "button", onclick: async () => {
      try {
        await loadScript("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js");
        const n = randomNonce();
        AppleID.auth.init({ clientId: AUTH.appleServicesId, scope: "name email", redirectURI: location.origin + location.pathname, usePopup: true, nonce: await sha256Hex(n) });
        const res = await AppleID.auth.signIn();
        await done("apple", res.authorization.id_token, n);
      } catch (e) { if (!e || e.error !== "popup_closed_by_user") fail(e && e.error ? new Error(e.error) : e); }
    } }, "Continue with Apple");
  }

  return h("div", { class: "narrow signin" },
    h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), h("div", null, h("b", null, "Journeyman Electrician Test"), h("span", null, "Exam prep and practice tests"))),
    h("h1", null, "Sign in to start practicing"),
    h("p", { class: "muted" }, "Practice questions, code-lookup drills, calculations and full timed mock exams for your state. Free."),
    h("div", { class: "card" }, googleBox, appleBtn, status,
      h("p", { class: "small muted" }, "We use your account only to sign you in and to email you about your exam prep. ",
        h("a", { href: "/privacy/" }, "Privacy"), " · ", h("a", { href: "/terms/" }, "Terms"))),
    h("p", { class: "small muted" }, DISCLAIMER));
}
