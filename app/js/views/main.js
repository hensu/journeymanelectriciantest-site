import { h, pct, back, linkRow } from "../dom.js";
import { STATE_CODES, DISCLAIMER, APP_NAME, VERSION, topicLabel, OPTIONAL_LABEL } from "../data.js";
import { WEAK_MIN_ATTEMPTS, WEAK_BELOW } from "../lib/store.js";
import { planLabel } from "./upgrade.js";
import { FREE_DAILY } from "../lib/access.js";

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
    const use = () => { ctx.store.setState(code); ctx.go("#/"); };
    ctx.keys = (e) => { if (e.key === "Enter") { e.preventDefault(); use(); } };
    return h("div", { class: "narrow" }, back("#/onboarding", "All states"), h("p", { class: "eyebrow" }, cfg.license), h("h1", null, cfg.state_name),
      h("p", { class: "muted" }, examShape(cfg)),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, `Study for ${cfg.state_name}`)),
      examFacts(cfg),
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: use }, `Study for ${cfg.state_name}`)));
  }
  return h("div", { class: "narrow" },
    first ? h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), h("div", null, h("b", null, "Journeyman Electrician Test"), h("span", null, "Exam prep and practice tests")))
      : back("#/settings", "Settings"),
    h("h1", null, first ? "Which state are you testing in?" : "Change state"),
    h("p", { class: "muted" }, "Questions, mock exams and state law follow your state's exam and code edition. You can change this later in Settings."),
    h("ul", { class: "list" }, STATE_CODES.map((c) => ctx.states[c]).map((cfg) =>
      linkRow(`#/onboarding/${cfg.state}`, cfg.state_name, examShape(cfg), cfg.state === ctx.store.state ? "Current" : null))));
}

// ---------- home ----------
export async function home(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const stats = st.topicStats(); const seen = sum(stats.map((t) => t.seen)); const right = sum(stats.map((t) => t.correct));
  const weak = st.weakTopics()[0];
  const active = st.activeMock;
  const last = st.mocks.find((m) => m.state === cfg.state);
  return h("div", null,
    h("div", { class: "brand" }, h("img", { src: "icon.svg", alt: "" }), h("div", null, h("b", null, "Journeyman Electrician Test"), h("span", null, "Exam prep and practice tests"))),
    ctx.access.unlimited ? null : h("p", { class: "note" }, `Free plan: ${ctx.access.questionsLeft(st)} of ${FREE_DAILY} practice questions left today. `, h("a", { href: "#/upgrade" }, "Unlock everything")),
    h("div", { class: "cols" }, h("div", null,
    h("div", { class: "card" }, h("p", { class: "eyebrow" }, cfg.state_name), h("h3", null, cfg.exam_name),
      h("p", { class: "muted small" }, `${cfg.exam_provider} · ${examShape(cfg)}`),
      h("p", { class: "small" }, cfg.sections.map((s) => `${cfg.sections.length > 1 ? s.title + ": " : "Pass mark: "}${passText(s)}`).join(" · "))),
    active ? h("div", { class: "note" }, h("b", null, `Mock exam in progress (${active.state} mock ${active.index + 1})`),
      h("div", { class: "btns", style: "margin-bottom:4px" }, h("a", { class: "btn primary", href: "#/mock/run" }, "Resume mock"))) : null,
    h("div", { class: "stat" },
      h("div", null, h("b", null, seen), h("span", null, "questions answered")),
      h("div", null, h("b", null, seen ? `${pct(right, seen)}%` : "–"), h("span", null, "overall accuracy")),
      h("div", null, h("b", null, last ? (last.passed ? "Pass" : "Fail") : "–"), h("span", null, "last mock")))),
    h("ul", { class: "list" },
      weak ? linkRow(practiceHref(weak.key), `Work on ${topicLabel(ctx, weak.key)}`, `Your weakest topic: ${pct(weak.correct, weak.seen)}% correct`) : null,
      linkRow("#/practice", "Practice by topic", "Questions with explanations and code references"),
      linkRow("#/drills", "Code-lookup drills", "Find the section that covers a situation"),
      linkRow("#/flashcards", "Flashcards", "Terms and numbers to know"),
      linkRow("#/calc", "Calculations", "Generated problems with worked steps"),
      linkRow("#/law", "State law", cfg.state_law?.optional ? OPTIONAL_LABEL : `On your exam`),
      linkRow("#/mock", "Mock exam", "Full-length, timed, scored like the real exam"))));
}

const practiceHref = (key) => (key === "LAW" ? "#/law" : key === "THEORY" ? "#/calc" : `#/practice/topic/${key}`);

// ---------- progress ----------
const dateText = (ms) => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export async function progress(ctx) {
  const st = ctx.store; const stats = st.topicStats().sort((a, b) => topicLabel(ctx, a.key).localeCompare(topicLabel(ctx, b.key)));
  const seen = sum(stats.map((t) => t.seen)); const right = sum(stats.map((t) => t.correct));
  const weak = st.weakTopics();
  const meter = (t) => h("div", { class: `meter ${t.accuracy < WEAK_BELOW ? "low" : t.accuracy >= 0.85 ? "high" : ""}` }, h("i", { style: `width:${pct(t.correct, t.seen)}%` }));
  return h("div", null, h("h1", null, "Progress"),
    h("div", { class: "stat" },
      h("div", null, h("b", null, seen), h("span", null, "questions answered")),
      h("div", null, h("b", null, seen ? `${pct(right, seen)}%` : "–"), h("span", null, "overall accuracy")),
      h("div", null, h("b", null, st.mocks.length), h("span", null, "mocks finished"))),
    h("div", { class: "cols" }, h("div", null,
    h("h2", null, "Weak topics"),
    weak.length ? h("ul", { class: "list" }, weak.map((t) => linkRow(practiceHref(t.key), topicLabel(ctx, t.key), `${t.correct} of ${t.seen} correct`, `${pct(t.correct, t.seen)}%`)))
      : h("p", { class: "muted" }, `No weak topics yet. A topic shows here once you have answered at least ${WEAK_MIN_ATTEMPTS} questions in it and are under ${Math.round(WEAK_BELOW * 100)}%.`),
    h("h2", null, "Mock history"),
    st.mocks.length ? h("ul", { class: "list" }, st.mocks.map((m) => linkRow(`#/mock/result/${m.id}`, `${m.state} mock ${m.index + 1}`,
      `${dateText(m.date)} · ${m.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")}`, m.passed ? "Pass" : "Fail")))
      : h("p", { class: "muted" }, "No mock exams finished yet.")),
    h("div", null, h("h2", null, "Accuracy by topic"),
    stats.length ? h("div", { class: "card" }, stats.map((t) => h("div", { style: "padding:8px 0" },
      h("div", { style: "display:flex;justify-content:space-between;gap:12px" }, h("span", null, topicLabel(ctx, t.key)), h("span", { class: "num muted" }, `${t.correct}/${t.seen} · ${pct(t.correct, t.seen)}%`)), meter(t))))
      : h("p", { class: "muted" }, "Answer some questions and your accuracy by topic will show here."))));
}

// ---------- settings ----------
let versionTaps = 0;
export async function settings(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const tap = () => { if (++versionTaps >= 7) { versionTaps = 0; st.setDev(!st.dev); ctx.rerender(); } };
  return h("div", { class: "narrow" }, h("h1", null, "Settings"),
    h("h2", null, "State"),
    h("ul", { class: "list" }, linkRow("#/onboarding", cfg.state_name, examShape(cfg), "Change")),
    h("details", { class: "card" }, h("summary", { style: "cursor:pointer;font-weight:600;min-height:28px" }, `${cfg.state_name} exam details`), examFacts(cfg)),
    st.dev ? [h("h2", null, "Developer"), h("div", { class: "card" },
      h("label", { class: "field" }, h("input", { type: "checkbox", checked: true, onchange: () => { st.setDev(false); ctx.rerender(); } }), "Show needs-review items"),
      h("p", { class: "small muted" }, "Items flagged for expert review are included everywhere, in practice and in mocks. Turn off for normal use."))] : null,
    h("h2", null, "Account"),
    h("div", { class: "card" }, h("p", { class: "small" }, ctx.auth.user && ctx.auth.user.email ? `Signed in as ${ctx.auth.user.email}` : "Signed in"),
      ctx.access.enforced ? h("p", { class: "small" }, planLabel(ctx.access.info), " · ", h("a", { href: "#/upgrade" }, ctx.access.paid ? "Plans" : "Upgrade"),
        ctx.access.info.plan === "monthly" && ctx.access.cfg.portalUrl ? [" · ", h("a", { href: ctx.access.cfg.portalUrl }, "Manage or cancel")] : null) : null,
      h("div", { class: "btns" },
        h("button", { class: "btn", type: "button", onclick: async () => { await ctx.auth.signOut(); ctx.go("#/signin"); } }, "Sign out"),
        h("button", { class: "btn danger", type: "button", onclick: async (e) => {
          if (!confirm("Delete your account? This removes your account and email from our records and cannot be undone.")) return;
          e.target.disabled = true;
          try { await ctx.auth.deleteAccount(); ctx.go("#/signin"); } catch (err) { e.target.disabled = false; alert(`Could not delete the account. ${err.message}`); }
        } }, "Delete account"))),
    h("h2", null, "Progress"),
    h("div", { class: "card" }, h("p", { class: "small muted" }, "Progress is saved only in this browser, on this device. It is not sent to our servers."),
      h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm("Erase all progress, flashcard boxes and mock history on this device? Your bookmarks are kept.")) { st.reset(); ctx.rerender(); } } }, "Reset progress")),
    h("h2", null, "About"),
    h("div", { class: "card" }, h("h3", null, APP_NAME),
      h("p", { class: "small" }, "All questions, drills, flashcards and explanations are original. Code references are citations only; look up the section in your own code book."),
      h("p", { class: "small" }, "Exam formats come from each state's official candidate bulletin. Vendors and code editions change, so check the current bulletin before you book."),
      h("p", { class: "small", id: "disclaimer" }, DISCLAIMER),
      h("button", { class: "version", type: "button", onclick: tap }, `Version ${VERSION}${st.dev ? " (developer)" : ""}`)));
}
