// Sign-in screen. Loads Google's and Apple's own sign-in scripts only here.
import { h, icon, ICON } from "../dom.js";
import { AUTH, randomNonce, sha256Hex } from "../lib/auth.js";
import { DISCLAIMER } from "../data.js";

const APPLE = "M16.7 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.8-3.5.8s-1.800-.8-3-.8c-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 6.900 1.200 9.200.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7 2-1.100 2.800-2.200c.9-1.300 1.200-2.500 1.200-2.600-.1 0-2.400-.9-2.400-3.700zM14.400 5.900c.6-.8 1.100-1.900.9-2.900-.9 0-2.100.6-2.700 1.400-.6.7-1.100 1.800-1 2.800 1.100.1 2.100-.5 2.800-1.300z";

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
    } }, icon(APPLE, "ic fill"), "Continue with Apple");
  }

  const point = (text) => h("li", null, icon(ICON.check), h("span", null, text));
  return h("div", { class: "signin" },
    h("div", { class: "si-dark" },
      h("a", { class: "si-brand", href: "/" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, "Journeyman Electrician Test")),
      h("div", null,
        h("h1", null, "Walk into the journeyman exam ", h("span", null, "ready.")),
        h("ul", { class: "si-points" }, point("20 practice questions every day, free"), point("1 full practice exam for your state, free"),
          point("Every answer tells you why"), point("No ads. No card."))),
      h("p", { class: "si-states" }, "Texas · California · Virginia · Michigan · Colorado · Utah")),
    h("div", { class: "si-light" }, h("div", { class: "si-box" },
      h("h2", null, "Sign in to start"),
      h("p", { class: "si-lead muted" }, "It takes one tap. No password to make up."),
      h("div", { class: "si-btns" }, googleBox, appleBtn),
      status,
      h("p", { class: "small muted" }, "We use your account only to sign you in and to email you about your exam prep. ",
        h("a", { href: "/privacy/" }, "Privacy"), " · ", h("a", { href: "/terms/" }, "Terms")),
      h("p", { class: "si-legal muted" }, DISCLAIMER))));
}
