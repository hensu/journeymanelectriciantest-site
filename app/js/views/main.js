import { h, pct, back, linkRow, icon, ICON } from "../dom.js";
import { STATE_CODES, DISCLAIMER, APP_NAME, VERSION, topicLabel, OPTIONAL_LABEL, loadKnowledge, loadDrills, loadFlashcards, loadLawVisible } from "../data.js";
import { dueIds } from "../lib/leitner.js";
import { WEAK_MIN_ATTEMPTS, WEAK_BELOW } from "../lib/store.js";
import { planLabel } from "./upgrade.js";
import { FREE_DAILY, dayKey } from "../lib/access.js";
import { EXAM_WHEN, CALC_FEEL, FOCUS_MIXED, PLAN_URGENCY, labelOf } from "../lib/plan.js";
import { TYPE_LABELS, DIFFICULTIES } from "../lib/generators.js";
import { calcAvailable } from "./practice.js";
import { track } from "../lib/analytics.js";

const NOT_PUBLISHED = "Not published";
const sum = (a) => a.reduce((s, x) => s + x, 0);

export function passText(sec) {
  if (sec.pass_score != null) return `${sec.pass_score} of ${sec.items_scored} correct` + (sec.pass_percent != null ? ` (${sec.pass_percent}%)` : "");
  if (sec.pass_percent != null) return `${sec.pass_percent}% of scored questions`;
  return NOT_PUBLISHED;
}
export function examShape(cfg) {
  const total = sum(cfg.sections.map((s) => s.items_total || 0));
  const mins = cfg.sections.every((s) => s.time_limit_min != null) ? sum(cfg.sections.map((s) => s.time_limit_min)) : null;
  return [`${total} questions`, cfg.sections.length > 1 ? `${cfg.sections.length} timed sections` : null, mins != null ? `${mins} min` : null, `NEC ${cfg.nec_edition}`].filter(Boolean).join(" · ");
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
  h("dd", null, value ?? NOT_PUBLISHED, notes.filter(Boolean).map((n) => h("span", { class: "small muted" }, n))));

// Exam facts straight from the state file. A null fact shows its note; nothing is guessed.
export function examFacts(cfg) {
  const multi = cfg.sections.length > 1;
  const f = cfg.format || {}; const law = cfg.state_law || {}; const rt = cfg.retake || {};
  const book = f.open_book === true ? "Open book" : f.open_book === false ? "Closed book" : null;
  const refs = Array.isArray(f.references) && f.references.length ? h("ul", null, f.references.map((r) => h("li", null, r))) : null;
  const out = [h("dl", { class: "facts card" },
    fact("Exam", cfg.exam_name), fact("Vendor", cfg.exam_provider), fact("Regulator", cfg.regulator),
    fact("NEC edition", cfg.nec_edition, cfg.nec_edition_note),
    multi ? fact("Sections", `${cfg.sections.length}, each timed separately`, cfg.pass_rule === "each_section" ? "You must pass each section." : cfg.pass_rule === "total" ? "Pass or fail is decided on the combined score." : null) : null)];
  for (const s of cfg.sections) {
    const unscored = s.items_unscored != null ? `${s.items_scored} scored + ${s.items_unscored} unscored` : s.items_scored !== s.items_total ? `${s.items_scored} scored` : null;
    out.push(multi ? h("h2", null, s.title) : null, h("dl", { class: "facts card" },
      fact("Questions", s.items_total, unscored, s.unscored_note, s.outline_note),
      fact("Time limit", s.time_limit_min != null ? `${s.time_limit_min} minutes` : null, s.time_note),
      fact("Pass mark", passText(s), s.scoring_note)));
  }
  out.push(h("h2", null, "Good to know"), h("dl", { class: "facts card" },
    fact("References", book, f.reference_rules, refs),
    fact("Calculator", f.calculator),
    fact("State law", law.in_exam ? "On the exam" : "Not on the exam", law.note),
    fact("Retake", rt.waiting_period, rt.attempt_limit, rt.fee_usd != null ? `Retake fee: $${rt.fee_usd}` : null, rt.note),
    cfg.practical_exam?.exists ? fact("Practical exam", "Not covered by this app", cfg.practical_exam.description) : null));
  if (cfg.unknowns?.length) out.push(h("div", { class: "note" }, h("b", null, "Not published by the official sources"), h("ul", { style: "margin:6px 0 0;padding-left:18px" }, cfg.unknowns.map((u) => h("li", null, u)))));
  if (cfg.sources?.length) out.push(h("p", { class: "small muted" }, "Sources: ", cfg.sources.map((s) => `${s.title} (checked ${s.accessed})`).join("; "), ". Check the current bulletin before you book."));
  return out;
}

// ---------- onboarding ----------
export async function onboarding(ctx, code) {
  const first = !ctx.cfg;
  if (code && ctx.states[code]) {
    const cfg = ctx.states[code];
    const use = () => { ctx.store.setState(code); track("state_selected", { state: code }); ctx.go("#/"); };
    ctx.keys = (e) => { if (e.key === "Enter") { e.preventDefault(); use(); } };
    return h("div", { class: "narrow" }, back("#/onboarding", "All states"), h("p", { class: "eyebrow" }, cfg.license), h("h1", null, cfg.state_name),
      h("p", { class: "muted" }, examShape(cfg)),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, `Study for ${cfg.state_name}`)),
      examFacts(cfg),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, `Study for ${cfg.state_name}`)));
  }
  if (first) track("onboarding_shown");
  return h("div", { class: "narrow" },
    first ? h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), h("div", null, h("b", null, "Journeyman Electrician Test"), h("span", null, "Exam prep and practice tests")))
      : back("#/settings", "Settings"),
    h("h1", null, first ? "Which state are you testing in?" : "Change state"),
    h("p", { class: "muted" }, "Questions, practice exams and state law follow your state's exam and code edition. You can change this later in Settings."),
    h("ul", { class: "list" }, STATE_CODES.map((c) => ctx.states[c]).map((cfg) =>
      linkRow(`#/onboarding/${cfg.state}`, cfg.state_name, examShape(cfg), cfg.state === ctx.store.state ? "Current" : null))));
}

// ---------- home ----------
const practiceHref = (key) => (key === "LAW" ? "#/law" : key === "THEORY" ? "#/calc" : `#/practice/topic/${key}`);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const tile = (href, d, title, sub) => h("a", { class: "tile", href }, h("span", { class: "ib" }, icon(d)),
  h("span", null, h("b", null, title), h("span", { class: "sub" }, sub)));
const rowTile = (href, ic, title, sub) => h("a", { class: "rowtile", href }, ic,
  h("span", { class: "grow" }, h("b", null, title), h("span", { class: "sub" }, sub)), icon(ICON.arrow, "ic go"));


// What the plan's focus is called and where its practice starts: one calculation type, all calculations, or mixed practice.
// A type this state cannot show at any difficulty falls back to all calculations.
export function planFocus(ctx, plan) {
  if (plan.focus === FOCUS_MIXED) return { label: "Mixed practice", href: "#/practice/topic/mixed" };
  const level = plan.calcFeel === "none" ? "easy" : "medium";
  const d = TYPE_LABELS[plan.focus] ? [level, ...DIFFICULTIES].find((x) => calcAvailable(ctx, plan.focus, x)) : null;
  return d ? { label: TYPE_LABELS[plan.focus], href: `#/calc/${plan.focus}/${d}`, type: true } : { label: "Calculations", href: `#/calc/mixed/${level}` };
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
    hero = [h("p", { class: "kicker" }, "Pick up where you left off"), h("h1", null, `${ac.state_name} practice exam ${active.index + 1}`),
      h("p", { class: "muted" }, [ac.sections.length > 1 && sec ? sec.title : null, active.phase === "run" ? `Question ${active.pos + 1}` : "Not started yet", "your place is saved"].filter(Boolean).join(" · ")),
      go("#/mock/run", "Keep going")];
  } else if (lastKey) {
    const t = st.data.topics[lastKey];
    const group = lastKey === "LAW" ? law.items : knowledge.filter((q) => q.topic_code === lastKey);
    const done = group.filter((q) => st.itemResult(q.id) !== undefined).length;
    hero = [h("p", { class: "kicker" }, "Pick up where you left off"), h("h1", null, topicLabel(ctx, lastKey)),
      h("p", { class: "muted" }, [group.length ? `${done} of ${plural(group.length, "question")} answered` : null, `${t.correct} of ${t.seen} correct so far`].filter(Boolean).join(" · ")),
      group.length ? h("div", { class: "meter big" }, h("i", { style: `width:${pct(done, group.length)}%` })) : null,
      go(practiceHref(lastKey), "Keep going")];
  } else {
    hero = [h("p", { class: "kicker" }, "Start here"), h("h1", null, "Start practicing"),
      h("p", { class: "muted" }, "Short sets of 10 questions. Every answer tells you why."),
      go("#/practice", "Start practicing")];
  }

  const mins = totalMins(cfg); const pass = passPct(cfg);
  const left = ctx.access.unlimited ? null : ctx.access.questionsLeft(st);
  const plan = st.plan; const focus = plan ? planFocus(ctx, plan) : null;
  return h("div", { class: "home" },
    h("a", { class: "statepill phone", href: "#/onboarding", "aria-label": `${cfg.state_name}, ${cfg.nec_edition} code. Change state` }, `${cfg.state_name} · ${cfg.nec_edition} code`),
    plan ? h("section", { class: "card pad plan" }, h("h2", { class: "kicker" }, "Your plan"),
      PLAN_URGENCY[plan.examWhen] ? h("p", { class: "note" }, PLAN_URGENCY[plan.examWhen]) : null,
      planTiles([`${Math.min(st.answeredOn(dayKey(Date.now())), plan.dailyTarget)} of ${plan.dailyTarget}`, "questions today"], [labelOf(EXAM_WHEN, plan.examWhen), "exam window"], [focus.label, "focus"]),
      h("p", { class: "cta" }, h("a", { class: "btn primary", href: focus.href }, "Start today's practice", icon(ICON.arrow)))) : null,
    h("div", { class: "herorow" },
      h("section", { class: "card pad hero" }, hero),
      h("section", { class: "card pad exam" }, h("p", { class: "kicker" }, "Your exam"), h("h2", null, cfg.exam_name),
        h("div", { class: "nums" },
          h("div", null, h("b", null, sum(cfg.sections.map((s) => s.items_total || 0))), h("span", null, "questions")),
          mins != null ? h("div", null, h("b", null, fmtMins(mins)), h("span", null, "time limit")) : null,
          pass != null ? h("div", null, h("b", null, `${pass}%`), h("span", null, eachPart(cfg) ? "to pass each part" : "to pass")) : null),
        pass == null ? h("p", { class: "small muted" }, cfg.sections.map((s) => `${cfg.sections.length > 1 ? s.title + ": " : "Pass mark: "}${passText(s)}`).join(" · ")) : null,
        h("p", { class: "small muted" }, `${cfg.exam_provider} · NEC ${cfg.nec_edition}`),
        h("p", null, h("a", { class: "strong", href: "#/mock" }, "Take a practice exam")))),
    left == null ? null : h("div", { class: "freebar" },
      h("div", { class: "grow" }, h("p", null, `Free plan: ${left} of ${FREE_DAILY} questions left today`),
        h("div", { class: "meter ink" }, h("i", { style: `width:${pct(FREE_DAILY - left, FREE_DAILY)}%` }))),
      h("a", { class: "strong", href: "#/upgrade/home" }, "Get unlimited practice")),
    h("h2", { class: "sec" }, "Practice"),
    h("div", { class: "tiles" },
      tile("#/practice", ICON.list, "Practice by topic", `${plural(knowledge.length, "question")} with the reason for each answer`),
      tile("#/drills", ICON.search, "Code lookup drills", `${plural(drills.length, "drill")}: find the right section`),
      tile("#/flashcards", ICON.cards, "Flashcards", `${plural(cards.length, "card")}${due ? ` · ${due} due` : ""}`),
      tile("#/calc", ICON.calc, "Calculations", "New numbers every time, worked step by step")),
    h("h2", { class: "sec" }, "Review"),
    h("div", { class: "rowtiles" },
      rowTile("#/mistakes", icon(ICON.cross, "ic bad"), "Review my mistakes", missed ? `${missed} answered wrong last time` : "Nothing to review right now"),
      rowTile("#/bookmarks", icon(ICON.bookmark), "Bookmarks", marked ? `${plural(marked, "saved question")}` : "No saved questions yet"),
      rowTile("#/law", icon(ICON.book), "State law", cfg.state_law?.optional ? OPTIONAL_LABEL : `On your exam · ${plural(law.items.length, "question")}`)));
}

// ---------- progress ----------
const dateText = (ms) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export async function progress(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const stats = st.topicStats().sort((a, b) => a.accuracy - b.accuracy || topicLabel(ctx, a.key).localeCompare(topicLabel(ctx, b.key)));
  const seen = sum(stats.map((t) => t.seen)); const right = sum(stats.map((t) => t.correct));
  const weak = st.weakTopics().slice(0, 3);
  const pass = passPct(cfg); const acc = pct(right, seen); const gap = pass != null ? acc - pass : null;
  // With a published pass mark, a bar is green at or above it and red below. Without one, the old bands apply.
  const tone = (t) => (pass != null ? (pct(t.correct, t.seen) >= pass ? "high" : "low") : t.accuracy < WEAK_BELOW ? "low" : t.accuracy >= 0.85 ? "high" : "");
  const stat = (label, value, sub) => h("div", { class: "card" }, h("span", { class: "kicker" }, label), h("b", null, value), sub ? h("span", { class: "sub" }, sub) : null);
  const last = st.mocks[0];
  return h("div", null, h("h1", null, "Where you stand"),
    pass != null ? h("p", { class: "lead muted" }, `You need ${pass}% ${eachPart(cfg) ? "on each part " : ""}to pass in ${cfg.state_name}.`) : null,
    h("div", { class: "stats" },
      stat("Overall accuracy", seen ? `${acc}%` : "–", !seen ? "No questions answered yet" : gap == null ? null : gap === 0 ? "Right at the pass mark" : `${plural(Math.abs(gap), "point")} ${gap > 0 ? "above" : "below"} the pass mark`),
      stat("Questions answered", seen, seen ? `across ${plural(stats.length, "topic")}` : null),
      stat("Practice exams taken", st.mocks.length, last ? `Last one: ${last.passed ? "pass" : "fail"}` : "None yet")),
    h("div", { class: "split" },
      h("section", { class: "card pad wide" },
        h("div", { class: "cardhead" }, h("h2", null, "Accuracy by topic"), pass != null && stats.length ? h("span", { class: "small muted" }, h("i", { class: "passline key", "aria-hidden": "true" }), `Line = ${pass}% pass mark`) : null),
        stats.length ? stats.map((t) => h("div", { class: "trow" },
          h("span", { class: "name" }, topicLabel(ctx, t.key), h("small", null, `${t.correct} of ${t.seen} correct`)),
          h("span", { class: "track" }, h("span", { class: `meter ${tone(t)}` }, h("i", { style: `width:${pct(t.correct, t.seen)}%` })),
            pass != null ? h("i", { class: "passline", style: `left:${pass}%`, "aria-hidden": "true" }) : null),
          h("span", { class: `val num ${tone(t)}` }, `${pct(t.correct, t.seen)}%`)))
          : h("p", { class: "muted" }, "Answer some questions and your accuracy by topic will show here.")),
      h("section", { class: "card pad soft side" }, h("h2", null, "Work on these next"),
        weak.length ? [h("p", { class: "muted" }, weak.length === 1 ? "Your weakest topic." : `Your ${["two", "three"][weak.length - 2]} weakest topics.`),
          h("div", { class: "next" }, weak.map((t) => h("a", { href: practiceHref(t.key) }, h("span", null, topicLabel(ctx, t.key)), h("span", { class: "num" }, `${pct(t.correct, t.seen)}% ›`))))]
          : h("p", { class: "muted" }, `Nothing yet. A topic shows here once you have answered at least ${WEAK_MIN_ATTEMPTS} questions in it and are under ${Math.round(WEAK_BELOW * 100)}%.`))),
    h("h2", { class: "sec" }, "Practice exam history"),
    st.mocks.length ? h("ul", { class: "list" }, st.mocks.map((m) => linkRow(`#/mock/result/${m.id}`, `${m.state} practice exam ${m.index + 1}`,
      `${dateText(m.date)} · ${m.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")}`, m.passed ? "Pass" : "Fail")))
      : h("p", { class: "muted" }, "No practice exams finished yet."));
}

// ---------- settings ----------
let versionTaps = 0;
export async function settings(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const tap = () => { if (++versionTaps >= 7) { versionTaps = 0; st.setDev(!st.dev); ctx.rerender(); } };
  // Exam date and calculation feel. The focus and the daily target follow from them.
  const plan = st.plan;
  const savePlan = () => { if (when.value && feel.value) { st.setPlan({ ...(plan || {}), examWhen: when.value, calcFeel: feel.value }); ctx.rerender(); } };
  const select = (id, list, value) => h("select", { id, onchange: savePlan }, value ? null : h("option", { value: "" }, "Choose one"),
    list.map(([v, label]) => h("option", { value: v, selected: v === value }, label)));
  const when = select("plan-when", EXAM_WHEN, plan?.examWhen), feel = select("plan-feel", CALC_FEEL, plan?.calcFeel);
  return h("div", { class: "narrow" }, h("h1", null, "Account and settings"),
    h("h2", null, "State"),
    h("ul", { class: "list" }, linkRow("#/onboarding", cfg.state_name, examShape(cfg), "Change")),
    h("details", { class: "card" }, h("summary", { style: "cursor:pointer;font-weight:600;min-height:28px" }, `${cfg.state_name} exam details`), examFacts(cfg)),
    h("h2", null, "Study plan"),
    h("div", { class: "card" },
      h("div", { class: "si-form" },
        h("div", { class: "si-field" }, h("label", { for: "plan-when" }, "When is your exam?"), when),
        h("div", { class: "si-field" }, h("label", { for: "plan-feel" }, "How do the calculations feel?"), feel)),
      h("p", { class: "small muted" }, plan ? `Focus: ${planFocus(ctx, plan).label} · ${plan.dailyTarget} questions a day` : "Answer both to get a plan on your Study screen.")),
    st.dev ? [h("h2", null, "Developer"), h("div", { class: "card" },
      h("label", { class: "field" }, h("input", { type: "checkbox", checked: true, onchange: () => { st.setDev(false); ctx.rerender(); } }), "Show needs-review items"),
      h("p", { class: "small muted" }, "Items flagged for expert review are included everywhere, in practice and in practice exams. Turn off for normal use."))] : null,
    h("h2", null, "Account"),
    h("div", { class: "card" },
      h("dl", { class: "facts stack" },
        h("div", null, h("dt", null, "Signed in as"), h("dd", null, h("b", null, (ctx.auth.user && ctx.auth.user.email) || "Your account"))),
        ctx.access.enforced ? h("div", null, h("dt", null, "Plan"), h("dd", null, planLabel(ctx.access.info), " · ", h("a", { class: "lnk", href: "#/upgrade/settings" }, ctx.access.paid ? "See plans" : "Upgrade"),
          ctx.access.info.plan === "monthly" && ctx.access.cfg.portalUrl ? [" · ", h("a", { class: "lnk", href: ctx.access.cfg.portalUrl }, "Manage or cancel")] : null)) : null),
      h("div", { class: "btns fit" },
        h("button", { class: "btn", type: "button", onclick: async () => { await ctx.auth.signOut(); ctx.go("#/signin"); } }, "Sign out"),
        h("button", { class: "btn danger", type: "button", onclick: async (e) => {
          if (!confirm("Delete your account? This removes your account and email from our records and cannot be undone.")) return;
          e.target.disabled = true;
          try { await ctx.auth.deleteAccount(); ctx.go("#/signin"); } catch (err) { e.target.disabled = false; alert(`Could not delete the account. ${err.message}`); }
        } }, "Delete account"))),
    h("h2", null, "Progress"),
    h("div", { class: "card" }, h("p", { class: "small muted" }, "Progress is saved only in this browser, on this device. It is not sent to our servers."),
      h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm("Erase all progress, flashcard boxes and practice exam history on this device? Your bookmarks are kept.")) { st.reset(); ctx.rerender(); } } }, "Reset progress")),
    h("h2", null, "About"),
    h("div", { class: "card" }, h("h3", null, APP_NAME),
      h("p", { class: "small" }, "All questions, drills, flashcards and explanations are original. Code references are citations only; look up the section in your own code book."),
      h("p", { class: "small" }, "Exam formats come from each state's official candidate bulletin. Vendors and code editions change, so check the current bulletin before you book."),
      h("p", { class: "small", id: "disclaimer" }, DISCLAIMER),
      h("button", { class: "version", type: "button", onclick: tap }, `Version ${VERSION}${st.dev ? " (developer)" : ""}`)));
}
