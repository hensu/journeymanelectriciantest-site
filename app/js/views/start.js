// The flow a signed-out visitor sees before sign-up: intro, state, how the calculations feel, a three-question
// calculation check, exam date, then their plan. One screen at a time inside one route. The check never touches
// progress or the daily limit.
import { h, mount, icon, ICON } from "../dom.js";
import { STATE_CODES, APP_NAME } from "../data.js";
import { generate, TYPES, TYPE_LABELS } from "../lib/generators.js";
import { RNG } from "../lib/rng.js";
import { EXAM_WHEN, CALC_FEEL, EXAM_NOTE, PLAN_URGENCY, FOCUS_MIXED, labelOf, checkDifficulties, pickCheckTypes, checkResult } from "../lib/plan.js";
import { track } from "../lib/analytics.js";
import { toQ, optionList, feedbackCard, letterOf } from "./quiz.js";
import { calcAvailable } from "./practice.js";
import { examShape, planFocus, planTiles } from "./main.js";

const STEPS = ["intro", "state", "calc_feel", "check", "result", "exam_when", "building", "plan"];
const BUILD_MS = 2500;
// Kept in memory so coming back from the sign-in page lands on the same screen.
let flow = null; // { step, state, calcFeel, examWhen, check: { key, items, picks, i, skipped } }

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
    const n = STEPS.indexOf(flow.step) + 1;
    return h("div", { class: "qhead" }, backTo ? h("button", { class: "back", type: "button", onclick: () => go(backTo) }, "Back") : null,
      h("div", { class: "bar", role: "progressbar", "aria-label": `Step ${n} of ${STEPS.length}`, "aria-valuemin": "1", "aria-valuemax": String(STEPS.length), "aria-valuenow": String(n) },
        h("i", { style: `width:${Math.round(100 * n / STEPS.length)}%` })),
      h("a", { class: "ob-skip", href: "#/signin/create", onclick: skip }, "Skip"));
  };
  const answers = () => { const c = flow.check; return c ? c.items.map((item, i) => ({ item, picked: c.picks[i] })).filter((a) => a.picked != null) : []; };
  const checked = () => !!flow.check && !flow.check.skipped && flow.check.items.length > 0;

  const screens = {
    intro() {
      const point = (text) => h("li", null, icon(ICON.check), h("span", null, text));
      mount(root,
        h("div", { class: "si-brand" }, h("img", { src: "icon.svg", alt: "" }), h("b", null, APP_NAME)),
        h("h1", { class: "ob-hero" }, "Walk into the journeyman exam ", h("span", null, "ready.")),
        h("p", { class: "lead muted" }, "Practice exams that match your state's test."),
        h("ul", { class: "si-points" }, point("20 practice questions every day, free"), point("1 full practice exam for your state, free"), point("Every answer tells you why")),
        h("div", { class: "ob-btns" },
          h("button", { class: "btn primary lg block", type: "button", onclick: () => go("state") }, "Get started"),
          toSignin("intro", false, "btn block", "I already have an account")));
    },

    state() {
      const next = () => { useState(); go("calc_feel"); };
      mount(root, head("intro"),
        h("h1", null, "Which state are you testing in?"),
        h("p", { class: "muted" }, "Your state sets the code edition and the shape of the practice exams. You can change it later."),
        h("ul", { class: "opts" }, STATE_CODES.map((code) => ctx.states[code]).map((cfg) =>
          choice(cfg.state_name, `${cfg.exam_provider} · ${examShape(cfg)}`, cfg.state === flow.state, () => { flow.state = cfg.state; redraw(); }))),
        h("div", { class: "btns actionbar" }, h("button", { class: "btn primary block", type: "button", disabled: !ctx.states[flow.state], onclick: next }, "Continue")));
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
        h("h1", null, "How do the calculations feel?"),
        h("p", { class: "muted" }, "Load, voltage drop, box fill, motors."),
        h("ul", { class: "opts" }, CALC_FEEL.map(([value, label, sub]) => choice(label, sub, value === flow.calcFeel, () => pick(value)))));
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
        h("p", { class: "eyebrow" }, "Quick check"),
        h("h1", { class: "kicker" }, `Question ${c.i + 1} of ${c.items.length} · ${TYPE_LABELS[c.items[c.i].type]}`),
        h("p", { class: "stem" }, q.prompt),
        optionList(q, { picked, reveal: answered, onPick: pick }),
        answered ? feedbackCard(q, picked) : null,
        h("p", null, h("button", { class: "si-link", type: "button", onclick: () => done(true) }, "Skip the check")),
        answered ? h("div", { class: "btns actionbar end" }, h("button", { class: "btn primary", type: "button", onclick: next }, "Next", icon(ICON.arrow))) : null);
    },

    result() {
      const list = answers(); const r = checkResult(list);
      mount(root, head("calc_feel"),
        h("h1", null, `You got ${r.correct} of ${r.count}`),
        h("p", { class: "muted" }, r.correct === r.count ? "Nothing missed. Your plan keeps the calculations in the mix." : "Your plan starts with what you missed."),
        h("ul", { class: "list" }, list.map(({ item, picked }) => {
          const ok = picked === item.correct;
          return h("li", null, h("div", { class: "row", style: "cursor:default" },
            h("span", { class: "grow" }, h("span", { class: "title" }, TYPE_LABELS[item.type])),
            h("span", { class: `tag ${ok ? "pass" : "fail"}` }, ok ? "Right" : "Missed")));
        })),
        h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: () => go("exam_when") }, "Continue")));
    },

    exam_when() {
      const next = () => { savePlan(); go("building"); };
      mount(root, head(checked() ? "result" : "calc_feel"),
        h("h1", null, "When is your exam?"),
        h("ul", { class: "opts" }, EXAM_WHEN.map(([value, label]) => choice(label, null, value === flow.examWhen, () => {
          flow.examWhen = value; track("onboarding_exam_when", { value }); redraw();
        }))),
        h("p", { class: "ob-note", role: "status" }, EXAM_NOTE[flow.examWhen] ?? ""),
        h("div", { class: "btns actionbar" }, h("button", { class: "btn primary block", type: "button", disabled: !EXAM_NOTE[flow.examWhen], onclick: next }, "Continue")));
    },

    // A short pause while the plan "builds": the meter fills and three lines tick off, then the plan shows by itself.
    building() {
      const name = ctx.cfg.state_name;
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const lines = [`Matching the ${name} exam`, "Setting your daily target", "Putting your weak spots first"].map((text) =>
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
          h("h1", null, `Building your ${name} plan`),
          h("div", { class: "meter big" }, fill),
          h("ul", { class: "si-points" }, lines)));
    },

    plan() {
      const plan = store.plan; const f = planFocus(ctx, plan);
      const why = f.type ? `${f.label}: you missed that question in the check, so your plan starts there.`
        : plan.focus === FOCUS_MIXED ? "Nothing stood out as a weak spot, so your plan starts with a mix of every topic."
        : plan.calcFeel === "shaky" ? "You said the calculations feel shaky, so your plan starts there."
        : "You have not started on the calculations, so your plan starts there.";
      mount(root, head("exam_when"),
        h("h1", null, `Your ${ctx.cfg.state_name} plan`),
        PLAN_URGENCY[plan.examWhen] ? h("p", { class: "note" }, PLAN_URGENCY[plan.examWhen]) : null,
        planTiles([plan.dailyTarget, "questions a day"], [labelOf(EXAM_WHEN, plan.examWhen), "exam window"], [f.label, "focus"], ["1", "full practice exam, free"]),
        h("p", null, why),
        h("div", { class: "ob-btns" },
          toSignin("plan", true, "btn primary lg block", "Create free account to start"),
          toSignin("plan", false, "btn block", "I already have an account")));
    },
  };
  const draw = () => { ctx.keys = null; screens[flow.step](); };
  // After a choice on the same screen, keyboard focus stays on the option chosen.
  const redraw = () => { draw(); root.querySelector('.opt[aria-pressed="true"]')?.focus(); };

  if (!flow) {
    const saved = ctx.cfg && store.plan;
    flow = { step: saved ? "plan" : "intro", state: store.state, check: null, examWhen: saved ? saved.examWhen : null, calcFeel: saved ? saved.calcFeel : null };
    track("onboarding_shown"); track("onboarding_step", { step: flow.step });
  }
  if (flow.step === "building") flow.step = "plan"; // came back mid-build: the plan is already saved
  if (flow.step !== "intro" && !ctx.cfg) flow.step = "state";
  draw();
  return root;
}
