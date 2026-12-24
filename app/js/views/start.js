// The flow a signed-out visitor sees before sign-up: language, intro, state, how the calculations feel, a three-question
// calculation check, exam date, then their plan. One screen at a time inside one route. The check never touches
// progress or the daily limit.
import { h, mount, icon, ICON, langSelect } from "../dom.js";
import { t, LANGS, currentLang, hasSavedLang } from "../lib/i18n.js";
import { STATE_CODES, APP_NAME } from "../data.js";
import { generate, TYPES, typeLabel } from "../lib/generators.js";
import { RNG } from "../lib/rng.js";
import { EXAM_WHEN, CALC_FEEL, EXAM_NOTE, PLAN_URGENCY, FOCUS_MIXED, labelOf, checkDifficulties, pickCheckTypes, checkResult } from "../lib/plan.js";
import { track } from "../lib/analytics.js";
import { toQ, optionList, feedbackCard, letterOf } from "./quiz.js";
import { calcAvailable } from "./practice.js";
import { examShape, planFocus, planTiles } from "./main.js";

// "language" is left out for a visitor who already chose one (here on the intro screen, or on the website).
const STEPS = ["language", "intro", "state", "calc_feel", "check", "result", "exam_when", "building", "plan"];
const BUILD_MS = 2500;
// Kept in memory so coming back from the sign-in page lands on the same screen.
let flow = null; // { step, askLang, state, calcFeel, examWhen, check: { key, items, picks, i, skipped } }

// Three generated calculations of different types, under the same confidence rule as calculation practice.
function checkItems(ctx, calcFeel) {
  const rng = new RNG();
  return pickCheckTypes(TYPES, checkDifficulties(calcFeel), (t, d) => calcAvailable(ctx, t, d), rng).map(([type, difficulty]) => {
    let q;
    for (let i = 0; i < 25; i++) {
      q = generate(type, difficulty, rng.randrange(1 << 30), ctx.cfg.nec_edition);
      if (ctx.store.dev || q.confidence === "high") break;
    }
    return q;
  });
}

const choice = (title, sub, on, onclick) => h("li", null, h("button", { class: `opt${on ? " selected" : ""}`, type: "button", "aria-pressed": String(!!on), onclick },
  h("span", { class: "grow" }, h("b", null, title), sub ? h("span", { class: "sub" }, sub) : null)));
const toSignin = (from, create, cls, label) => h("a", { class: cls, href: create ? "#/signin/create" : "#/signin", onclick: () => track("onboarding_to_signin", { from }) }, label);

export async function start(ctx) {
  if (ctx.auth.signedIn) { ctx.go("#/"); return h("div"); }
  const root = h("div", { class: "ob" });
  const store = ctx.store;
  let timers = [];
  ctx.cleanup = () => timers.forEach(clearTimeout);

  const go = (step) => { flow.step = step; track("onboarding_step", { step }); draw(); window.scrollTo(0, 0); };
  // Saves the plan once both answers are in. A flow picked up after a reload has no check in memory: keep what the saved plan knows.
  const savePlan = () => {
    if (!flow.examWhen || !flow.calcFeel) return;
    const old = store.plan || {}; const r = flow.check ? checkResult(answers()) : null;
    store.setPlan({ examWhen: flow.examWhen, calcFeel: flow.calcFeel,
      check: r ? { correct: r.correct, count: r.count, skipped: !checked() } : old.check, missedTypes: r ? r.missedTypes : old.missedTypes });
  };
  const useState = () => { if (ctx.states[flow.state]) { store.setState(flow.state); track("state_selected", { state: flow.state }); } };
  // Straight to sign-up from any screen, keeping what was answered so far.
  const skip = () => { if (flow.state !== store.state) useState(); savePlan(); track("onboarding_skipped", { from: flow.step }); };
  const head = (backTo) => {
    const steps = flow.askLang ? STEPS : STEPS.filter((s) => s !== "language");
    const n = steps.indexOf(flow.step) + 1;
    return h("div", { class: "qhead" }, backTo ? h("button", { class: "back", type: "button", onclick: () => go(backTo) }, t("Back")) : null,
      h("div", { class: "bar", role: "progressbar", "aria-label": t("Step {n} of {total}", { n, total: steps.length }), "aria-valuemin": "1", "aria-valuemax": String(steps.length), "aria-valuenow": String(n) },
        h("i", { style: `width:${Math.round(100 * n / steps.length)}%` })),
      h("a", { class: "ob-skip", href: "#/signin/create", onclick: skip }, t("Skip")));
  };
  // Saves the language as the default and switches to it at once (app.js redraws this screen).
  // A check nobody has answered yet is dropped, so its questions are made again in the new language.
  const pickLang = (code) => { if (flow.check && !flow.check.picks.length) flow.check = null; return ctx.setLanguage(code, "onboarding"); };
  const answers = () => { const c = flow.check; return c ? c.items.map((item, i) => ({ item, picked: c.picks[i] })).filter((a) => a.picked != null) : []; };
  const checked = () => !!flow.check && !flow.check.skipped && flow.check.items.length > 0;

  const screens = {
    intro() {
      const point = (text) => h("li", null, icon(ICON.check), h("span", null, text));
      mount(root,
        h("div", { class: "langbar" }, langSelect(pickLang)),
        h("div", { class: "si-brand" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, APP_NAME)),
        h("h1", { class: "ob-hero" }, t("Walk into the journeyman exam "), h("span", null, t("ready."))),
        h("p", { class: "lead muted" }, t("Practice exams that match your state's test.")),
        h("ul", { class: "si-points" }, point(t("20 practice questions every day, free")), point(t("1 full practice exam for your state, free")), point(t("Every answer tells you why"))),
        h("div", { class: "ob-btns" },
          h("button", { class: "btn primary lg block", type: "button", onclick: () => go("state") }, t("Get started")),
          toSignin("intro", false, "btn block", t("I already have an account"))));
    },

    // The three languages in their own names. A pick applies at once; Continue keeps the one shown as the default.
    language() {
      const next = () => { if (!hasSavedLang(window.localStorage)) pickLang(currentLang()); go("intro"); };
      mount(root,
        h("div", { class: "si-brand" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, APP_NAME)),
        h("h1", null, t("Choose your language")),
        h("p", { class: "muted" }, t("The app and the questions use it. You can change it later in Account.")),
        h("ul", { class: "opts" }, LANGS.map((l) => choice(l.name, null, l.code === currentLang(), () => pickLang(l.code)))),
        h("div", { class: "btns actionbar" }, h("button", { class: "btn primary block", type: "button", onclick: next }, t("Continue"))));
    },

    state() {
      const next = () => { useState(); go("calc_feel"); };
      mount(root, head("intro"),
        h("h1", null, t("Which state are you testing in?")),
        h("p", { class: "muted" }, t("Your state sets the code edition and the shape of the practice exams. You can change it later.")),
        h("ul", { class: "opts" }, STATE_CODES.map((code) => ctx.states[code]).map((cfg) =>
          choice(cfg.state_name, `${cfg.exam_provider} · ${examShape(cfg)}`, cfg.state === flow.state, () => { flow.state = cfg.state; redraw(); }))),
        h("div", { class: "btns actionbar" }, h("button", { class: "btn primary block", type: "button", disabled: !ctx.states[flow.state], onclick: next }, t("Continue"))));
    },

    calc_feel() {
      const pick = (value) => {
        flow.calcFeel = value; track("onboarding_calc_feel", { value });
        // The check follows the state (code edition) and the level chosen. A changed answer makes a new one.
        const key = `${flow.state}-${value}`;
        if (!flow.check || flow.check.key !== key) flow.check = { key, items: checkItems(ctx, value), picks: [], i: 0, skipped: false };
        const c = flow.check;
        go(!c.items.length || c.skipped ? "exam_when" : answers().length === c.items.length ? "result" : "check");
      };
      mount(root, head("state"),
        h("h1", null, t("How do the calculations feel?")),
        h("p", { class: "muted" }, t("Load, voltage drop, box fill, motors.")),
        h("ul", { class: "opts" }, CALC_FEEL.map(([value, label, sub]) => choice(t(label), t(sub), value === flow.calcFeel, () => pick(value)))));
    },

    check() {
      const c = flow.check; const q = toQ(c.items[c.i]); const picked = c.picks[c.i] ?? null; const answered = picked !== null;
      const pick = (l) => { if (c.picks[c.i] == null) { c.picks[c.i] = l; draw(); } };
      const done = (skipped) => {
        c.skipped = skipped; const r = checkResult(answers());
        track("onboarding_check_done", { correct: r.correct, count: r.count, skipped: skipped ? 1 : 0 });
        go(skipped ? "exam_when" : "result");
      };
      const next = () => { if (c.i + 1 < c.items.length) { c.i++; draw(); window.scrollTo(0, 0); } else done(false); };
      ctx.keys = (e) => {
        const l = letterOf(e);
        if (l && !answered) { e.preventDefault(); pick(l); }
        else if (e.key === "Enter" && answered) { e.preventDefault(); next(); }
      };
      mount(root, head("calc_feel"),
        h("p", { class: "eyebrow" }, t("Quick check")),
        h("h1", { class: "kicker" }, `${t("Question {n} of {total}", { n: c.i + 1, total: c.items.length })} · ${typeLabel(c.items[c.i].type)}`),
        h("p", { class: "stem" }, q.prompt),
        optionList(q, { picked, reveal: answered, onPick: pick }),
        answered ? feedbackCard(q, picked) : null,
        h("p", null, h("button", { class: "si-link", type: "button", onclick: () => done(true) }, t("Skip the check"))),
        answered ? h("div", { class: "btns actionbar end" }, h("button", { class: "btn primary", type: "button", onclick: next }, t("Next"), icon(ICON.arrow))) : null);
    },

    result() {
      const list = answers(); const r = checkResult(list);
      mount(root, head("calc_feel"),
        h("h1", null, t("You got {correct} of {count}", { correct: r.correct, count: r.count })),
        h("p", { class: "muted" }, r.correct === r.count ? t("Nothing missed. Your plan keeps the calculations in the mix.") : t("Your plan starts with what you missed.")),
        h("ul", { class: "list" }, list.map(({ item, picked }) => {
          const ok = picked === item.correct;
          return h("li", null, h("div", { class: "row", style: "cursor:default" },
            h("span", { class: "grow" }, h("span", { class: "title" }, typeLabel(item.type))),
            h("span", { class: `tag ${ok ? "pass" : "fail"}` }, ok ? t("Right") : t("Missed"))));
        })),
        h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: () => go("exam_when") }, t("Continue"))));
    },

    exam_when() {
      const next = () => { savePlan(); go("building"); };
      mount(root, head(checked() ? "result" : "calc_feel"),
        h("h1", null, t("When is your exam?")),
        h("ul", { class: "opts" }, EXAM_WHEN.map(([value, label]) => choice(t(label), null, value === flow.examWhen, () => {
          flow.examWhen = value; track("onboarding_exam_when", { value }); redraw();
        }))),
        h("p", { class: "ob-note", role: "status" }, EXAM_NOTE[flow.examWhen] ? t(EXAM_NOTE[flow.examWhen]) : ""),
        h("div", { class: "btns actionbar" }, h("button", { class: "btn primary block", type: "button", disabled: !EXAM_NOTE[flow.examWhen], onclick: next }, t("Continue"))));
    },

    // A short pause while the plan "builds": the meter fills and three lines tick off, then the plan shows by itself.
    building() {
      const name = ctx.cfg.state_name;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const lines = [t("Matching the {state} exam", { state: name }), t("Setting your daily target"), t("Putting your weak spots first")].map((text) =>
        h("li", { class: still ? "done" : null }, icon(ICON.check), h("span", null, text)));
      const fill = h("i", { style: `width:${still ? 100 : 0}%` });
      const finish = () => { track("onboarding_completed"); go("plan"); };
      timers.forEach(clearTimeout);
      timers = still ? [setTimeout(finish, 900)] : [
        setTimeout(() => { fill.style.width = "100%"; }, 30),
        ...lines.map((li, i) => setTimeout(() => li.classList.add("done"), BUILD_MS * (i + 1) / lines.length)),
        setTimeout(finish, BUILD_MS + 400)];
      mount(root, head(null),
        h("div", { class: "ob-build", role: "status" },
          h("h1", null, t("Building your {state} plan", { state: name })),
          h("div", { class: "meter big" }, fill),
          h("ul", { class: "si-points" }, lines)));
    },

    plan() {
      const plan = store.plan; const f = planFocus(ctx, plan);
      const why = f.type ? t("{focus}: you missed that question in the check, so your plan starts there.", { focus: f.label })
        : plan.focus === FOCUS_MIXED ? t("Nothing stood out as a weak spot, so your plan starts with a mix of every topic.")
        : plan.calcFeel === "shaky" ? t("You said the calculations feel shaky, so your plan starts there.")
        : t("You have not started on the calculations, so your plan starts there.");
      mount(root, head("exam_when"),
        h("h1", null, t("Your {state} plan", { state: ctx.cfg.state_name })),
        PLAN_URGENCY[plan.examWhen] ? h("p", { class: "note" }, t(PLAN_URGENCY[plan.examWhen])) : null,
        planTiles([plan.dailyTarget, t("questions a day")], [t(labelOf(EXAM_WHEN, plan.examWhen) ?? ""), t("exam window")], [f.label, t("focus")], ["1", t("full practice exam, free")]),
        h("p", null, why),
        h("div", { class: "ob-btns" },
          toSignin("plan", true, "btn primary lg block", t("Create free account to start")),
          toSignin("plan", false, "btn block", t("I already have an account"))));
    },
  };
  const draw = () => { ctx.keys = null; screens[flow.step](); };
  // After a choice on the same screen, keyboard focus stays on the option chosen.
  const redraw = () => { draw(); root.querySelector('.opt[aria-pressed="true"]')?.focus(); };

  if (!flow) {
    const saved = ctx.cfg && store.plan;
    const askLang = !hasSavedLang(window.localStorage);
    flow = { step: saved ? "plan" : askLang ? "language" : "intro", askLang, state: store.state, check: null, examWhen: saved ? saved.examWhen : null, calcFeel: saved ? saved.calcFeel : null };
    track("onboarding_shown"); track("onboarding_step", { step: flow.step });
  }
  if (flow.step === "building") flow.step = "plan"; // came back mid-build: the plan is already saved
  if (flow.step !== "intro" && flow.step !== "language" && !ctx.cfg) flow.step = "state";
  draw();
  return root;
}
