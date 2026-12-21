// Shared question rendering and the practice session runner.
import { h, mount, pct, back } from "../dom.js";
import { RNG } from "../lib/rng.js";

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

export function letterOf(e) {
  const k = e.key.toLowerCase();
  if ("1234".includes(k) && k.length === 1) return LETTERS[Number(k) - 1];
  if ("abcd".includes(k) && k.length === 1) return k.toUpperCase();
  return null;
}

// Runs a practice session. source: { next() -> item or null, total (optional) }.
export function quizView(ctx, { title, eyebrow = null, backHref, source, emptyText = "No questions are available here for your state." }) {
  const root = h("div", { class: "narrow" });
  let n = 0, right = 0, q = null, picked = null;

  function summary() {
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
    const fb = answered ? h("div", { class: "feedback card", role: "status" },
      h("p", { class: `verdict ${picked === q.correct ? "good" : "bad"}` }, picked === q.correct ? "Correct" : `Not quite. The answer is ${q.correct}.`),
      explain(q)) : null;
    let hintBox = null;
    if (q.hint && !answered) {
      hintBox = h("p", null, h("button", { class: "btn", type: "button", onclick: (e) => e.currentTarget.replaceWith(h("span", { class: "note", style: "display:block" }, q.hint)) }, "Show hint"));
    }
    mount(root, 
      h("div", { class: "qhead" }, back(backHref, "End"), h("span", { class: "muted small num" }, total ? `${n + 1} of ${total}` : `Question ${n + 1}`)),
      total ? h("div", { class: "bar" }, h("i", { style: `width:${Math.round(100 * (n + (answered ? 1 : 0)) / total)}%` })) : null,
      eyebrow ? h("p", { class: "eyebrow" }, eyebrow) : null,
      h("p", { class: "small muted" }, q.tag),
      q.lead ? h("p", { class: "muted" }, q.lead) : null,
      h("p", { class: "stem" }, q.prompt),
      optionList(q, { picked, reveal: answered, onPick: answer }),
      hintBox, fb,
      answered ? h("div", { class: "btns actionbar" }, h("button", { class: "btn primary", type: "button", id: "next", onclick: advance }, "Next"),
        total ? null : h("button", { class: "btn", type: "button", onclick: () => { n++; summary(); } }, "Finish")) : null);
  }

  function answer(letter) {
    if (picked !== null) return;
    picked = letter;
    const ok = letter === q.correct; if (ok) right++;
    ctx.store.recordAnswer(q.topicKey, ok, q.id);
    show();
  }
  function advance() {
    n++; picked = null;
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
  const first = source.next();
  if (!first) summary(); else { q = toQ(first); show(); }
  return root;
}

export const listSource = (items) => { let i = 0; return { total: items.length, next: () => items[i++] ?? null }; };
