import { h, mount, pct, back, linkRow, icon, ICON } from "../dom.js";
import { loadKnowledgeRaw, loadLaw, topicLabel } from "../data.js";
import { MockBuilder, score, rowBreakdown } from "../lib/mock.js";
import { toQ, optionList, explain, letterOf, itemTools } from "./quiz.js";
import { passText, fmtMins, totalMins } from "./main.js";
import { track, onLeave } from "../lib/analytics.js";
import { t, currentLang } from "../lib/i18n.js";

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
    if (!ctx.access.canMock(index)) { ctx.go("#/upgrade/mock"); return; }
    if (st.activeMock && !confirm(t("You have a practice exam in progress. Starting a new one discards it."))) return;
    st.setActiveMock({ state: cfg.state, index, dev: st.dev, sec: 0, pos: 0, phase: "intro", remainingMs: limitMs(cfg.sections[0]), answers: {}, flags: {}, startedAt: Date.now() });
    track("mock_started", { state: cfg.state, exam: index + 1 });
    ctx.go("#/mock/run");
  };
  const done = st.mocks.filter((m) => m.state === cfg.state);
  const runs = (i) => done.filter((m) => m.index === i);
  const lastText = (mine) => t("Last: {scores} · taken {n}x", { scores: mine[0].sections.map((s) => `${s.correct}/${s.scored}`).join(" + "), n: mine.length });
  const tag = (m) => h("span", { class: `tag ${m.passed ? "pass" : "fail"}` }, m.passed ? t("Pass") : t("Fail"));
  const all = Array.from({ length: cap }, (_, i) => i);
  const open = all.filter((i) => ctx.access.canMock(i)), locked = all.filter((i) => !ctx.access.canMock(i));
  // Featured: the next exam this user can take and has not taken yet (exam 1 on the free plan until it is done).
  const feat = open.find((i) => !runs(i).length) ?? open[0] ?? null;
  const multi = cfg.sections.length > 1; const mins = totalMins(cfg);
  const qCount = (s) => s.items_scored + (s.mock_unscored || 0);
  const shape = [t("{n} questions", { n: cfg.sections.reduce((n, s) => n + qCount(s), 0) }), mins != null ? fmtMins(mins) : null].filter(Boolean).join(" · ");
  const small = (i) => {
    const mine = runs(i); const lock = !ctx.access.canMock(i);
    return h("button", { class: `rowtile${lock ? " locked" : ""}`, type: "button", "aria-label": lock ? t("Practice exam {n}, needs full access", { n: i + 1 }) : null, onclick: () => start(i) },
      h("span", { class: `ib${lock ? " gray" : ""}` }, icon(lock ? ICON.lock : ICON.clock)),
      h("span", { class: "grow" }, h("b", null, t("Practice exam {n}", { n: i + 1 })), h("span", { class: "sub" }, mine.length ? lastText(mine) : shape)),
      mine.length ? tag(mine[0]) : null);
  };
  const featMine = feat == null ? [] : runs(feat);
  return h("div", null, h("h1", null, t("Mock exams")),
    h("p", { class: "lead muted" }, t("Built like the {exam}: same topic mix, question count, time limit and pass mark.", { exam: cfg.exam_name })),
    active ? h("div", { class: "note" }, h("b", null, t("In progress: {state} practice exam {n}", { state: active.state, n: active.index + 1 })),
      h("div", { class: "btns", style: "margin-bottom:4px" }, h("a", { class: "btn primary", href: "#/mock/run" }, t("Resume")),
        h("button", { class: "btn danger", type: "button", onclick: () => { if (confirm(t("Discard the practice exam in progress?"))) { st.setActiveMock(null); ctx.rerender(); } } }, t("Discard")))) : null,
    feat == null ? null : h("section", { class: "card feature" },
      h("div", { class: "grow" },
        locked.length ? h("p", { class: "badge" }, t("Free")) : null,
        h("h2", null, t("Practice exam {n}", { n: feat + 1 }), featMine.length ? [" ", tag(featMine[0])] : null),
        h("div", { class: "parts" }, cfg.sections.map((s, n) => h("div", { class: "part" },
          h("span", { class: "kicker" }, multi ? t("Part {n}: {title}", { n: n + 1, title: s.title }) : s.title),
          h("b", null, [t("{n} questions", { n: qCount(s) }), s.time_limit_min != null ? fmtMins(s.time_limit_min) : null].filter(Boolean).join(" · ")),
          h("span", { class: "sub" }, [t("Pass: {text}", { text: passText(s) }), s.mock_unscored ? t("{n} unscored", { n: s.mock_unscored }) : null].filter(Boolean).join(" · "))))),
        cfg.pass_rule === "each_section" && multi ? h("p", { class: "small muted" }, t("Parts are taken one after the other, each on its own timer. You must pass each part.")) : null,
        cfg.sections.some((s) => s.mock_unscored) ? h("p", { class: "small muted" }, t("Unscored questions are mixed in and not marked, like pretest items on the real exam.")) : null,
        h("p", { class: "small muted" }, featMine.length ? `${lastText(featMine)}. ` : "", t("Answers show at the end. The clock stops if you leave, and your place is saved."))),
      h("button", { class: "btn primary lg", type: "button", onclick: () => start(feat) }, icon(ICON.clock), featMine.length ? t("Start again") : t("Start exam"))),
    open.length > 1 ? [h("h2", { class: "sec" }, t("All your practice exams")), h("div", { class: "rowtiles" }, open.filter((i) => i !== feat).map(small))] : null,
    locked.length ? [h("h2", { class: "sec" }, t("{n} more with full access", { n: locked.length })), h("div", { class: "rowtiles" }, locked.map(small)),
      h("section", { class: "band" }, h("div", { class: "grow" }, h("h2", null, t("Unlock every practice exam")),
        h("p", null, t("A plan opens all {n} {state} exams and takes away the daily question limit.", { n: cap, state: cfg.state_name }))),
        h("a", { class: "btn primary", href: "#/upgrade/mock" }, t("See plans")))] : null,
    h("p", { class: "small muted" }, cfg.state_law?.in_exam
      ? t("{n} practice exams for {state} share no knowledge or law question. Calculation questions are generated for each practice exam.", { n: cap, state: cfg.state_name })
      : t("{n} practice exams for {state} share no knowledge question. Calculation questions are generated for each practice exam.", { n: cap, state: cfg.state_name })),
    done.length ? [h("h2", { class: "sec" }, t("Past results")), h("ul", { class: "list" }, done.slice(0, 8).map((m) => linkRow(`#/mock/result/${m.id}`, t("Practice exam {n}", { n: m.index + 1 }),
      `${new Date(m.date).toLocaleDateString(currentLang())} · ${m.sections.map((s) => `${s.correct}/${s.scored}`).join(" + ")}`, m.passed ? t("Pass") : t("Fail"))))] : null);
}

// ---------- taking a mock ----------
export async function mockRun(ctx) {
  const st = ctx.store; const a = st.activeMock;
  if (!a || !ctx.states[a.state]) return h("div", null, h("h1", null, t("No practice exam in progress")), h("p", null, h("a", { class: "btn primary", href: "#/mock" }, t("Choose a practice exam"))));
  const exam = (await builderFor(ctx, a.state, a.dev)).build(a.index);
  const root = h("div"); let timer = null, lastTick = 0, showGrid = false, timeUp = false;
  const save = () => st.setActiveMock(a);
  const stopTimer = () => { if (timer) { clearInterval(timer); timer = null; } };
  const sec = () => exam.sections[a.sec];
  ctx.cleanup = () => { stopTimer(); if (st.activeMock === a) save(); };
  let open = true; // not submitted yet
  const which = { state: a.state, exam: a.index + 1 };
  onLeave(ctx, () => { if (open) { open = false; track("mock_abandoned", { ...which, answered: Object.keys(a.answers).length, count: exam.sections.reduce((n, s) => n + s.items.length, 0) }); } });

  function finish() {
    stopTimer();
    const result = score(exam, a.answers);
    open = false;
    track("mock_completed", { ...which, score_pct: pct(result.sections.reduce((n, s) => n + s.correct, 0), result.sections.reduce((n, s) => n + s.scored, 0)), passed: result.passed ? 1 : 0 });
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
    mount(root, a.sec === 0 ? back("#/mock", t("Mock exams")) : null,
      timeUp ? h("p", { class: "note" }, t("Time is up for the previous section. Your answers were saved.")) : a.sec > 0 ? h("p", { class: "note" }, t("Section submitted. You cannot go back to it.")) : null,
      h("p", { class: "eyebrow" }, [t("{state} practice exam {n}", { state: a.state, n: a.index + 1 }), many ? t("Section {n} of {total}", { n: a.sec + 1, total: exam.sections.length }) : null].filter(Boolean).join(" · ")),
      h("h1", null, s.title),
      h("dl", { class: "facts card" },
        h("div", null, h("dt", null, t("Questions")), h("dd", null, s.items_total !== s.items_scored
          ? t("{total} ({scored} scored, {unscored} unscored and not marked)", { total: s.items_total, scored: s.items_scored, unscored: s.items_total - s.items_scored }) : `${s.items_total}`)),
        h("div", null, h("dt", null, t("Time limit")), h("dd", null, s.time_limit_min != null ? t("{n} minutes", { n: s.time_limit_min }) : t("Not published; this section is untimed"))),
        h("div", null, h("dt", null, t("Pass mark")), h("dd", null, t("{score} of {total} correct", { score: s.pass_mark, total: s.items_scored })))),
      h("p", { class: "muted small" }, t("Answers are not shown until the end. You can flag questions and come back to them. The timer runs only while this page is open.")),
      s.rows_reused.length ? h("p", { class: "note" }, t("This practice exam is past the non-repeating set, so some questions repeat from earlier practice exams.")) : null,
      h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: begin }, a.sec === 0 ? t("Begin") : t("Begin next section"))));
    window.scrollTo(0, 0);
  }

  function run() {
    const s = sec(); const items = s.items; timeUp = false;
    const timerEl = h("span", { class: "timer", role: "timer", "aria-label": t("Time left") }, a.remainingMs != null ? clock(a.remainingMs) : t("Untimed"));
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
      const ask = [blank > 1 ? t("{n} questions are unanswered.", { n: blank }) : blank ? t("{n} question is unanswered.", { n: blank }) : null,
        lastSec ? t("Submit and see your results?") : t("Submit this section? You cannot return to it.")].filter(Boolean).join(" ");
      if (confirm(ask)) endSection(false);
    };
    function draw() {
      const item = items[a.pos]; const q = toQ(item); const answered = items.filter((x) => a.answers[x.id]).length;
      const lastSec = exam.sections.length <= a.sec + 1;
      mount(root,
        h("div", { class: "mockbar" }, h("div", null, h("div", { class: "small muted" }, exam.sections.length > 1 ? s.title : t("{state} practice exam {n}", { state: a.state, n: a.index + 1 })),
          h("b", { class: "num" }, t("Question {n} of {total}", { n: a.pos + 1, total: items.length }))), timerEl),
        h("div", { class: "mocklayout" },
          h("div", { class: "mockmain" },
            h("p", { class: "stem" }, q.prompt),
            optionList(q, { picked: a.answers[item.id] ?? null, onPick: pick }),
            h("div", { class: "btns actionbar" },
              h("button", { class: "btn", type: "button", disabled: a.pos === 0, onclick: () => goto(a.pos - 1) }, t("Previous")),
              h("button", { class: "btn", type: "button", "aria-pressed": String(!!a.flags[item.id]), onclick: () => { if (a.flags[item.id]) delete a.flags[item.id]; else a.flags[item.id] = 1; save(); draw(); } }, a.flags[item.id] ? t("Flagged") : t("Flag")),
              a.pos < items.length - 1 ? h("button", { class: "btn primary", type: "button", onclick: () => goto(a.pos + 1) }, t("Next"))
                : h("button", { class: "btn primary", type: "button", onclick: submit }, t("Submit"))),
            h("div", { class: "btns gridtoggle" },
              h("button", { class: "btn", type: "button", "aria-expanded": String(showGrid), onclick: () => { showGrid = !showGrid; draw(); } }, t("All questions ({answered}/{total} answered)", { answered, total: items.length })))),
          h("div", { class: `gridpanel${showGrid ? " open" : ""}` },
            h("p", { class: "small muted num" }, t("{answered} of {total} answered", { answered, total: items.length })),
            h("div", { class: "grid" }, items.map((x, i) => h("button", { type: "button", class: [a.answers[x.id] ? "done" : "", a.flags[x.id] ? "flag" : "", i === a.pos ? "cur" : ""].join(" "),
              "aria-label": [t("Question {n}", { n: i + 1 }), a.answers[x.id] ? t("answered") : null, a.flags[x.id] ? t("flagged") : null].filter(Boolean).join(", "), onclick: () => goto(i) }, i + 1))),
            h("p", { class: "small muted" }, t("Filled: answered. Underlined: flagged.")),
            h("div", { class: "btns" }, h("button", { class: "btn", type: "button", onclick: submit }, lastSec ? t("Submit exam") : t("Submit section")),
              h("a", { class: "btn", href: "#/mock" }, t("Save and exit"))))));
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
  if (!m || !ctx.states[m.state]) return h("div", null, h("h1", null, t("Result not found")), h("p", null, h("a", { class: "btn", href: "#/mock" }, t("Mock exams"))));
  const exam = (await builderFor(ctx, m.state, m.dev)).build(m.index);
  const cfg = ctx.states[m.state]; const multi = exam.sections.length > 1;
  const all = exam.sections.flatMap((s) => s.items.map((q) => ({ q, s })));
  const wrong = all.filter(({ q }) => m.answers[q.id] !== q.correct);
  const unscored = all.filter(({ q }) => !q.scored).length;
  const rule = exam.pass_rule === "each_section" ? t("You must pass each section.") : exam.pass_rule === "total" ? t("Pass or fail is decided on the combined score.") : "";
  // A saved result keeps the section titles and outline labels it was scored with. Show today's wording
  // (the current language) by looking them up by id in the rebuilt exam; the saved text is the fallback.
  const secTitle = (s) => exam.sections.find((x) => x.id === s.id)?.title ?? s.title;
  const rowLabel = (r) => exam.sections.find((x) => x.id === r.section)?.rows.find((x) => x.id === r.row)?.label ?? r.label;
  return h("div", null, back("#/mock", t("Mock exams")),
    h("p", { class: "eyebrow" }, `${t("{state} practice exam {n}", { state: m.state, n: m.index + 1 })} · ${new Date(m.date).toLocaleDateString(currentLang())}`),
    h("div", { class: `card result ${m.passed ? "pass" : "fail"}` }, h("p", { class: "big" }, m.passed ? t("Pass") : t("Fail")),
      h("p", { class: "num" }, m.sections.map((s) => `${multi ? secTitle(s) + ": " : ""}${t("{correct} of {scored} ({pct}%)", { correct: s.correct, scored: s.scored, pct: s.percent })}`).join(" · ")),
      h("p", { class: "small muted" }, [t("Time used: {n} min.", { n: Math.max(1, Math.round(m.durationMs / 60000)) }), rule].filter(Boolean).join(" "))),
    h("div", { class: "cols" }, h("div", null,
    h("h2", null, multi ? t("By section") : t("Score")),
    h("div", { class: "card" }, h("table", null, h("thead", null, h("tr", null, h("th", null, t("Section")), h("th", { class: "n" }, t("Score")), h("th", { class: "n" }, t("Needed")), h("th", { class: "n" }, t("Result")))),
      h("tbody", null, m.sections.map((s) => h("tr", null, h("td", null, secTitle(s)), h("td", { class: "n" }, `${s.correct}/${s.scored}`), h("td", { class: "n" }, s.pass_mark),
        h("td", { class: "n" }, h("span", { class: `tag ${s.passed ? "pass" : "fail"}` }, s.passed ? t("Pass") : t("Fail")))))))),
    h("h2", null, t("By outline row")),
    h("div", { class: "card" }, exam.sections.map((s) => [multi ? h("h3", null, s.title) : null,
      h("table", null, h("thead", null, h("tr", null, h("th", null, t("Content area")), h("th", { class: "n" }, t("Score")), h("th", { class: "n" }, "%"))),
        h("tbody", null, m.rows.filter((r) => r.section === s.id && r.scored).map((r) => h("tr", null, h("td", null, rowLabel(r)), h("td", { class: "n" }, `${r.correct}/${r.scored}`), h("td", { class: "n" }, `${pct(r.correct, r.scored)}%`)))))]),
      unscored ? h("p", { class: "small muted" }, t("{n} unscored questions are not counted in these scores.", { n: unscored })) : null),
    h("h2", null, t("Review missed questions ({n})", { n: wrong.length })),
    wrong.length ? h("div", { class: "card", style: "padding-top:4px;padding-bottom:4px" }, wrong.map(({ q, s }, i) => {
      const v = toQ(q); const mine = m.answers[q.id] ?? null;
      return h("details", { class: "review", style: i === 0 ? "border-top:0" : null },
        h("summary", null, v.prompt.length > 110 ? v.prompt.slice(0, 108) + "…" : v.prompt),
        h("div", { class: "body" }, h("p", { class: "small muted" }, [...new Set([multi ? s.title : null, q.outline_label, q.source === "state_law" ? t("State law") : topicLabel({ cfg }, q.topic_code), q.scored ? null : t("Unscored")].filter(Boolean))].join(" · ")),
          h("p", { class: "stem" }, v.prompt), optionList(v, { picked: mine, reveal: true }),
          mine ? null : h("p", { class: "verdict bad" }, t("Not answered")), h("div", { class: "feedback" }, explain(v)),
          itemTools(ctx, q.source === "generators" ? null : q.id, { state: m.state })));
    })) : h("p", { class: "muted" }, t("Nothing missed.")))),
    h("div", { class: "btns" }, h("a", { class: "btn primary", href: "#/mock" }, t("Mock exams")), h("a", { class: "btn", href: "#/progress" }, t("Progress"))));
}
