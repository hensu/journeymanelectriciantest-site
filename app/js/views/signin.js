// Sign-in screen. Loads Google's and Apple's own sign-in scripts only here.
import { h, icon, ICON } from "../dom.js";
import { AUTH, randomNonce, sha256Hex, authError } from "../lib/auth.js";
import { DISCLAIMER } from "../data.js";
import { track } from "../lib/analytics.js";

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

// mode "create" (from the pre-sign-up flow) opens the email form ready to create an account.
export async function signin(ctx, mode) {
  if (ctx.auth.signedIn) { ctx.go("#/"); return h("div"); }
  const status = h("p", { class: "small muted", role: "status", "aria-live": "polite" });
  track("signin_shown");
  const fail = (e, method) => { track("signin_error", { method, kind: authError(e).kind }); status.textContent = `Sign-in did not finish. ${e && e.message ? e.message : "Please try again."}`; };
  const done = async (provider, idToken, nonce) => {
    status.textContent = "Signing you in…";
    try {
      const s = await ctx.auth.signInWithIdToken(provider, idToken, nonce);
      // A brand new account was created within the last minute.
      track(Date.now() - Date.parse(s.user.created_at) < 60000 ? "sign_up" : "login", { method: provider });
      ctx.auth.welcome(); await ctx.access.refresh(); ctx.go("#/");
    } catch (e) { fail(e, provider); }
  };

  const googleBox = h("div", { class: "signin-btn" });
  const nonce = randomNonce(); const hashed = await sha256Hex(nonce);
  loadScript("https://accounts.google.com/gsi/client").then(() => {
    google.accounts.id.initialize({ client_id: AUTH.googleClientId, nonce: hashed, callback: (r) => done("google", r.credential, nonce) });
    google.accounts.id.renderButton(googleBox, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", logo_alignment: "left", width: Math.min(360, Math.max(240, googleBox.clientWidth || 320)) });
  }).catch((e) => fail(e, "google"));

  let appleBtn = null;
  if (AUTH.appleOnWeb) {
    appleBtn = h("button", { class: "btn block apple", type: "button", onclick: async () => {
      try {
        await loadScript("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js");
        const n = randomNonce();
        AppleID.auth.init({ clientId: AUTH.appleServicesId, scope: "name email", redirectURI: location.origin + location.pathname, usePopup: true, nonce: await sha256Hex(n) });
        const res = await AppleID.auth.signIn();
        await done("apple", res.authorization.id_token, n);
      } catch (e) { if (!e || e.error !== "popup_closed_by_user") fail(e && e.error ? new Error(e.error) : e, "apple"); }
    } }, icon(APPLE, "ic fill"), "Continue with Apple");
  }

  const create = mode === "create";
  const title = h("h2", null, create ? "Create your free account" : "Sign in to start");
  return shell(
    title,
    h("p", { class: "si-lead muted" }, "One tap with Google or Apple, or use your email."),
    h("div", { class: "si-btns" }, googleBox, appleBtn),
    h("p", { class: "si-or" }, h("span", null, "or use email")),
    emailForm(ctx, status, create ? (m) => { title.textContent = m === "create" ? "Create your free account" : "Sign in to start"; } : null),
    h("p", { class: "small muted" }, "We use your account only to sign you in and to email you about your exam prep. ",
      h("a", { href: "/privacy/" }, "Privacy"), " · ", h("a", { href: "/terms/" }, "Terms")),
    h("p", { class: "si-legal muted" }, DISCLAIMER));
}

// The two-panel page: dark pitch on the left, the given content in the light box on the right.
function shell(...box) {
  const point = (text) => h("li", null, icon(ICON.check), h("span", null, text));
  return h("div", { class: "signin" },
    h("div", { class: "si-dark" },
      h("a", { class: "si-brand", href: "/" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, "Journeyman Electrician Test")),
      h("div", null,
        h("h1", null, "Walk into the journeyman exam ", h("span", null, "ready.")),
        h("ul", { class: "si-points" }, point("20 practice questions every day, free"), point("1 full practice exam for your state, free"),
          point("Every answer tells you why"), point("No ads. No card."))),
      h("p", { class: "si-states" }, "Texas · California · Virginia · Michigan · Colorado · Utah")),
    h("div", { class: "si-light" }, h("div", { class: "si-box" }, box)));
}

const field = (id, label, input, hint) => h("div", { class: "si-field" }, h("label", { for: id }, label), input, hint || null);
const MIN_PASSWORD = 8;
const TOO_SHORT = `Password is too short. Use at least ${MIN_PASSWORD} characters.`;
const appUrl = () => location.origin + location.pathname;

// Email and password: sign in, create an account, or ask for a reset link. One form, three modes.
function emailForm(ctx, status, onMode) {
  let mode = "signin"; let busy = false;
  const say = (text, action) => status.replaceChildren(text, action ? " " : "", action || "");
  const email = h("input", { id: "si-email", name: "email", type: "email", autocomplete: "email", inputmode: "email", autocapitalize: "none", spellcheck: "false", required: true });
  const pass = h("input", { id: "si-pass", name: "password", type: "password", autocomplete: "current-password", required: true });
  const hint = h("p", { class: "si-hint muted", id: "si-pass-hint", hidden: true }, `At least ${MIN_PASSWORD} characters.`);
  const passField = field("si-pass", "Password", pass, hint);
  const submit = h("button", { class: "btn primary block", type: "submit" }, "Sign in");
  const LABEL = { signin: "Sign in", create: "Create account", forgot: "Send reset link" };
  const WAIT = { signin: "Signing you in…", create: "Creating your account…", forgot: "Sending…" };
  const TOGGLE = { signin: "New here? Create an account", create: "Have an account? Sign in", forgot: "Back to sign in" };
  const toggle = h("button", { class: "si-link", type: "button", onclick: () => setMode(mode === "signin" ? "create" : "signin") }, TOGGLE.signin);
  const forgot = h("button", { class: "si-link", type: "button", onclick: () => setMode("forgot") }, "Forgot password?");

  function setMode(m, keepStatus) {
    mode = m;
    submit.textContent = LABEL[m]; toggle.textContent = TOGGLE[m];
    passField.hidden = m === "forgot"; pass.disabled = m === "forgot"; forgot.hidden = m !== "signin";
    hint.hidden = m !== "create";
    pass.setAttribute("autocomplete", m === "create" ? "new-password" : "current-password");
    if (m === "create") { pass.setAttribute("minlength", String(MIN_PASSWORD)); pass.setAttribute("aria-describedby", "si-pass-hint"); }
    else { pass.removeAttribute("minlength"); pass.removeAttribute("aria-describedby"); }
    if (!keepStatus) status.textContent = "";
    if (onMode) onMode(m);
  }
  if (onMode) setMode("create");

  // "Send it again" for the confirm-your-email link.
  const resendBtn = (address) => h("button", { class: "si-link", type: "button", onclick: async () => {
    if (busy) return;
    busy = true; say("Sending…");
    try { await ctx.auth.resendConfirmation(address, appUrl()); say("Sent. Check your inbox and your spam folder."); }
    catch (err) { say(authError(err).text); }
    finally { busy = false; }
  } }, "Send it again");

  const onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const address = email.value.trim(); const password = pass.value;
    if (!/^\S+@\S+\.\S+$/.test(address)) { say("Enter your email address."); email.focus(); return; }
    if (mode !== "forgot" && !password) { say("Enter your password."); pass.focus(); return; }
    if (mode === "create" && password.length < MIN_PASSWORD) { say(TOO_SHORT); pass.focus(); return; }
    busy = true; submit.disabled = true; say(WAIT[mode]);
    try {
      if (mode === "forgot") {
        await ctx.auth.requestPasswordReset(address, appUrl());
        say("If that email has an account, a reset link is on its way.");
        return;
      }
      const res = mode === "create" ? await ctx.auth.signUp(address, password, appUrl()) : await ctx.auth.signInWithPassword(address, password);
      track(mode === "create" ? "sign_up" : "login", { method: "email" });
      if (res && res.needsConfirm) { pass.value = ""; setMode("signin", true); say("Check your email. Tap the link we sent to finish, then you're in.", resendBtn(address)); return; }
      ctx.auth.welcome(); await ctx.access.refresh(); ctx.go("#/");
    } catch (err) {
      const { kind, text } = authError(err);
      if (mode !== "forgot") track("signin_error", { method: "email", kind });
      say(text, kind === "exists" ? h("button", { class: "si-link", type: "button", onclick: () => { setMode("signin"); pass.focus(); } }, "Sign in instead")
        : kind === "confirm" ? resendBtn(address) : null);
    } finally { busy = false; submit.disabled = false; }
  };

  return h("form", { class: "si-form", novalidate: true, onsubmit },
    field("si-email", "Email", email), passField,
    status, submit,
    h("div", { class: "si-links" }, toggle, forgot));
}

// Where a password reset link lands. ctx.recovery holds what the link carried (set in app.js).
export async function reset(ctx) {
  const rec = ctx.recovery;
  if (!rec) { ctx.go(ctx.auth.signedIn ? "#/" : "#/signin"); return h("div"); }
  if (rec.error) {
    return shell(
      h("h2", null, "That link has expired"),
      h("p", { class: "si-lead muted" }, "Ask for a new one."),
      h("a", { class: "btn primary block", href: "#/signin", onclick: () => { ctx.recovery = null; } }, "Back to sign in"));
  }

  let busy = false;
  const status = h("p", { class: "small muted", role: "status", "aria-live": "polite" });
  const pass = h("input", { id: "si-new", name: "new-password", type: "password", autocomplete: "new-password", minlength: String(MIN_PASSWORD), required: true, "aria-describedby": "si-new-hint" });
  const again = h("input", { id: "si-again", name: "confirm-password", type: "password", autocomplete: "new-password", minlength: String(MIN_PASSWORD), required: true });
  const submit = h("button", { class: "btn primary block", type: "submit" }, "Save password");
  const onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (pass.value.length < MIN_PASSWORD) { status.textContent = TOO_SHORT; pass.focus(); return; }
    if (pass.value !== again.value) { status.textContent = "The two passwords do not match."; again.focus(); return; }
    busy = true; submit.disabled = true; status.textContent = "Saving…";
    try {
      await ctx.auth.updatePassword(pass.value, rec.access_token);
      ctx.recovery = null;
      try { await ctx.auth.signInWithLink(rec); }
      catch { status.replaceChildren("Password saved. ", h("a", { href: "#/signin" }, "Sign in with your new password")); submit.hidden = true; return; }
      await ctx.access.refresh(); ctx.go("#/");
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) { ctx.recovery = { error: "expired" }; ctx.rerender(); return; }
      status.textContent = authError(err).text;
    } finally { busy = false; submit.disabled = false; }
  };
  return shell(
    h("h2", null, "Choose a new password"),
    h("p", { class: "si-lead muted" }, "Then you are signed in."),
    h("form", { class: "si-form", novalidate: true, onsubmit },
      field("si-new", "New password", pass, h("p", { class: "si-hint muted", id: "si-new-hint" }, `At least ${MIN_PASSWORD} characters.`)),
      field("si-again", "Type it again", again),
      status, submit));
}
