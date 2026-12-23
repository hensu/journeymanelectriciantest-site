import { h, mount, pct, back, linkRow } from "../dom.js";
import { loadKnowledge, loadDrills, loadFlashcards, loadLawVisible, topicLabel, OPTIONAL_LABEL } from "../data.js";
import { quizView, pickSession, listSource } from "./quiz.js";
import { generate, TYPES, TYPE_LABELS, DIFFICULTIES } from "../lib/generators.js";
import { review, dueIds, boxCounts } from "../lib/leitner.js";
import { RNG } from "../lib/rng.js";
import { track, onLeave } from "../lib/analytics.js";

const SESSION = 10;

// Every question with a stable id that the current state can see (topic practice, drills, state law).
async function savedPool(ctx) {
  const [knowledge, drills, law] = await Promise.all([loadKnowledge(ctx), loadDrills(ctx), loadLawVisible(ctx)]);
  return [...knowledge, ...drills, ...law.items];
}
const pickIds = (pool, ids) => { const set = new Set(ids); return pool.filter((q) => set.has(q.id)); };

function topicGroups(items) {
  const m = new Map();
  for (const q of items) { if (!m.has(q.topic_code)) m.set(q.topic_code, { code: q.topic_code, label: q.topic, items: [] }); m.get(q.topic_code).items.push(q); }
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export async function practiceHub(ctx) {
  const [knowledge, drills, cards, law] = await Promise.all([loadKnowledge(ctx), loadDrills(ctx), loadFlashcards(ctx), loadLawVisible(ctx)]);
  const stats = Object.fromEntries(ctx.store.topicStats().map((t) => [t.key, t]));
  const due = dueIds(cards.map((c) => c.id), ctx.store.data.cards).length;
  const pool = [...knowledge, ...drills, ...law.items];
  const missed = pickIds(pool, ctx.store.mistakeIds()).length, marked = pickIds(pool, ctx.store.bookmarkIds()).length;
  return h("div", null, back("#/", "Study"),
    h("h1", null, "Practice"),
    h("p", { class: "muted" }, `${ctx.cfg.state_name} · NEC ${ctx.cfg.nec_edition} edition`),
    h("div", { class: "cols" }, h("div", null, h("h2", null, "By topic"),
    h("ul", { class: "list" }, topicGroups(knowledge).map((g) => {
      const s = stats[g.code];
      return linkRow(`#/practice/topic/${g.code}`, g.label, `${g.items.length} questions`, s ? `${pct(s.correct, s.seen)}%` : null);
    }))),
    h("div", null, h("h2", null, "More practice"),
    h("ul", { class: "list" },
      linkRow("#/drills", "Code-lookup drills", `${drills.length} drills: find the section that covers a situation`),
      linkRow("#/flashcards", "Flashcards", `${cards.length} cards`, due ? `${due} due` : "None due"),
      linkRow("#/calc", "Calculations", "Generated problems with worked steps"),
      linkRow("#/law", "State law", law.pack.optional_study ? OPTIONAL_LABEL : `${law.items.length} questions on ${ctx.cfg.state_name} rules`),
      linkRow("#/mistakes", "Review my mistakes", "Questions you last answered wrong", missed ? String(missed) : "None"),
      linkRow("#/bookmarks", "Bookmarked", "Questions you saved", marked ? String(marked) : "None")))));
}

export async function mistakesQuiz(ctx) {
  const items = pickIds(await savedPool(ctx), ctx.store.mistakeIds());
  return quizView(ctx, { topic: "mistakes", title: "Review my mistakes", eyebrow: "Review my mistakes", backHref: "#/practice", source: listSource(new RNG().shuffle(items)),
    emptyText: "Nothing to review right now. A question you get wrong in topic practice, drills or state law lands here, and leaves once you answer it correctly." });
}

export async function bookmarksHome(ctx) {
  const root = h("div", { class: "narrow" });
  const pool = await savedPool(ctx);
  const draw = () => {
    const items = pickIds(pool, ctx.store.bookmarkIds());
    mount(root, back("#/practice", "Practice"), h("h1", null, "Bookmarked"),
      items.length ? [
        h("div", { class: "btns" }, h("a", { class: "btn primary block", href: "#/bookmarks/quiz" }, `Practice ${items.length} bookmarked ${items.length === 1 ? "question" : "questions"}`)),
        h("ul", { class: "list" }, items.map((q) => h("li", null, h("div", { class: "row", style: "cursor:default" },
          h("span", { class: "grow" }, h("span", { class: "title" }, clip(q.stem ?? q.situation)), h("span", { class: "sub" }, q.type === "state_law" ? "State law" : q.type === "drill" ? `Code-lookup drill · ${q.topic}` : q.topic)),
          h("button", { class: "btn", type: "button", "aria-label": `Remove bookmark: ${clip(q.stem ?? q.situation, 60)}`, onclick: () => { ctx.store.toggleBookmark(q.id); draw(); } }, "Remove")))))]
        : h("p", { class: "muted" }, "No bookmarks yet. Use the Bookmark button under any practice question to save it here."),
      h("p", { class: "small muted" }, "Bookmarks are saved only in this browser, on this device."));
  };
  draw();
  return root;
}
const clip = (s, n = 110) => (s.length > n ? s.slice(0, n - 2) + "…" : s);

export async function bookmarksQuiz(ctx) {
  const items = pickIds(await savedPool(ctx), ctx.store.bookmarkIds());
  return quizView(ctx, { topic: "bookmarks", title: "Bookmarked", eyebrow: "Bookmarked", backHref: "#/bookmarks", source: listSource(new RNG().shuffle(items)),
    emptyText: "No bookmarks yet. Use the Bookmark button under any practice question to save it here." });
}

export async function topicQuiz(ctx, code) {
  const mixed = code === "mixed"; // every topic together
  const items = (await loadKnowledge(ctx)).filter((q) => mixed || q.topic_code === code);
  return quizView(ctx, { topic: code, title: mixed ? "Mixed practice" : topicLabel(ctx, code), backHref: "#/practice", source: listSource(pickSession(items, ctx.store, SESSION)) });
}

export async function drillQuiz(ctx) {
  const items = await loadDrills(ctx);
  return quizView(ctx, { mode: "drill", title: "Code-lookup drills", eyebrow: "Code-lookup drill", backHref: "#/practice", source: listSource(pickSession(items, ctx.store, SESSION)) });
}

// ---------- state law ----------
const catLabel = (c) => c.charAt(0).toUpperCase() + c.slice(1).replace(/[-_]/g, " ");

export async function lawHome(ctx) {
  const { pack, items } = await loadLawVisible(ctx);
  const cats = [...new Set(items.map((q) => q.category))].sort();
  const s = ctx.store.topicStats().find((t) => t.key === "LAW");
  return h("div", { class: "narrow" }, back("#/practice", "Practice"),
    pack.optional_study ? h("p", { class: "eyebrow" }, OPTIONAL_LABEL) : h("p", { class: "eyebrow" }, "On your exam"),
    h("h1", null, `${ctx.cfg.state_name} state law`),
    h("p", { class: "muted" }, pack.title),
    ctx.cfg.state_law?.note ? h("p", { class: "note" }, ctx.cfg.state_law.note) : null,
    h("ul", { class: "list" },
      linkRow("#/law/quiz", "All categories", `${items.length} questions`, s ? `${pct(s.correct, s.seen)}%` : null),
      cats.map((c) => linkRow(`#/law/quiz/${c}`, catLabel(c), `${items.filter((q) => q.category === c).length} questions`))));
}

export async function lawQuiz(ctx, category) {
  const { pack, items } = await loadLawVisible(ctx);
  const pool = category ? items.filter((q) => q.category === category) : items;
  return quizView(ctx, { mode: "law", topic: category || "all", title: "State law", eyebrow: pack.optional_study ? OPTIONAL_LABEL : null, backHref: "#/law", source: listSource(pickSession(pool, ctx.store, SESSION)) });
}

// ---------- calculations ----------
// The shared confidence rule applies to generated questions too: a type/difficulty whose output
// is needs-review is not offered unless the developer toggle is on.
export function calcAvailable(ctx, type, difficulty) {
  return ctx.store.dev || generate(type, difficulty, 1, ctx.cfg.nec_edition).confidence === "high";
}
let calcDifficulty = "medium";

export async function calcHome(ctx) {
  const root = h("div", { class: "narrow" });
  const draw = () => {
    const rows = TYPES.filter((t) => DIFFICULTIES.some((d) => calcAvailable(ctx, t, d))).map((t) => {
      const ok = calcAvailable(ctx, t, calcDifficulty);
      return h("li", null, ok
        ? h("a", { class: "row link", href: `#/calc/${t}/${calcDifficulty}` }, h("span", { class: "grow" }, h("span", { class: "title" }, TYPE_LABELS[t])))
        : h("span", { class: "row", disabled: true }, h("span", { class: "grow" }, h("span", { class: "title" }, TYPE_LABELS[t]), h("span", { class: "sub" }, `Not available at ${calcDifficulty}`))));
    });
    mount(root, back("#/practice", "Practice"), h("h1", null, "Calculations"),
      h("p", { class: "muted" }, `Fresh problems every time, worked out step by step. Uses the NEC ${ctx.cfg.nec_edition} edition rules for ${ctx.cfg.state_name}.`),
      h("div", { class: "seg", role: "group", "aria-label": "Difficulty" }, DIFFICULTIES.map((d) =>
        h("button", { type: "button", "aria-pressed": String(d === calcDifficulty), onclick: () => { calcDifficulty = d; draw(); } }, d.charAt(0).toUpperCase() + d.slice(1)))),
      h("ul", { class: "list" }, h("li", null, h("a", { class: "row link", href: `#/calc/mixed/${calcDifficulty}` },
        h("span", { class: "grow" }, h("span", { class: "title" }, "Mixed"), h("span", { class: "sub" }, "All calculation types")))), rows));
  };
  draw();
  return root;
}

export async function calcQuiz(ctx, type, difficulty) {
  if (!DIFFICULTIES.includes(difficulty)) difficulty = "medium";
  const types = (type === "mixed" ? TYPES : TYPES.filter((t) => t === type)).filter((t) => calcAvailable(ctx, t, difficulty));
  const rng = new RNG(); const seenStems = new Set();
  const source = { next() {
    if (!types.length) return null;
    let q;
    for (let i = 0; i < 25; i++) {
      q = generate(rng.choice(types), difficulty, rng.randrange(1 << 30), ctx.cfg.nec_edition);
      if (!seenStems.has(q.stem) && (ctx.store.dev || q.confidence === "high")) break;
    }
    seenStems.add(q.stem); return q;
  } };
  return quizView(ctx, { mode: "calc", topic: types.length ? type : "none", title: type === "mixed" ? "Mixed calculations" : TYPE_LABELS[type] ?? "Calculations", backHref: "#/calc", source,
    emptyText: "This calculation type is not available at this difficulty for your state." });
}

// ---------- flashcards ----------
export async function flashcards(ctx) {
  const cards = await loadFlashcards(ctx);
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  const ids = new RNG().shuffle(cards.map((c) => c.id));
  const root = h("div", { class: "narrow" });
  const LIMIT = 20;
  let open = null; // the running session, as { answered, total }
  const leave = () => { if (open) { track("quiz_abandoned", { mode: "flashcards", answered: open.answered, count: open.total }); open = null; } };

  function homeScreen() {
    leave();
    const due = dueIds(ids, ctx.store.data.cards);
    const c = boxCounts(ids, ctx.store.data.cards);
    ctx.keys = (e) => { if (e.key === "Enter" && due.length) session(due.slice(0, LIMIT)); };
    mount(root, back("#/practice", "Practice"), h("h1", null, "Flashcards"),
      h("p", { class: "muted" }, "Cards you know move up a box and come back less often. Cards you miss go back to box 1."),
      h("div", { class: "boxes", "aria-label": "Cards per box" },
        [["new", "New"], [1, "Box 1"], [2, "Box 2"], [3, "Box 3"], [4, "Box 4"], [5, "Box 5"]].map(([k, label]) => h("div", null, h("b", null, c[k]), h("span", null, label)))),
      due.length
        ? h("div", { class: "btns" }, h("button", { class: "btn primary block", type: "button", onclick: () => session(due.slice(0, LIMIT)) }, `Study ${Math.min(due.length, LIMIT)} cards (${due.length} due)`))
        : h("div", null, h("p", { class: "note" }, "Nothing is due right now. Come back later, or study ahead."),
            h("div", { class: "btns" }, h("button", { class: "btn block", type: "button", onclick: () => session(ids.slice().sort((a, b) => ctx.store.card(a).box - ctx.store.card(b).box).slice(0, LIMIT)) }, "Study ahead"))));
  }

  function session(queue) {
    queue = [...queue]; const total = queue.length; let done = 0, flipped = false, missed = new Set();
    open = { answered: 0, total };
    track("quiz_started", { mode: "flashcards", topic: "all", count: total });
    const grade = (knew) => {
      track("question_answered", { mode: "flashcards", correct: knew ? 1 : 0, n: ++open.answered });
      const id = queue.shift();
      ctx.store.setCard(id, review(ctx.store.card(id), knew));
      if (knew) done++; else { missed.add(id); queue.push(id); }
      flipped = false;
      if (queue.length) show(); else finish();
    };
    const finish = () => {
      open = null; track("quiz_completed", { mode: "flashcards", score_pct: pct(total - missed.size, total), count: total });
      ctx.keys = (e) => { if (e.key === "Enter") homeScreen(); };
      mount(root, h("h1", null, "Session complete"),
        h("div", { class: "card result" }, h("p", { class: "big num" }, `${total - missed.size} / ${total}`), h("p", { class: "muted" }, "known on the first try")),
        h("div", { class: "btns" }, h("button", { class: "btn primary", type: "button", onclick: homeScreen }, "Done")));
    };
    const show = () => {
      const c = byId[queue[0]];
      mount(root, 
        h("div", { class: "qhead" }, h("button", { class: "back", type: "button", style: "background:none;border:0;font:inherit;color:var(--accent-text);cursor:pointer", onclick: homeScreen }, "End"),
          h("span", { class: "muted small num" }, `${done} of ${total} done`)),
        h("div", { class: "bar" }, h("i", { style: `width:${Math.round(100 * done / total)}%` })),
        h("p", { class: "small muted" }, `${c.topic} · ${c.kind === "number" ? "Number to know" : "Term"} · Box ${ctx.store.card(c.id)?.box ?? 1}`),
        h("button", { class: "flash", type: "button", "aria-label": flipped ? "Card, answer shown" : "Card. Tap to show the answer", onclick: () => { if (!flipped) { flipped = true; show(); } } },
          h("span", { class: "front" }, c.front),
          flipped ? h("span", { class: "backtext" }, c.back) : h("span", { class: "muted small", style: "margin-top:14px" }, "Tap to show the answer"),
          flipped && c.nec_ref ? h("span", { class: "cite small", style: "margin-top:10px;align-self:center" }, `See ${c.nec_ref}`) : null),
        flipped ? h("div", { class: "btns" }, h("button", { class: "btn", type: "button", onclick: () => grade(false) }, "Missed it"),
          h("button", { class: "btn primary", type: "button", onclick: () => grade(true) }, "Got it")) : null);
    };
    ctx.keys = (e) => {
      if (!flipped && (e.key === " " || e.key === "Enter")) { e.preventDefault(); flipped = true; show(); }
      else if (flipped && e.key === "1") grade(false);
      else if (flipped && (e.key === "2" || e.key === "Enter")) { e.preventDefault(); grade(true); }
    };
    show();
  }

  if (!cards.length) root.append(back("#/practice", "Practice"), h("h1", null, "Flashcards"), h("p", { class: "muted" }, "No flashcards are available for your state."));
  else { onLeave(ctx, leave); homeScreen(); }
  return root;
}
