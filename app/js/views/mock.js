import { h, mount, pct, back, linkRow } from "../dom.js";
import { loadKnowledgeRaw, loadLaw, topicLabel } from "../data.js";
import { MockBuilder, score, rowBreakdown } from "../lib/mock.js";
import { toQ, optionList, explain, letterOf, itemTools } from "./quiz.js";
import { passText } from "./main.js";

async function builderFor(ctx, state, dev) {
  const [knowledge, law] = await Promise.all([loadKnowledgeRaw(), loadLaw(state)]);
  return new MockBuilder(ctx.states[state], knowledge, law, { includeNeedsReview: !!dev });
}
const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000)); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
};
const limitMs = (sec) => (sec.time_limit_min != null ? sec.time_limit_min * 60000 : null);

// ---------- mock list ----------
export async function mockHome(ctx) {
  const cfg = ctx.cfg; const st = ctx.store;
  const cap = (await builderFor(ctx, cfg.state, st.dev)).capacity().mocks;
  const active = st.activeMock;
  const start = (index) => {
    if (!ctx.access.canMock(index)) { ctx.go("#/upgrade"); return; }
    if (st.activeMock && !confirm("You have a mock in progress. Starting a new one discards it.")) return;
    st.setActiveMock({ state: cfg.state, index, dev: st.dev, sec: 0, pos: 0, phase: "intro", remainingMs: limitMs(cfg.sections[0]), answers: {}, flags: {}, startedAt: Date.now() });
    ctx.go("#/mock/run");
  };
  const done = st.mocks.filter((m) => m.state === cfg.state);
  return h("div", null, h("h1", null, "Mock exam"),
    h("p", { class: "muted" }, `Shaped like the ${cfg.exam_name}: same topic mix, question count, time limit and pass mark.`),
    h("div", { class: "cols" }, h("div", null,
    h("div", { class: "card" }, cfg.sections.map((s) => h("p", null, h("b", null, cfg.sections.length > 1 ? `${s.title}: ` : ""),
      `${s.items_scored + (s.mock_unscored || 0)} questions`, s.mock_unscored ? ` (${s.mock_unscored} unscored)` : "",
      s.time_limit_min != null ? ` · ${s.time_limit_min} min` : "", ` · pass: ${passText(s)}`)),
      cfg.pass_rule === "each_section" && cfg.sections.length > 1 ? h("p", { class: "small muted" }, "Sections are taken one after the other, each on its own timer. You must pass each section.") : null,
      cfg.sections.some((s) => s.mock_unscored) ? h("p", { class: "small muted" }, "Unscored questions are mixed in and not marked, like pretest items on the real exam.") : null),
    active ? h("div", { class: "note" }, h("b", null, `In progress: ${active.state} mock ${active.index + 1}`),
      h("div", { class: "btns", style: "margin-bottom:4px" }, h("a", { class: "btn primary", href: "#/mock/run" }, "Resume"),
        h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm("Discard the mock in progress?")) { st.setActiveMock(null); ctx.rerender(); } } }, "Discard"))) : null),
    h("div", null, h("h2", null, "Choose a mock"),
    h("ul", { class: "list" }, Array.from({ length: cap }, (_, i) => {
      const mine = done.filter((m) => m.index === i);
      const lastRun = mine[0];
      return h("li", null, h("button", { class: "row link", type: "button", onclick: () => start(i) },
        h("span", { class: "grow" }, h("span", { class: "title" }, `Mock ${i + 1}`),
          h("span", { class: "sub" }, lastRun ? `Last: ${lastRun.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")} · taken ${mine.length}x` : "Not taken yet")),
        lastRun ? h("span", { class: `tag ${lastRun.passed ? "pass" : "fail"}` }, lastRun.passed ? "Pass" : "Fail") : !ctx.access.canMock(i) ? h("span", { class: "tag" }, "Full access") : null));
    })),
    h("p", { class: "small muted" }, `${cap} mocks for ${cfg.state_name} share no knowledge${cfg.state_law?.in_exam ? " or law" : ""} question. Calculation questions are generated for each mock.`),
    done.length ? [h("h2", null, "Past results"), h("ul", { class: "list" }, done.slice(0, 8).map((m) => linkRow(`#/mock/result/${m.id}`, `Mock ${m.index + 1}`,
      `${new Date(m.date).toLocaleDateString()} · ${m.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")}`, m.passed ? "Pass" : "Fail")))] : null)));
}

// ---------- taking a mock ----------
export async function mockRun(ctx) {
  const st = ctx.store; const a = st.activeMock;
  if (!a || !ctx.states[a.state]) return h("div", null, h("h1", null, "No mock in progress"), h("p", null, h("a", { class: "btn primary", href: "#/mock" }, "Choose a mock")));
  const exam = (await builderFor(ctx, a.state, a.dev)).build(a.index);
  const root = h("div"); let timer = null, lastTick = 0, showGrid = false, timeUp = false;
  const save = () => st.setActiveMock(a);
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };
  const sec = () => exam.sections[a.sec];
  ctx.cleanup = () => { stopTimer(); if (st.activeMock === a) save(); };

  function finish() {
    stopTimer();
    const result = score(exam, a.answers);
    for (const s of exam.sections) for (const q of s.items) if (a.answers[q.id]) st.recordAnswer(q.source === "state_law" ? "LAW" : q.topic_code, a.answers[q.id] === q.correct, q.source === "generators" ? null : q.id);
    const id = `m${Date.now().toString(36)}`;
    st.addMockResult({ id, state: a.state, index: a.index, dev: !!a.dev, date: Date.now(), durationMs: Date.now() - a.startedAt, passed: result.passed,
      sections: result.sections, rows: rowBreakdown(exam, a.answers), answers: a.answers });
    ctx.cleanup = null;
    location.replace(`#/mock/result/${id}`);
  }
  function endSection(expired = false) {
    stopTimer(); timeUp = expired;
    if (a.sec + 1 >= exam.sections.length) return finish();
    a.sec++; a.pos = 0; a.phase = "intro"; a.remainingMs = limitMs(sec()); save(); intro();
  }

  // Shown before each section; the section timer starts on "Begin".
  function intro() {
    const s = sec(); const many = exam.sections.length > 1;
    const begin = () => { a.phase = "run"; save(); run(); };
    ctx.keys = (e) => { if (e.key === "Enter") { e.preventDefault(); begin(); } };
    mount(root, a.sec === 0 ? back("#/mock", "Mock exams") : null,
      timeUp ? h("p", { class: "note" }, "Time is up for the previous section. Your answers were saved.") : a.sec > 0 ? h("p", { class: "note" }, "Section submitted. You cannot go back to it.") : null,
      h("p", { class: "eyebrow" }, `${a.state} mock ${a.index + 1}` + (many ? ` · Section ${a.sec + 1} of ${exam.sections.length}` : "")),
      h("h1", null, s.title),
      h("dl", { class: "facts card" },
        h("div", null, h("dt", null, "Questions"), h("dd", null, `${s.items_total}` + (s.items_total !== s.items_scored ? ` (${s.items_scored} scored, ${s.items_total - s.items_scored} unscored and not marked)` : ""))),
        h("div", null, h("dt", null, "Time limit"), h("dd", null, s.time_limit_min != null ? `${s.time_limit_min} minutes` : "Not published; this section is untimed")),
        h("div", null, h("dt", null, "Pass mark"), h("dd", null, `${s.pass_mark} of ${s.items_scored} correct`))),
      h("p", { class: "muted small" }, "Answers are not shown until the end. You can flag questions and come back to them. The timer runs only while this page is open."),
      s.rows_reused.length ? h("p", { class: "note" }, "This mock is past the non-repeating set, so some questions repeat from earlier mocks.") : null,
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: begin }, a.sec === 0 ? "Begin" : "Begin next section")));
    window.scrollTo(0, 0);
  }

  function run() {
    const s = sec(); const items = s.items; timeUp = false;
    const timerEl = h("span", { class: "timer", role: "timer", "aria-label": "Time left" }, a.remainingMs != null ? clock(a.remainingMs) : "Untimed");
    stopTimer();
    if (a.remainingMs != null) {
      lastTick = performance.now(); let n = 0;
      timer = setInterval(() => {
        const now = performance.now();
        a.remainingMs -= Math.min(now - lastTick, 2000); lastTick = now; // time away from the page is not counted
        timerEl.textContent = clock(a.remainingMs);
        timerEl.classList.toggle("low", a.remainingMs < 5 * 60000);
        if (++n % 5 === 0) save();
        if (a.remainingMs <= 0) endSection(true);
      }, 1000);
    }
    const goto = (i) => { a.pos = Math.max(0, Math.min(items.length - 1, i)); showGrid = false; save(); draw(); window.scrollTo(0, 0); };
    const pick = (l) => { const id = items[a.pos].id; if (a.answers[id] === l) delete a.answers[id]; else a.answers[id] = l; save(); draw(); };
    const submit = () => {
      const blank = items.filter((q) => !a.answers[q.id]).length; const lastSec = a.sec + 1 >= exam.sections.length;
      if (confirm((blank ? `${blank} question${blank > 1 ? "s are" : " is"} unanswered. ` : "") + (lastSec ? "Submit and see your results?" : "Submit this section? You cannot return to it."))) endSection(false);
    };
    function draw() {
      const item = items[a.pos]; const q = toQ(item); const answered = items.filter((x) => a.answers[x.id]).length;
      const lastSec = exam.sections.length <= a.sec + 1;
      mount(root,
        h("div", { class: "mockbar" }, h("div", null, h("div", { class: "small muted" }, exam.sections.length > 1 ? s.title : `${a.state} mock ${a.index + 1}`),
          h("b", { class: "num" }, `Question ${a.pos + 1} of ${items.length}`)), timerEl),
        h("div", { class: "mocklayout" },
          h("div", { class: "mockmain" },
            h("p", { class: "stem" }, q.prompt),
            optionList(q, { picked: a.answers[item.id] ?? null, onPick: pick }),
            h("div", { class: "btns actionbar" },
              h("button", { class: "btn", type: "button", disabled: a.pos === 0, onclick: () => goto(a.pos - 1) }, "Previous"),
              h("button", { class: "btn", type: "button", "aria-pressed": String(!!a.flags[item.id]), onclick: () => { if (a.flags[item.id]) delete a.flags[item.id]; else a.flags[item.id] = 1; save(); draw(); } }, a.flags[item.id] ? "Flagged" : "Flag"),
              a.pos < items.length - 1 ? h("button", { class: "btn primary", type: "button", onclick: () => goto(a.pos + 1) }, "Next")
                : h("button", { class: "btn primary", type: "button", onclick: submit }, "Submit")),
            h("div", { class: "btns gridtoggle" },
              h("button", { class: "btn", type: "button", "aria-expanded": String(showGrid), onclick: () => { showGrid = !showGrid; draw(); } }, `All questions (${answered}/${items.length} answered)`))),
          h("div", { class: `gridpanel${showGrid ? " open" : ""}` },
            h("p", { class: "small muted num" }, `${answered} of ${items.length} answered`),
            h("div", { class: "grid" }, items.map((x, i) => h("button", { type: "button", class: [a.answers[x.id] ? "done" : "", a.flags[x.id] ? "flag" : "", i === a.pos ? "cur" : ""].join(" "),
              "aria-label": `Question ${i + 1}${a.answers[x.id] ? ", answered" : ""}${a.flags[x.id] ? ", flagged" : ""}`, onclick: () => goto(i) }, i + 1))),
            h("p", { class: "small muted" }, "Filled: answered. Underlined: flagged."),
            h("div", { class: "btns" }, h("button", { class: "btn", type: "button", onclick: submit }, lastSec ? "Submit exam" : "Submit section"),
              h("a", { class: "btn", href: "#/mock" }, "Save and exit")))));
    }
    ctx.keys = (e) => {
      const l = letterOf(e);
      if (l) { e.preventDefault(); pick(l); }
      else if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); if (a.pos < items.length - 1) goto(a.pos + 1); else if (e.key === "Enter") submit(); }
      else if (e.key === "ArrowLeft") goto(a.pos - 1);
    };
    draw();
  }

  if (a.phase === "run") run(); else intro();
  return root;
}

// ---------- results ----------
export async function mockResult(ctx, id) {
  const m = ctx.store.mocks.find((x) => x.id === id);
  if (!m || !ctx.states[m.state]) return h("div", null, h("h1", null, "Result not found"), h("p", null, h("a", { class: "btn", href: "#/mock" }, "Mock exams")));
  const exam = (await builderFor(ctx, m.state, m.dev)).build(m.index);
  const cfg = ctx.states[m.state]; const multi = exam.sections.length > 1;
  const all = exam.sections.flatMap((s) => s.items.map((q) => ({ q, s })));
  const wrong = all.filter(({ q }) => m.answers[q.id] !== q.correct);
  const unscored = all.filter(({ q }) => !q.scored).length;
  const rule = { each_section: "You must pass each section.", total: "Pass or fail is decided on the combined score.", single_section: "" }[exam.pass_rule] ?? "";
  return h("div", null, back("#/mock", "Mock exams"),
    h("p", { class: "eyebrow" }, `${m.state} mock ${m.index + 1} · ${new Date(m.date).toLocaleDateString()}`),
    h("div", { class: `card result ${m.passed ? "pass" : "fail"}` }, h("p", { class: "big" }, m.passed ? "Pass" : "Fail"),
      h("p", { class: "num" }, m.sections.map((s) => `${multi ? s.title + ": " : ""}${s.correct} of ${s.scored} (${s.percent}%)`).join(" · ")),
      h("p", { class: "small muted" }, `Time used: ${Math.max(1, Math.round(m.durationMs / 60000))} min. ${rule}`)),
    h("div", { class: "cols" }, h("div", null,
    h("h2", null, multi ? "By section" : "Score"),
    h("div", { class: "card" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "Section"), h("th", { class: "n" }, "Score"), h("th", { class: "n" }, "Needed"), h("th", { class: "n" }, "Result"))),
      h("tbody", null, m.sections.map((s) => h("tr", null, h("td", null, s.title), h("td", { class: "n" }, `${s.correct}/${s.scored}`), h("td", { class: "n" }, s.pass_mark),
        h("td", { class: "n" }, h("span", { class: `tag ${s.passed ? "pass" : "fail"}` }, s.passed ? "Pass" : "Fail"))))))),
    h("h2", null, "By outline row"),
    h("div", { class: "card" }, exam.sections.map((s) => [multi ? h("h3", null, s.title) : null,
      h("table", null, h("thead", null, h("tr", null, h("th", null, "Content area"), h("th", { class: "n" }, "Score"), h("th", { class: "n" }, "%"))),
        h("tbody", null, m.rows.filter((r) => r.section === s.id && r.scored).map((r) => h("tr", null, h("td", null, r.label), h("td", { class: "n" }, `${r.correct}/${r.scored}`), h("td", { class: "n" }, `${pct(r.correct, r.scored)}%`)))))]),
      unscored ? h("p", { class: "small muted" }, `${unscored} unscored questions are not counted in these scores.`) : null),
    h("h2", null, `Review missed questions (${wrong.length})`),
    wrong.length ? h("div", { class: "card", style: "padding-top:4px;padding-bottom:4px" }, wrong.map(({ q, s }, i) => {
      const v = toQ(q); const mine = m.answers[q.id] ?? null;
      return h("details", { class: "review", style: i === 0 ? "border-top:0" : null },
        h("summary", null, v.prompt.length > 110 ? v.prompt.slice(0, 108) + "…" : v.prompt),
        h("div", { class: "body" }, h("p", { class: "small muted" }, [...new Set([multi ? s.title : null, q.outline_label, q.source === "state_law" ? "State law" : topicLabel({ cfg }, q.topic_code), q.scored ? null : "Unscored"].filter(Boolean))].join(" · ")),
          h("p", { class: "stem" }, v.prompt), optionList(v, { picked: mine, reveal: true }),
          mine ? null : h("p", { class: "verdict bad" }, "Not answered"), h("div", { class: "feedback" }, explain(v)),
          itemTools(ctx, q.source === "generators" ? null : q.id, { state: m.state })));
    })) : h("p", { class: "muted" }, "Nothing missed."))),
    h("div", { class: "btns" }, h("a", { class: "btn primary", href: "#/mock" }, "Mock exams"), h("a", { class: "btn", href: "#/progress" }, "Progress")));
}
