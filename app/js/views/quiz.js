// Shared question rendering and the practice session runner.
import { h, mount, pct, back, icon, ICON } from "../dom.js";
import { RNG } from "../lib/rng.js";
import { FREE_DAILY, dayKey } from "../lib/access.js";
import { limitCard } from "./upgrade.js";
import { reportHref } from "../lib/report.js";
import { VERSION } from "../data.js";
import { track, onLeave } from "../lib/analytics.js";

const LETTERS = ["A", "B", "C", "D"];

// Normalise any item (knowledge, drill, state law, generated calculation) for display.
// References are shown as citations only: "See 210.8(A)".
export function toQ(item) {
  if (item.type === "drill") {
    return { id: item.id, topicKey: item.topic_code, tag: item.topic, lead: "Which code section covers this?", prompt: item.situation,
      options: item.options, correct: item.correct, explanation: "", hint: item.hint, cite: item.correct_ref };
  }
  if (item.type === "state_law") {
    return { id: item.id, topicKey: "LAW", tag: "State law", prompt: item.stem, options: item.options, correct: item.correct,
      explanation: item.explanation, cite: item.legal_ref };
  }
  if (Array.isArray(item.steps)) {
    return { id: item.id ?? null, topicKey: item.topic_code, tag: `Calculation · ${item.difficulty}`, prompt: item.stem, options: item.options,
      correct: item.correct, explanation: item.explanation, steps: item.steps, cite: (item.nec_refs || []).join("; ") };
  }
  return { id: item.id, topicKey: item.topic_code, tag: item.subtopic && item.subtopic !== item.topic ? `${item.topic} · ${item.subtopic}` : item.topic,
    prompt: item.stem, options: item.options, correct: item.correct, explanation: item.explanation, cite: item.nec_ref };
}

// Pick n items for a session: never-answered first, then last-answered-wrong, then the rest.
export function pickSession(items, store, n = 10) {
  const rng = new RNG();
  const rank = (q) => { const r = store.itemResult(q.id); return r === undefined ? 0 : r === 0 ? 1 : 2; };
  return rng.shuffle([...items]).sort((a, b) => rank(a) - rank(b)).slice(0, n);
}

// Option buttons. reveal: show right/wrong marks. onPick(letter) when not revealed.
export function optionList(q, { picked = null, reveal = false, onPick = null } = {}) {
  return h("ul", { class: "opts" }, LETTERS.map((l) => {
    let cls = "opt", mark = null;
    if (reveal) {
      if (l === q.correct) { cls += " right"; mark = l === picked ? "Correct" : "Correct answer"; }
      else if (l === picked) { cls += " wrong"; mark = "Your answer"; }
    } else if (l === picked) cls += " selected";
    return h("li", null, h("button", { class: cls, type: "button", disabled: reveal || !onPick, "aria-pressed": l === picked ? "true" : "false", onclick: () => onPick && onPick(l) },
      h("span", { class: "key" }, l), h("span", null, q.options[l]), mark ? h("span", { class: "mark" }, mark) : null));
  }));
}

export function explain(q) {
  return [
    q.steps ? h("ol", { class: "steps" }, q.steps.map((s) => h("li", null, s))) : null,
    q.explanation ? h("p", null, q.explanation) : null,
    q.cite ? h("p", { class: "cite" }, `See ${q.cite}`) : null,
  ];
}

// Right or wrong, then the reason. Shown once a question is answered.
export function feedbackCard(q, picked) {
  return h("div", { class: "feedback card", role: "status" },
    h("p", { class: `verdict ${picked === q.correct ? "good" : "bad"}` }, picked === q.correct ? "Correct" : `Not quite. The answer is ${q.correct}.`),
    explain(q));
}

// Bookmark toggle and (optionally) the report link for a question with a stable id.
// Generated calculation questions have no id and get neither.
export function itemTools(ctx, id, { report = true, state = ctx.store.state } = {}) {
  if (!id) return null;
  const text = (on) => (on ? "★ Bookmarked" : "☆ Bookmark");
  const on = ctx.store.isBookmarked(id);
  const b = h("button", { class: "btn", type: "button", "aria-pressed": String(on), onclick: () => {
    const now = ctx.store.toggleBookmark(id); if (now) track("question_saved"); b.setAttribute("aria-pressed", String(now)); b.textContent = text(now);
  } }, text(on));
  return h("div", { class: "qtools" }, b, report ? h("a", { class: "btn", href: reportHref(id, state, VERSION) }, "Report a problem") : null);
}

export function letterOf(e) {
  const k = e.key.toLowerCase();
  if ("1234".includes(k) && k.length === 1) return LETTERS[Number(k) - 1];
  if ("abcd".includes(k) && k.length === 1) return k.toUpperCase();
  return null;
}

// Runs a practice session. source: { next() -> item or null, total (optional) }. mode and topic are short ids for analytics.
export function quizView(ctx, { title, mode = "practice", topic = "all", eyebrow = null, backHref, source, emptyText = "No questions are available here for your state." }) {
  const root = h("div", { class: "narrow" });
  let n = 0, right = 0, q = null, picked = null;
  let open = false; // a session that has started and not finished yet
  const count = source.total || 0;
  const leave = () => { if (open) { open = false; track("quiz_abandoned", { mode, answered: n + (picked !== null ? 1 : 0), count }); } };

  function summary() {
    if (open) { open = false; track("quiz_completed", { mode, score_pct: pct(right, n), count: n }); }
    ctx.keys = (e) => { if (e.key === "Enter") ctx.rerender(); };
    mount(root, back(backHref, "Back"), h("h1", null, n ? "Session complete" : title),
      n ? h("div", { class: "card result" }, h("p", { class: "big num" }, `${right} / ${n}`), h("p", { class: "muted" }, `${pct(right, n)}% correct`))
        : h("p", { class: "muted" }, emptyText),
      h("div", { class: "btns" }, n ? h("button", { class: "btn primary", type: "button", onclick: () => ctx.rerender() }, "Practice again") : null,
        h("a", { class: "btn", href: backHref }, "Done")));
  }

  function show() {
    const total = source.total;
    const answered = picked !== null;
    const fb = answered ? feedbackCard(q, picked) : null;
    let hintBox = null;
    if (q.hint && !answered) {
      hintBox = h("p", null, h("button", { class: "btn", type: "button", onclick: (e) => e.currentTarget.replaceWith(h("span", { class: "note", style: "display:block" }, q.hint)) }, "Show hint"));
    }
    mount(root, 
      h("div", { class: "qhead" }, back(backHref, "End"),
        total ? h("div", { class: "bar" }, h("i", { style: `width:${Math.round(100 * (n + (answered ? 1 : 0)) / total)}%` })) : h("span", { class: "grow" }),
        h("span", { class: "muted small num" }, total ? `${n + 1} of ${total}` : `Question ${n + 1}`)),
      eyebrow ? h("p", { class: "eyebrow" }, eyebrow) : null,
      h("p", { class: "kicker" }, n ? `${q.tag} · ${right} of ${n} correct` : q.tag),
      q.lead ? h("p", { class: "muted" }, q.lead) : null,
      h("p", { class: "stem" }, q.prompt),
      optionList(q, { picked, reveal: answered, onPick: answer }),
      hintBox, fb, itemTools(ctx, q.id, { report: answered }),
      answered ? h("div", { class: "btns actionbar end" }, h("button", { class: "btn primary", type: "button", id: "next", onclick: advance }, "Next", icon(ICON.arrow)),
        total ? null : h("button", { class: "btn", type: "button", onclick: () => { n++; summary(); } }, "Finish")) : null);
  }

  function answer(letter) {
    if (picked !== null) return;
    picked = letter;
    const ok = letter === q.correct; if (ok) right++;
    track("question_answered", { mode, correct: ok ? 1 : 0, n: n + 1 });
    ctx.store.recordAnswer(q.topicKey, ok, q.id, dayKey(Date.now()));
    show();
  }
  function advance() {
    n++; picked = null;
    if (!ctx.access.canAnswer(ctx.store)) return limit();
    const item = source.next();
    if (!item) return summary();
    q = toQ(item); show(); window.scrollTo(0, 0);
  }

  ctx.keys = (e) => {
    if (!q) return;
    const l = letterOf(e);
    if (l && picked === null) { e.preventDefault(); answer(l); }
    else if (e.key === "Enter" && picked !== null) { e.preventDefault(); advance(); }
  };
  function limit() {
    q = null; ctx.keys = null; open = false;
    track("daily_limit_hit");
    mount(root, back(backHref, "Back"), n ? h("p", { class: "muted" }, `${right} of ${n} correct this session.`) : null,
      limitCard(`The free plan includes ${FREE_DAILY} practice questions a day. Come back tomorrow, or unlock unlimited practice and every practice exam.`));
  }
  if (!ctx.access.canAnswer(ctx.store)) { limit(); return root; }
  const first = source.next();
  if (!first) summary();
  else { q = toQ(first); open = true; track("quiz_started", { mode, topic, count }); onLeave(ctx, leave); show(); }
  return root;
}

export const listSource = (items) => { let i = 0; return { total: items.length, next: () => items[i++] ?? null }; };
