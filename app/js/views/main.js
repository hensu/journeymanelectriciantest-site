import { h, pct, back, linkRow, icon, ICON, langSelect } from "../dom.js";
import { STATE_CODES, DISCLAIMER, APP_NAME, VERSION, topicLabel, optionalLabel, loadKnowledge, loadDrills, loadFlashcards, loadLawVisible } from "../data.js";
import { dueIds } from "../lib/leitner.js";
import { WEAK_MIN_ATTEMPTS, WEAK_BELOW } from "../lib/store.js";
import { planLabel } from "./upgrade.js";
import { FREE_DAILY, dayKey } from "../lib/access.js";
import { EXAM_WHEN, CALC_FEEL, FOCUS_MIXED, PLAN_URGENCY, labelOf } from "../lib/plan.js";
import { TYPE_LABELS, typeLabel, DIFFICULTIES } from "../lib/generators.js";
import { calcAvailable } from "./practice.js";
import { track } from "../lib/analytics.js";
import { t, currentLang } from "../lib/i18n.js";

const notPublished = () => t("Not published");
const sum = (a) => a.reduce((s, x) => s + x, 0);
// One of two ready-made strings, by count (each language has its own singular and plural).
const pl = (n, one, many) => (n === 1 ? one : many);

export function passText(sec) {
  if (sec.pass_score != null) {
    return sec.pass_percent != null ? t("{score} of {total} correct ({pct}%)", { score: sec.pass_score, total: sec.items_scored, pct: sec.pass_percent })
      : t("{score} of {total} correct", { score: sec.pass_score, total: sec.items_scored });
  }
  if (sec.pass_percent != null) return t("{pct}% of scored questions", { pct: sec.pass_percent });
  return notPublished();
}
export function examShape(cfg) {
  const total = sum(cfg.sections.map((s) => s.items_total || 0));
  const mins = cfg.sections.every((s) => s.time_limit_min != null) ? sum(cfg.sections.map((s) => s.time_limit_min)) : null;
  return [t("{n} questions", { n: total }), cfg.sections.length > 1 ? t("{n} timed sections", { n: cfg.sections.length }) : null, mins != null ? `${mins} min` : null, `NEC ${cfg.nec_edition}`].filter(Boolean).join(" · ");
}

// "3 h 30 min"
export function fmtMins(m) { const hh = Math.floor(m / 60), r = m % 60; return hh ? `${hh} h${r ? ` ${r} min` : ""}` : `${r} min`; }
export const totalMins = (cfg) => (cfg.sections.every((s) => s.time_limit_min != null) ? sum(cfg.sections.map((s) => s.time_limit_min)) : null);
// The pass percent when every section publishes the same one, else null.
export function passPct(cfg) {
  const all = [...new Set(cfg.sections.map((s) => s.pass_percent ?? null))];
  return all.length === 1 ? all[0] : null;
}
const eachPart = (cfg) => cfg.sections.length > 1 && cfg.pass_rule === "each_section";

const fact = (label, value, ...notes) => h("div", null, h("dt", null, label),
  h("dd", null, value ?? notPublished(), notes.filter(Boolean).map((n) => h("span", { class: "small muted" }, n))));

// Exam facts straight from the state file. A null fact shows its note; nothing is guessed.
export function examFacts(cfg) {
  const multi = cfg.sections.length > 1;
  const f = cfg.format || {}; const law = cfg.state_law || {}; const rt = cfg.retake || {};
  const book = f.open_book === true ? t("Open book") : f.open_book === false ? t("Closed book") : null;
  const refs = Array.isArray(f.references) && f.references.length ? h("ul", null, f.references.map((r) => h("li", null, r))) : null;
  const out = [h("dl", { class: "facts card" },
    fact(t("Exam"), cfg.exam_name), fact(t("Vendor"), cfg.exam_provider), fact(t("Regulator"), cfg.regulator),
    fact(t("NEC edition"), cfg.nec_edition, cfg.nec_edition_note),
    multi ? fact(t("Sections"), t("{n}, each timed separately", { n: cfg.sections.length }), cfg.pass_rule === "each_section" ? t("You must pass each section.") : cfg.pass_rule === "total" ? t("Pass or fail is decided on the combined score.") : null) : null)];
  for (const s of cfg.sections) {
    const unscored = s.items_unscored != null ? t("{scored} scored + {unscored} unscored", { scored: s.items_scored, unscored: s.items_unscored }) : s.items_scored !== s.items_total ? t("{scored} scored", { scored: s.items_scored }) : null;
    out.push(multi ? h("h2", null, s.title) : null, h("dl", { class: "facts card" },
      fact(t("Questions"), s.items_total, unscored, s.unscored_note, s.outline_note),
      fact(t("Time limit"), s.time_limit_min != null ? t("{n} minutes", { n: s.time_limit_min }) : null, s.time_note),
      fact(t("Pass mark"), passText(s), s.scoring_note)));
  }
  out.push(h("h2", null, t("Good to know")), h("dl", { class: "facts card" },
    fact(t("References"), book, f.reference_rules, refs),
    fact(t("Calculator"), f.calculator),
    fact(t("State law"), law.in_exam ? t("On the exam") : t("Not on the exam"), law.note),
    fact(t("Retake"), rt.waiting_period, rt.attempt_limit, rt.fee_usd != null ? t("Retake fee: ${fee}", { fee: rt.fee_usd }) : null, rt.note),
    cfg.practical_exam?.exists ? fact(t("Practical exam"), t("Not covered by this app"), cfg.practical_exam.description) : null));
  if (cfg.unknowns?.length) out.push(h("div", { class: "note" }, h("b", null, t("Not published by the official sources")), h("ul", { style: "margin:6px 0 0;padding-left:18px" }, cfg.unknowns.map((u) => h("li", null, u)))));
  if (cfg.sources?.length) out.push(h("p", { class: "small muted" }, t("Sources: {list}. Check the current bulletin before you book.",
    { list: cfg.sources.map((s) => t("{title} (checked {date})", { title: s.title, date: s.accessed })).join("; ") })));
  return out;
}

// ---------- onboarding ----------
export async function onboarding(ctx, code) {
  const first = !ctx.cfg;
  if (code && ctx.states[code]) {
    const cfg = ctx.states[code];
    const use = () => { ctx.store.setState(code); track("state_selected", { state: code }); ctx.go("#/"); };
    ctx.keys = (e) => { if (e.key === "Enter") { e.preventDefault(); use(); } };
    return h("div", { class: "narrow" }, back("#/onboarding", t("All states")), h("p", { class: "eyebrow" }, cfg.license), h("h1", null, cfg.state_name),
      h("p", { class: "muted" }, examShape(cfg)),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, t("Study for {state}", { state: cfg.state_name }))),
      examFacts(cfg),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, t("Study for {state}", { state: cfg.state_name }))));
  }
  if (first) track("onboarding_shown");
  return h("div", { class: "narrow" },
    first ? h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), h("div", null, h("b", null, "Journeyman Electrician Test"), h("span", null, t("Exam prep and practice tests"))))
      : back("#/settings", t("Settings")),
    h("h1", null, first ? t("Which state are you testing in?") : t("Change state")),
    h("p", { class: "muted" }, t("Questions, practice exams and state law follow your state's exam and code edition. You can change this later in Settings.")),
    h("ul", { class: "list" }, STATE_CODES.map((c) => ctx.states[c]).map((cfg) =>
      linkRow(`#/onboarding/${cfg.state}`, cfg.state_name, examShape(cfg), cfg.state === ctx.store.state ? t("Current") : null))));
}

// ---------- home ----------
const practiceHref = (key) => (key === "LAW" ? "#/law" : key === "THEORY" ? "#/calc" : `#/practice/topic/${key}`);

const tile = (href, d, title, sub) => h("a", { class: "tile", href }, h("span", { class: "ib" }, icon(d)),
  h("span", null, h("b", null, title), h("span", { class: "sub" }, sub)));
const rowTile = (href, ic, title, sub) => h("a", { class: "rowtile", href }, ic,
  h("span", { class: "grow" }, h("b", null, title), h("span", { class: "sub" }, sub)), icon(ICON.arrow, "ic go"));


// What the plan's focus is called and where its practice starts: one calculation type, all calculations, or mixed practice.
// A type this state cannot show at any difficulty falls back to all calculations.
export function planFocus(ctx, plan) {
  if (plan.focus === FOCUS_MIXED) return { label: t("Mixed practice"), href: "#/practice/topic/mixed" };
  const level = plan.calcFeel === "none" ? "easy" : "medium";
  const d = TYPE_LABELS[plan.focus] ? [level, ...DIFFICULTIES].find((x) => calcAvailable(ctx, plan.focus, x)) : null;
  return d ? { label: typeLabel(plan.focus), href: `#/calc/${plan.focus}/${d}`, type: true } : { label: t("Calculations"), href: `#/calc/mixed/${level}` };
}
// [value, label] pairs as a row of small tiles.
export const planTiles = (...tiles) => h("div", { class: "plantiles" }, tiles.map(([value, label]) => h("div", null, h("b", null, value), h("span", null, label))));

export async function home(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const [knowledge, drills, cards, law] = await Promise.all([loadKnowledge(ctx), loadDrills(ctx), loadFlashcards(ctx), loadLawVisible(ctx)]);
  const pool = new Set([...knowledge, ...drills, ...law.items].map((q) => q.id));
  const missed = st.mistakeIds().filter((id) => pool.has(id)).length, marked = st.bookmarkIds().filter((id) => pool.has(id)).length;
  const due = dueIds(cards.map((c) => c.id), st.data.cards).length;
  const go = (href, label) => h("p", { class: "cta" }, h("a", { class: "btn primary lg", href }, label, icon(ICON.arrow)));

  // One thing to do next: the exam in progress, else the topic last practiced, else a first step.
  const active = st.activeMock && ctx.states[st.activeMock.state] ? st.activeMock : null;
  const lastKey = st.lastTopic; let hero;
  if (active) {
    const ac = ctx.states[active.state]; const sec = ac.sections[active.sec];
    hero = [h("p", { class: "kicker" }, t("Pick up where you left off")), h("h1", null, t("{state} practice exam {n}", { state: ac.state_name, n: active.index + 1 })),
      h("p", { class: "muted" }, [ac.sections.length > 1 && sec ? sec.title : null, active.phase === "run" ? t("Question {n}", { n: active.pos + 1 }) : t("Not started yet"), t("your place is saved")].filter(Boolean).join(" · ")),
      go("#/mock/run", t("Keep going"))];
  } else if (lastKey) {
    const tp = st.data.topics[lastKey];
    const group = lastKey === "LAW" ? law.items : knowledge.filter((q) => q.topic_code === lastKey);
    const done = group.filter((q) => st.itemResult(q.id) !== undefined).length;
    hero = [h("p", { class: "kicker" }, t("Pick up where you left off")), h("h1", null, topicLabel(ctx, lastKey)),
      h("p", { class: "muted" }, [group.length ? pl(group.length, t("{done} of {n} question answered", { done, n: group.length }), t("{done} of {n} questions answered", { done, n: group.length })) : null,
        t("{correct} of {seen} correct so far", { correct: tp.correct, seen: tp.seen })].filter(Boolean).join(" · ")),
      group.length ? h("div", { class: "meter big" }, h("i", { style: `width:${pct(done, group.length)}%` })) : null,
      go(practiceHref(lastKey), t("Keep going"))];
  } else {
    hero = [h("p", { class: "kicker" }, t("Start here")), h("h1", null, t("Start practicing")),
      h("p", { class: "muted" }, t("Short sets of 10 questions. Every answer tells you why.")),
      go("#/practice", t("Start practicing"))];
  }

  const mins = totalMins(cfg); const pass = passPct(cfg);
  const left = ctx.access.unlimited ? null : ctx.access.questionsLeft(st);
  const plan = st.plan; const focus = plan ? planFocus(ctx, plan) : null;
  return h("div", { class: "home" },
    h("a", { class: "statepill phone", href: "#/onboarding", "aria-label": t("{state}, {edition} code. Change state", { state: cfg.state_name, edition: cfg.nec_edition }) }, t("{state} · {edition} code", { state: cfg.state_name, edition: cfg.nec_edition })),
    plan ? h("section", { class: "card pad plan" }, h("h2", { class: "kicker" }, t("Your plan")),
      PLAN_URGENCY[plan.examWhen] ? h("p", { class: "note" }, t(PLAN_URGENCY[plan.examWhen])) : null,
      planTiles([t("{done} of {target}", { done: Math.min(st.answeredOn(dayKey(Date.now())), plan.dailyTarget), target: plan.dailyTarget }), t("questions today")], [t(labelOf(EXAM_WHEN, plan.examWhen) ?? ""), t("exam window")], [focus.label, t("focus")]),
      h("p", { class: "cta" }, h("a", { class: "btn primary", href: focus.href }, t("Start today's practice"), icon(ICON.arrow)))) : null,
    h("div", { class: "herorow" },
      h("section", { class: "card pad hero" }, hero),
      h("section", { class: "card pad exam" }, h("p", { class: "kicker" }, t("Your exam")), h("h2", null, cfg.exam_name),
        h("div", { class: "nums" },
          h("div", null, h("b", null, sum(cfg.sections.map((s) => s.items_total || 0))), h("span", null, t("questions"))),
          mins != null ? h("div", null, h("b", null, fmtMins(mins)), h("span", null, t("time limit"))) : null,
          pass != null ? h("div", null, h("b", null, `${pass}%`), h("span", null, eachPart(cfg) ? t("to pass each part") : t("to pass"))) : null),
        pass == null ? h("p", { class: "small muted" }, cfg.sections.map((s) => (cfg.sections.length > 1 ? `${s.title}: ${passText(s)}` : t("Pass mark: {text}", { text: passText(s) }))).join(" · ")) : null,
        h("p", { class: "small muted" }, `${cfg.exam_provider} · NEC ${cfg.nec_edition}`),
        h("p", null, h("a", { class: "strong", href: "#/mock" }, t("Take a practice exam"))))),
    left == null ? null : h("div", { class: "freebar" },
      h("div", { class: "grow" }, h("p", null, t("Free plan: {left} of {total} questions left today", { left, total: FREE_DAILY })),
        h("div", { class: "meter ink" }, h("i", { style: `width:${pct(FREE_DAILY - left, FREE_DAILY)}%` }))),
      h("a", { class: "strong", href: "#/upgrade/home" }, t("Get unlimited practice"))),
    h("h2", { class: "sec" }, t("Practice")),
    h("div", { class: "tiles" },
      tile("#/practice", ICON.list, t("Practice by topic"), pl(knowledge.length, t("{n} question with the reason for each answer", { n: knowledge.length }), t("{n} questions with the reason for each answer", { n: knowledge.length }))),
      tile("#/drills", ICON.search, t("Code lookup drills"), pl(drills.length, t("{n} drill: find the right section", { n: drills.length }), t("{n} drills: find the right section", { n: drills.length }))),
      tile("#/flashcards", ICON.cards, t("Flashcards"), [pl(cards.length, t("{n} card", { n: cards.length }), t("{n} cards", { n: cards.length })), due ? t("{n} due", { n: due }) : null].filter(Boolean).join(" · ")),
      tile("#/calc", ICON.calc, t("Calculations"), t("New numbers every time, worked step by step"))),
    h("h2", { class: "sec" }, t("Review")),
    h("div", { class: "rowtiles" },
      rowTile("#/mistakes", icon(ICON.cross, "ic bad"), t("Review my mistakes"), missed ? t("{n} answered wrong last time", { n: missed }) : t("Nothing to review right now")),
      rowTile("#/bookmarks", icon(ICON.bookmark), t("Bookmarks"), marked ? pl(marked, t("{n} saved question", { n: marked }), t("{n} saved questions", { n: marked })) : t("No saved questions yet")),
      rowTile("#/law", icon(ICON.book), t("State law"), cfg.state_law?.optional ? optionalLabel()
        : pl(law.items.length, t("On your exam · {n} question", { n: law.items.length }), t("On your exam · {n} questions", { n: law.items.length })))));
}

// ---------- progress ----------
const dateText = (ms) => new Date(ms).toLocaleDateString(currentLang(), { year: "numeric", month: "short", day: "numeric" });

export async function progress(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const stats = st.topicStats().sort((a, b) => a.accuracy - b.accuracy || topicLabel(ctx, a.key).localeCompare(topicLabel(ctx, b.key)));
  const seen = sum(stats.map((s) => s.seen)); const right = sum(stats.map((s) => s.correct));
  const weak = st.weakTopics().slice(0, 3);
  const pass = passPct(cfg); const acc = pct(right, seen); const gap = pass != null ? acc - pass : null;
  // With a published pass mark, a bar is green at or above it and red below. Without one, the old bands apply.
  const tone = (s) => (pass != null ? (pct(s.correct, s.seen) >= pass ? "high" : "low") : s.accuracy < WEAK_BELOW ? "low" : s.accuracy >= 0.85 ? "high" : "");
  const gapText = () => { const n = Math.abs(gap); return gap > 0 ? pl(n, t("{n} point above the pass mark", { n }), t("{n} points above the pass mark", { n })) : pl(n, t("{n} point below the pass mark", { n }), t("{n} points below the pass mark", { n })); };
  const stat = (label, value, sub) => h("div", { class: "card" }, h("span", { class: "kicker" }, label), h("b", null, value), sub ? h("span", { class: "sub" }, sub) : null);
  const last = st.mocks[0];
  return h("div", null, h("h1", null, t("Where you stand")),
    pass != null ? h("p", { class: "lead muted" }, eachPart(cfg) ? t("You need {pass}% on each part to pass in {state}.", { pass, state: cfg.state_name }) : t("You need {pass}% to pass in {state}.", { pass, state: cfg.state_name })) : null,
    h("div", { class: "stats" },
      stat(t("Overall accuracy"), seen ? `${acc}%` : "–", !seen ? t("No questions answered yet") : gap == null ? null : gap === 0 ? t("Right at the pass mark") : gapText()),
      stat(t("Questions answered"), seen, seen ? pl(stats.length, t("across {n} topic", { n: stats.length }), t("across {n} topics", { n: stats.length })) : null),
      stat(t("Practice exams taken"), st.mocks.length, last ? (last.passed ? t("Last one: pass") : t("Last one: fail")) : t("None yet"))),
    h("div", { class: "split" },
      h("section", { class: "card pad wide" },
        h("div", { class: "cardhead" }, h("h2", null, t("Accuracy by topic")), pass != null && stats.length ? h("span", { class: "small muted" }, h("i", { class: "passline key", "aria-hidden": "true" }), t("Line = {pass}% pass mark", { pass })) : null),
        stats.length ? stats.map((s) => h("div", { class: "trow" },
          h("span", { class: "name" }, topicLabel(ctx, s.key), h("small", null, t("{correct} of {seen} correct", { correct: s.correct, seen: s.seen }))),
          h("span", { class: "track" }, h("span", { class: `meter ${tone(s)}` }, h("i", { style: `width:${pct(s.correct, s.seen)}%` })),
            pass != null ? h("i", { class: "passline", style: `left:${pass}%`, "aria-hidden": "true" }) : null),
          h("span", { class: `val num ${tone(s)}` }, `${pct(s.correct, s.seen)}%`)))
          : h("p", { class: "muted" }, t("Answer some questions and your accuracy by topic will show here."))),
      h("section", { class: "card pad soft side" }, h("h2", null, t("Work on these next")),
        weak.length ? [h("p", { class: "muted" }, weak.length === 1 ? t("Your weakest topic.") : weak.length === 2 ? t("Your two weakest topics.") : t("Your three weakest topics.")),
          h("div", { class: "next" }, weak.map((s) => h("a", { href: practiceHref(s.key) }, h("span", null, topicLabel(ctx, s.key)), h("span", { class: "num" }, `${pct(s.correct, s.seen)}% ›`))))]
          : h("p", { class: "muted" }, t("Nothing yet. A topic shows here once you have answered at least {n} questions in it and are under {pct}%.", { n: WEAK_MIN_ATTEMPTS, pct: Math.round(WEAK_BELOW * 100) })))),
    h("h2", { class: "sec" }, t("Practice exam history")),
    st.mocks.length ? h("ul", { class: "list" }, st.mocks.map((m) => linkRow(`#/mock/result/${m.id}`, t("{state} practice exam {n}", { state: m.state, n: m.index + 1 }),
      `${dateText(m.date)} · ${m.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")}`, m.passed ? t("Pass") : t("Fail"))))
      : h("p", { class: "muted" }, t("No practice exams finished yet.")));
}

// ---------- settings ----------
let versionTaps = 0;
export async function settings(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const tap = () => { if (++versionTaps >= 7) { versionTaps = 0; st.setDev(!st.dev); ctx.rerender(); } };
  // Exam date and calculation feel. The focus and the daily target follow from them.
  const plan = st.plan;
  const savePlan = () => { if (when.value && feel.value) { st.setPlan({ ...(plan || {}), examWhen: when.value, calcFeel: feel.value }); ctx.rerender(); } };
  const select = (id, list, value) => h("select", { id, onchange: savePlan }, value ? null : h("option", { value: "" }, t("Choose one")),
    list.map(([v, label]) => h("option", { value: v, selected: v === value }, t(label))));
  const when = select("plan-when", EXAM_WHEN, plan?.examWhen), feel = select("plan-feel", CALC_FEEL, plan?.calcFeel);
  return h("div", { class: "narrow" }, h("h1", null, t("Account and settings")),
    h("h2", null, t("State")),
    h("ul", { class: "list" }, linkRow("#/onboarding", cfg.state_name, examShape(cfg), t("Change"))),
    h("details", { class: "card" }, h("summary", { style: "cursor:pointer;font-weight:600;min-height:28px" }, t("{state} exam details", { state: cfg.state_name })), examFacts(cfg)),
    h("h2", null, t("Language")),
    h("div", { class: "card" },
      h("div", { class: "si-form" },
        h("div", { class: "si-field" }, h("label", { for: "lang" }, t("Language of the app and the questions")), langSelect((code) => ctx.setLanguage(code, "settings"), "lang"))),
      h("p", { class: "small muted" }, t("Saved as your default on this device. Your progress and bookmarks stay the same."))),
    h("h2", null, t("Study plan")),
    h("div", { class: "card" },
      h("div", { class: "si-form" },
        h("div", { class: "si-field" }, h("label", { for: "plan-when" }, t("When is your exam?")), when),
        h("div", { class: "si-field" }, h("label", { for: "plan-feel" }, t("How do the calculations feel?")), feel)),
      h("p", { class: "small muted" }, plan ? t("Focus: {focus} · {n} questions a day", { focus: planFocus(ctx, plan).label, n: plan.dailyTarget }) : t("Answer both to get a plan on your Study screen."))),
    st.dev ? [h("h2", null, t("Developer")), h("div", { class: "card" },
      h("label", { class: "field" }, h("input", { type: "checkbox", checked: true, onchange: () => { st.setDev(false); ctx.rerender(); } }), t("Show needs-review items")),
      h("p", { class: "small muted" }, t("Items flagged for expert review are included everywhere, in practice and in practice exams. Turn off for normal use.")))] : null,
    h("h2", null, t("Account")),
    h("div", { class: "card" },
      h("dl", { class: "facts stack" },
        h("div", null, h("dt", null, t("Signed in as")), h("dd", null, h("b", null, (ctx.auth.user && ctx.auth.user.email) || t("Your account")))),
        ctx.access.enforced ? h("div", null, h("dt", null, t("Plan")), h("dd", null, planLabel(ctx.access.info), " · ", h("a", { class: "lnk", href: "#/upgrade/settings" }, ctx.access.paid ? t("See plans") : t("Upgrade")),
          ctx.access.info.plan === "monthly" && ctx.access.cfg.portalUrl ? [" · ", h("a", { class: "lnk", href: ctx.access.cfg.portalUrl }, t("Manage or cancel"))] : null)) : null),
      h("div", { class: "btns fit" },
        h("button", { class: "btn", type: "button", onclick: async () => { await ctx.auth.signOut(); ctx.go("#/signin"); } }, t("Sign out")),
        h("button", { class: "btn danger", type: "button", onclick: async (e) => {
          if (!confirm(t("Delete your account? This removes your account and email from our records and cannot be undone."))) return;
          e.target.disabled = true;
          try { await ctx.auth.deleteAccount(); ctx.go("#/signin"); } catch (err) { e.target.disabled = false; alert(t("Could not delete the account. {error}", { error: err.message })); }
        } }, t("Delete account")))),
    h("h2", null, t("Progress")),
    h("div", { class: "card" }, h("p", { class: "small muted" }, t("Progress is saved only in this browser, on this device. It is not sent to our servers.")),
      h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm(t("Erase all progress, flashcard boxes and practice exam history on this device? Your bookmarks are kept."))) { st.reset(); ctx.rerender(); } } }, t("Reset progress"))),
    h("h2", null, t("About")),
    h("div", { class: "card" }, h("h3", null, APP_NAME),
      h("p", { class: "small" }, t("All questions, drills, flashcards and explanations are original. Code references are citations only; look up the section in your own code book.")),
      h("p", { class: "small" }, t("Exam formats come from each state's official candidate bulletin. Vendors and code editions change, so check the current bulletin before you book.")),
      h("p", { class: "small", id: "disclaimer" }, DISCLAIMER),
      h("button", { class: "version", type: "button", onclick: tap }, st.dev ? t("Version {v} (developer)", { v: VERSION }) : t("Version {v}", { v: VERSION }))));
}
