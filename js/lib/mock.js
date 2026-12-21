// Mock exam builder and scorer: a JavaScript port of python/journeyman_content/mock.py.
// Driven entirely by the state config (states/XX.json); no state's values are hard-coded.
//
// Differences from mock.py (see also the notes at each spot):
//  - random.Random(str) is replaced by our own string-seeded RNG, so the order differs from the
//    Python sample mocks, but it is fixed for a given seed.
//  - Pools use the shared filter (filter.js) for knowledge and law items alike.
//  - Unless needs-review items are included, a generated question whose confidence is not
//    "high" is skipped like a duplicate stem.
//  - score(): pass_rule "single_section" returns the section's own pass/fail (mock.py returns None).

import { RNG } from "./rng.js";
import { generate } from "./generators.js";
import { filterItems } from "./filter.js";

const SEC_RE = /(\d{2,3})\.(\d+)/;
const pad = (n, w) => String(n).padStart(w, "0");
const sum = (a) => a.reduce((s, x) => s + x, 0);

// Largest-remainder allocation of `total` items across keys in proportion to weights.
export function proportional(weights, total) {
  const keys = Object.keys(weights);
  const s = sum(keys.map((k) => weights[k]));
  const out = {};
  if (total <= 0 || s <= 0) { for (const k of keys) out[k] = 0; return out; }
  const raw = {};
  for (const k of keys) { raw[k] = total * weights[k] / s; out[k] = Math.floor(raw[k]); }
  const left = total - sum(keys.map((k) => out[k]));
  const order = [...keys].sort((a, b) => (raw[b] - out[b]) - (raw[a] - out[a]) || weights[b] - weights[a]);
  for (const k of order.slice(0, left)) out[k] += 1;
  return out;
}

// [article, section] of the first code citation in a ref string; ["", ""] if none.
export function refKeys(ref) {
  const r = ref || "";
  if (r.startsWith("NFPA") || r.startsWith("OSHA")) return ["", ""];
  let m = SEC_RE.exec(r);
  if (m) return [m[1], m[0]];
  m = /(?:Art\.|Article)\s*(\d{2,3})/.exec(r);
  if (m) return [m[1], ""];
  if (r.includes("Chapter 9")) return ["CH9", ""];
  return ["", ""];
}

export function rowMatch(row, q) {
  const topics = row.topics;
  const hasTopics = Array.isArray(topics) && topics.length > 0;
  if (hasTopics && !topics.includes(q.topic_code)) return false;
  const prefixes = row.ref_prefixes;
  if (!prefixes || !prefixes.length) return hasTopics;
  const excluded = row.exclude_topics ?? ["SAF", "COM"];
  if (excluded.includes(q.topic_code) && !(hasTopics && topics.includes(q.topic_code))) return false;
  const [art, sec] = refKeys(q.nec_ref || "");
  for (const p of prefixes) {
    if (p.includes(".")) { if (sec && (sec === p || sec.startsWith(p))) return true; }
    else if (p === art) return true;
  }
  return false;
}

export class MockBuilder {
  // cfg: parsed states/XX.json; knowledge: content/knowledge.json items; law: state_law/XX.json (whole file) or null
  constructor(cfg, knowledge, lawPack, { includeNeedsReview = false, seed = 2026 } = {}) {
    this.cfg = cfg; this.state = cfg.state; this.edition = cfg.nec_edition;
    this.seed = seed; this.includeNeedsReview = includeNeedsReview;
    const opts = { includeNeedsReview };
    this.bank = filterItems(knowledge, cfg, opts);
    // Optional-study law packs stay out of mocks.
    this.law = lawPack && !lawPack.optional_study ? filterItems(lawPack.items, cfg, opts) : [];
    this.rows = cfg.sections.flatMap((sec) => sec.outline.map((row) => [sec, row]));
    this._assignPools();
  }

  _assignPools() {
    const pools = (this.pools = {}); const taken = new Set();
    const key = (sec, row) => `${sec.id}/${row.id}`;
    const hasPrefix = (row) => Array.isArray(row.ref_prefixes) && row.ref_prefixes.length > 0;
    const kRows = this.rows.filter(([, row]) => row.source === "knowledge");
    // rows with ref_prefixes claim first (config order), then topic-only rows
    for (const [sec, row] of [...kRows.filter(([, r]) => hasPrefix(r)), ...kRows.filter(([, r]) => !hasPrefix(r))]) {
      const pool = this.bank.filter((q) => !taken.has(q.id) && rowMatch(row, q));
      for (const q of pool) taken.add(q.id);
      pools[key(sec, row)] = pool;
    }
    for (const [sec, row] of kRows) { // rows that also take whatever is left of some topics
      if (!row.also_topics || !row.also_topics.length) continue;
      const extra = this.bank.filter((q) => !taken.has(q.id) && row.also_topics.includes(q.topic_code));
      for (const q of extra) taken.add(q.id);
      pools[key(sec, row)].push(...extra);
    }
    const lawTaken = new Set();
    for (const [sec, row] of this.rows) {
      if (row.source !== "state_law") continue;
      const cats = row.categories;
      const pool = this.law.filter((q) => !lawTaken.has(q.id) && (!cats || !cats.length || cats.includes(q.category)));
      for (const q of pool) lawTaken.add(q.id);
      pools[key(sec, row)] = pool;
    }
    for (const [k, pool] of Object.entries(pools)) {
      pool.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      new RNG(`${this.seed}-${this.state}-${k}`).shuffle(pool);
    }
    this.unclaimed = this.bank.length - taken.size;
  }

  // Scored items per row (official outline) plus unscored extras spread in proportion to the outline.
  _rowCounts(sec) {
    const weights = {}; for (const r of sec.outline) if (r.items) weights[r.id] = r.items;
    const extra = proportional(weights, sec.mock_unscored || 0);
    const out = {}; for (const r of sec.outline) out[r.id] = [r.items, extra[r.id] || 0];
    return out;
  }

  capacity() {
    const caps = {};
    for (const sec of this.cfg.sections) {
      const counts = this._rowCounts(sec);
      for (const row of sec.outline) {
        if (row.source === "generators") continue;
        const n = counts[row.id][0] + counts[row.id][1];
        if (n) caps[`${sec.id}/${row.id}`] = Math.floor((this.pools[`${sec.id}/${row.id}`] || []).length / n);
      }
    }
    const vals = Object.values(caps);
    return { mocks: vals.length ? Math.min(...vals) : 0, by_row: caps, bank_size_used: this.bank.length,
      unclaimed_knowledge_items: this.unclaimed, edition: this.edition, include_needs_review: this.includeNeedsReview };
  }

  // Rows whose pool cannot fill even one mock.
  shortfalls() {
    const out = [];
    for (const sec of this.cfg.sections) {
      const counts = this._rowCounts(sec);
      for (const row of sec.outline) {
        if (row.source === "generators") continue;
        const need = counts[row.id][0] + counts[row.id][1]; const have = (this.pools[`${sec.id}/${row.id}`] || []).length;
        if (have < need) out.push({ section: sec.id, row: row.id, need, have });
      }
    }
    return out;
  }

  _pick(pool, n, index, salt) {
    const start = index * n;
    if (start + n <= pool.length) return [pool.slice(start, start + n), false];
    // beyond non-repeating capacity (or short pool): reuse with a fresh shuffle
    const p = new RNG(`${this.seed}-${salt}-${index}`).shuffle([...pool]);
    return [p.slice(0, n), true];
  }

  _genItems(sec, row, n, index, startNo, seen, diffs) {
    const out = [];
    const r = new RNG(`${this.seed}-${this.state}-${index}-${sec.id}-${row.id}`);
    const choices = row.generator_map;
    const usable = (q) => !seen.has(q.stem) && (this.includeNeedsReview || q.confidence === "high");
    for (let j = 0; j < n; j++) {
      const attempt25 = (difficulty) => {
        let q;
        for (let attempt = 0; attempt < 25; attempt++) {
          const g = choices[(j + attempt) % choices.length];
          q = generate(g.type, difficulty, r.randrange(1 << 30), this.edition, g.kwargs || {});
          if (usable(q)) return [q, true];
        }
        return [q, false];
      };
      let [q, ok] = attempt25(diffs[(startNo + j) % diffs.length]);
      // Deviation from mock.py: needs-review output counts as unusable; fall back to "medium",
      // and if that fails too, keep the last question so the row is always filled.
      if (!ok && !this.includeNeedsReview) [q] = attempt25("medium");
      seen.add(q.stem); out.push(q);
    }
    return out;
  }

  _section(sec, index) {
    const counts = this._rowCounts(sec); let items = []; const repeats = [];
    const mix = sec.difficulty_mix ?? { easy: 0.25, medium: 0.5, hard: 0.25 };
    const ngen = sum(sec.outline.filter((r) => r.source === "generators").map((r) => counts[r.id][0] + counts[r.id][1]));
    const w = {}; for (const [k, v] of Object.entries(mix)) w[k] = Math.trunc(v * 100);
    const diffs = [];
    for (const [d, c] of Object.entries(proportional(w, Math.max(ngen, 1)))) for (let i = 0; i < c; i++) diffs.push(d);
    new RNG(`${this.seed}-${this.state}-${index}-${sec.id}-diff`).shuffle(diffs);
    const seen = new Set(); let gno = 0;
    for (const row of sec.outline) {
      const [sc, ex] = counts[row.id]; const n = sc + ex;
      if (!n) continue;
      let got;
      if (row.source === "generators") {
        got = this._genItems(sec, row, n, index, gno, seen, diffs); gno += n;
        got.forEach((q, k) => { q.id = `C-${this.state}-${pad(index, 3)}-${sec.id}-${row.id}-${pad(k + 1, 2)}`; });
      } else {
        const [picked, rep] = this._pick(this.pools[`${sec.id}/${row.id}`] || [], n, index, `${sec.id}/${row.id}`);
        if (rep) repeats.push(row.id);
        got = picked.map((q) => ({ ...q }));
      }
      const idx = got.map((_, i) => i);
      const uns = new Set(new RNG(`${this.seed}-${this.state}-${index}-${sec.id}-${row.id}-unscored`).sample(idx, Math.min(ex, got.length)));
      got.forEach((q, k) => { q.outline_row = row.id; q.outline_label = row.label; q.source = row.source; q.scored = !uns.has(k); });
      items = items.concat(got);
    }
    new RNG(`${this.seed}-${this.state}-${index}-${sec.id}-order`).shuffle(items);
    const nScored = items.filter((q) => q.scored).length;
    const passMark = sec.pass_score || Math.ceil(sec.pass_percent / 100 * nScored - 1e-9);
    return { id: sec.id, title: sec.title, time_limit_min: sec.time_limit_min ?? null, pass_percent: sec.pass_percent ?? null,
      items_total: items.length, items_scored: nScored, pass_mark: passMark, rows_reused: repeats,
      rows: sec.outline.map((r) => ({ id: r.id, label: r.label })), items };
  }

  build(index = 0) {
    const sections = this.cfg.sections.map((sec) => this._section(sec, index));
    const answer_key = {};
    for (const s of sections) for (const q of s.items) answer_key[q.id] = q.correct;
    return { mock_id: `${this.state}-${this.edition}-${pad(index, 3)}`, state: this.state, nec_edition: this.edition,
      exam_provider: this.cfg.exam_provider ?? null, exam_name: this.cfg.exam_name ?? null, pass_rule: this.cfg.pass_rule,
      include_needs_review: this.includeNeedsReview, sections, answer_key };
  }
}

// answers: { item_id: letter }. Per-section scored results and pass/fail under the state's pass_rule.
export function score(exam, answers) {
  const res = exam.sections.map((s) => {
    const sc = s.items.filter((q) => q.scored);
    const right = sc.filter((q) => answers[q.id] === q.correct).length;
    return { id: s.id, title: s.title, correct: right, scored: sc.length, pass_mark: s.pass_mark,
      percent: sc.length ? Math.round(1000 * right / sc.length) / 10 : 0, passed: right >= s.pass_mark };
  });
  let passed;
  if (exam.pass_rule === "total") {
    passed = sum(res.map((r) => r.correct)) >= sum(exam.sections.map((s) => s.pass_mark));
  } else {
    // each_section: every section must pass. single_section: the one section decides.
    passed = res.every((r) => r.passed);
  }
  return { sections: res, passed };
}

// Scored results per outline row, in outline order: [{ section, row, label, correct, scored, unscored }]
export function rowBreakdown(exam, answers) {
  const out = [];
  for (const s of exam.sections) {
    const rows = new Map(s.rows.map((r) => [r.id, { section: s.id, row: r.id, label: r.label, correct: 0, scored: 0, unscored: 0 }]));
    for (const q of s.items) {
      const r = rows.get(q.outline_row);
      if (!q.scored) { r.unscored++; continue; }
      r.scored++; if (answers[q.id] === q.correct) r.correct++;
    }
    out.push(...[...rows.values()].filter((r) => r.scored + r.unscored > 0));
  }
  return out;
}
