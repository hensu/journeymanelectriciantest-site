// Calculation-question generators: a JavaScript port of python/journeyman_content/generators.py.
//
// Each generator is split in two:
//   pick(difficulty, rng, edition, kwargs) -> inputs   (random choice of inputs)
//   make(inputs, difficulty, edition, rng) -> question (answer, worked steps, options)
// computeAnswer(type, inputs, difficulty, edition) recomputes the answer from inputs alone.
//
// The table values below are individual numbers used for arithmetic only. They are never
// displayed as tables; the app shows citations.

import { RNG } from "./rng.js";
import { t, isSpanish } from "./i18n.js";

export const EDITIONS = ["2020", "2023", "2026"];
export const DIFFICULTIES = ["easy", "medium", "hard"];
const SQRT3 = 1.732; // exam convention

export function edRefs(edition) {
  if (edition === "2026") return {
    gl_va: 2, gl_ref: "120.41", sa_ref: "120.52", demand_tbl: "Table 120.45", fixed_ref: "120.53", dryer_ref: "120.54",
    range_tbl: "Table 120.55", noncoinc_ref: "120.60", ev_ref: "120.57", ev_rule: "nameplate", art: "Article 120",
    fdr_cond: "215.4(A)", fdr_ocpd: "215.5", amb_tbl: "Table 310.15(B)(1)(1)", adj_tbl: "Table 310.15(C)(1)",
    box_tbl: "Table 314.16(B)(1)", box_conf: "high", xfmr_tbl: "Table 450.5(B)", vd_notes: "210.19 / 215.4 informational notes" };
  if (edition === "2023") return {
    gl_va: 3, gl_ref: "220.41", sa_ref: "220.52", demand_tbl: "Table 220.45", fixed_ref: "220.53", dryer_ref: "220.54",
    range_tbl: "Table 220.55", noncoinc_ref: "220.60", ev_ref: "220.57", ev_rule: "max7200", art: "Article 220",
    fdr_cond: "215.2(A)(1)", fdr_ocpd: "215.3", amb_tbl: "Table 310.15(B)(1)(1)", adj_tbl: "Table 310.15(C)(1)",
    box_tbl: "Table 314.16(B)(1)", box_conf: "high", xfmr_tbl: "Table 450.3(B)", vd_notes: "210.19(A) / 215.2(A) informational notes" };
  if (edition === "2020") return {
    gl_va: 3, gl_ref: "220.12 (Table 220.12)", sa_ref: "220.52", demand_tbl: "Table 220.42", fixed_ref: "220.53", dryer_ref: "220.54",
    range_tbl: "Table 220.55", noncoinc_ref: "220.60", ev_ref: null, ev_rule: null, art: "Article 220",
    fdr_cond: "215.2(A)(1)", fdr_ocpd: "215.3", amb_tbl: "Table 310.15(B)(1)", adj_tbl: "Table 310.15(C)(1)",
    box_tbl: "Table 314.16(B)", box_conf: "high", xfmr_tbl: "Table 450.3(B)", vd_notes: "210.19(A) / 215.2(A) informational notes" };
  throw new Error(`unsupported edition ${edition}`);
}

// ---------------------------------------------------------------------------------------
// Table values (internal)
// ---------------------------------------------------------------------------------------
const T310_16_CU = new Map([ // size -> [60C, 75C, 90C]
  ["14", [15, 20, 25]], ["12", [20, 25, 30]], ["10", [30, 35, 40]], ["8", [40, 50, 55]],
  ["6", [55, 65, 75]], ["4", [70, 85, 95]], ["3", [85, 100, 115]], ["2", [95, 115, 130]],
  ["1", [110, 130, 145]], ["1/0", [125, 150, 170]], ["2/0", [145, 175, 195]],
  ["3/0", [165, 200, 225]], ["4/0", [195, 230, 260]], ["250", [215, 255, 290]],
  ["300", [240, 285, 320]], ["350", [260, 310, 350]], ["400", [280, 335, 380]], ["500", [320, 380, 430]],
]);
const SIZES = [...T310_16_CU.keys()];
const T310_12_CU = [[100, "4"], [110, "3"], [125, "2"], [150, "1"], [175, "1/0"], [200, "2/0"],
  [225, "3/0"], [250, "4/0"], [300, "250"], [350, "350"], [400, "400"]];
const CM = { "14": 4110, "12": 6530, "10": 10380, "8": 16510, "6": 26240, "4": 41740, "3": 52620,
  "2": 66360, "1": 83690, "1/0": 105600, "2/0": 133100, "3/0": 167800, "4/0": 211600 };
const K_CU = 12.9;
const THHN_AREA = { "14": 0.0097, "12": 0.0133, "10": 0.0211, "8": 0.0366, "6": 0.0507, "4": 0.0824,
  "3": 0.0973, "2": 0.1158, "1": 0.1562, "1/0": 0.1855, "2/0": 0.2223, "3/0": 0.2679, "4/0": 0.3237 };
const EMT = [["1/2", 0.304], ["3/4", 0.533], ["1", 0.864], ["1-1/4", 1.496], ["1-1/2", 2.036], ["2", 3.356],
  ["2-1/2", 5.858], ["3", 8.846]];
const EMT_AREA = Object.fromEntries(EMT);
const EMT_SIZES = EMT.map((e) => e[0]);
const FILL = { 1: 0.53, 2: 0.31, over2: 0.40, nipple: 0.60 };
const BOX = [["4 x 1-1/4 in. square", 18.0], ["4 x 1-1/2 in. square", 21.0], ["4 x 2-1/8 in. square", 30.3],
  ["4-11/16 x 1-1/2 in. square", 29.5], ["4-11/16 x 2-1/8 in. square", 42.0],
  ["3 x 2 x 2-1/2 in. device", 12.5], ["3 x 2 x 2-3/4 in. device", 14.0], ["3 x 2 x 3-1/2 in. device", 18.0],
  ["4 x 1-1/2 in. octagon", 15.5], ["4 x 2-1/8 in. octagon", 21.5]];
const BOX_VOL = Object.fromEntries(BOX);
const COND_VOL = { "14": 2.0, "12": 2.25, "10": 2.5, "8": 3.0, "6": 5.0 };
const FLC_3PH = new Map([ // hp -> [208V, 230V, 460V]
  ["5", [16.7, 15.2, 7.6]], ["7-1/2", [24.2, 22, 11]], ["10", [30.8, 28, 14]], ["15", [46.2, 42, 21]],
  ["20", [59.4, 54, 27]], ["25", [74.8, 68, 34]], ["30", [88, 80, 40]], ["40", [114, 104, 52]], ["50", [143, 130, 65]]]);
const MOTOR_VOLTS = [208, 230, 460];
const OCPD_PCT = { "inverse-time breaker": 2.5, "dual-element (time-delay) fuse": 1.75, "nontime-delay fuse": 3.0 };
const STD_OCPD = [15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100, 110, 125, 150, 175, 200, 225, 250,
  300, 350, 400, 450, 500, 600, 700, 800];
const AMBIENT = { "31-35": [0.91, 0.94, 0.96], "36-40": [0.82, 0.88, 0.91], "41-45": [0.71, 0.82, 0.87],
  "46-50": [0.58, 0.75, 0.82], "51-55": [0.41, 0.67, 0.76] };
const ADJ = [[3, 1.0], [6, 0.8], [9, 0.7], [20, 0.5], [30, 0.45], [40, 0.4]];
const GEC = [["2", "8"], ["1/0", "6"], ["3/0", "4"], ["350", "2"], ["500", "1/0"]]; // largest service size -> GEC
const EGC = [[15, "14"], [20, "12"], [60, "10"], [100, "8"], [200, "6"], [300, "4"], [400, "3"],
  [500, "2"], [600, "1"], [800, "1/0"]];
const LIGHT_DEMAND = [[3000, 1.0], [120000, 0.35], [Infinity, 0.25]];
const APPLIANCES = [["dishwasher", 1200], ["disposal", 900], ["water heater", 4500], ["microwave", 1500], ["compactor", 800]];

// ---------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------
const range = (a, b, step) => { const o = []; for (let x = a; x < b; x += step) o.push(x); return o; };
const sum = (a) => a.reduce((s, x) => s + x, 0);
const nextStd = (a) => STD_OCPD.find((s) => s >= a - 1e-9) ?? STD_OCPD[STD_OCPD.length - 1];
const stdAtOrBelow = (a) => { const c = STD_OCPD.filter((s) => s <= a + 1e-9); return c.length ? c[c.length - 1] : STD_OCPD[0]; };
const minSize = (amps, col) => SIZES.find((s) => T310_16_CU.get(s)[col] >= amps - 1e-9) ?? SIZES[SIZES.length - 1];
const sz = (s) => (/^\d+$/.test(s) && Number(s) >= 250 ? `${s} kcmil` : `${s} AWG`);
const r_ = (x, nd = 1) => { const p = 10 ** nd; return Math.round((x + 1e-9) * p) / p; };
// number with thousands separators and nd decimals (Python's f"{x:,.{nd}f}")
export function fmt(x, nd = 0) {
  const [i, f] = x.toFixed(nd).split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (f ? "." + f : "");
}
const num = (x, unit = "", nd = 1) => `${fmt(r_(x, nd), nd)} ${unit}`.trim();
const pyf = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x)); // how Python prints a float
const pct100 = (x) => Math.round(x * 100);

// ---- wording helpers. In English each one returns exactly the text the Python reference prints. ----
// A citation inside a sentence: "Table 310.16" reads "Tabla 310.16" in Spanish.
export function localRef(ref) {
  if (!isSpanish() || !ref) return ref;
  return ref.replace(/\bTable\b/g, "Tabla").replace(/\bChapter\b/g, "Capítulo").replace(/\bArticle\b/g, "Artículo")
    .replace(/\bAnnex\b/g, "Anexo").replace(/\binformational notes\b/g, "notas informativas");
}
const unitWord = (u) => (u === "ohms" ? t("ohms") : u);
function boxName(b) {
  const i = b.lastIndexOf(" "); const dims = b.slice(0, i); const kind = b.slice(i + 1);
  return kind === "square" ? t("{dims} square", { dims }) : kind === "device" ? t("{dims} device", { dims }) : kind === "octagon" ? t("{dims} octagon", { dims }) : b;
}
const applianceName = (n) => ({ dishwasher: t("dishwasher"), disposal: t("disposal"), "water heater": t("water heater"), microwave: t("microwave"), compactor: t("compactor") })[n] ?? n;
const deviceName = (n) => ({ "inverse-time breaker": t("inverse-time breaker"), "dual-element (time-delay) fuse": t("dual-element (time-delay) fuse"), "nontime-delay fuse": t("nontime-delay fuse") })[n] ?? n;
const electrodeName = (n) => ({ "metal underground water pipe": t("metal underground water pipe"), "building steel": t("building steel"), "ground rod": t("ground rod") })[n] ?? n;
export const difficultyLabel = (d) => ({ easy: t("easy"), medium: t("medium"), hard: t("hard") })[d] ?? d;

// correct and wrongs are raw values; f(v) -> text. Returns 4 distinct option texts.
function options(rng, correct, wrongs, f) {
  const ct = f(correct); const seen = new Set([ct]); const w = [];
  for (const x of wrongs) {
    const t = f(x);
    if (!seen.has(t)) { seen.add(t); w.push(t); }
    if (w.length === 3) break;
  }
  for (let k = 1; w.length < 3 && k < 200; k++) { // pad with plausible neighbours
    for (const x of [correct * (1 + 0.1 * k), correct * (1 - 0.1 * k)]) {
      const t = f(x);
      if (!seen.has(t) && w.length < 3) { seen.add(t); w.push(t); }
    }
  }
  const letter = rng.choice("ABCD"); const opts = {}; let i = 0;
  for (const l of "ABCD") opts[l] = l === letter ? ct : w[i++];
  return { opts, letter, ct };
}

function sizeOptions(rng, correct, wrongSizes) {
  const ws = wrongSizes.filter((s) => s !== correct && SIZES.includes(s));
  const i = SIZES.indexOf(correct);
  for (const d of [1, -1, 2, -2, 3]) { const j = i + d; if (j >= 0 && j < SIZES.length) ws.push(SIZES[j]); }
  const ws2 = [];
  for (const s of ws) if (s !== correct && !ws2.includes(s)) ws2.push(s);
  return options(rng, correct, ws2.slice(0, 3), sz);
}

function q(base) {
  return { nec_editions: [...EDITIONS], state_scope: "all", confidence: "high", review_check: "", ...base };
}

// ---------------------------------------------------------------------------------------
// 1. Voltage drop
// ---------------------------------------------------------------------------------------
const voltage_drop = {
  pick(d, rng) {
    let size, volts, amps, L, phase = 1;
    if (d === "easy") {
      size = rng.choice(["12", "10", "8"]); volts = size === "12" ? 120 : 240;
      amps = rng.choice([12, 16, 20, 24]); L = rng.choice([50, 75, 100, 125]);
    } else if (d === "medium") {
      size = rng.choice(["10", "8", "6", "4"]); volts = 240;
      amps = rng.choice([24, 30, 36, 40, 48]); L = rng.choice([100, 150, 175, 200, 225]);
    } else {
      size = rng.choice(["6", "4", "3", "2", "1"]); volts = rng.choice([208, 480]);
      amps = rng.choice([40, 50, 60, 70, 80]); L = rng.choice([150, 200, 250, 300, 350]); phase = 3;
    }
    return { phase, volts, amps, length_ft: L, size, ask: d === "hard" ? "percent" : "volts" };
  },
  make(inp, d, edition, rng) {
    const E = edRefs(edition);
    const { phase, volts, amps, size } = inp; const L = inp.length_ft;
    const cm = CM[size]; const mult = phase === 1 ? 2 : SQRT3;
    const vd = mult * K_CU * amps * L / cm;
    const askPct = inp.ask === "percent";
    const pct = vd / volts * 100;
    const ph = phase === 1 ? t("single-phase") : t("three-phase");
    const sv = { ph, volts, amps, size: sz(size), L };
    const stem = askPct
      ? t("A {ph} {volts}-V load draws {amps} A and is supplied by {size} copper conductors {L} ft long (one way). Using K = 12.9, what is the approximate voltage drop as a percentage of the source voltage?", sv)
      : t("A {ph} {volts}-V load draws {amps} A and is supplied by {size} copper conductors {L} ft long (one way). Using K = 12.9, what is the approximate voltage drop?", sv);
    let correct, wr, f, val, unit;
    if (askPct) {
      correct = pct; wr = [pct * 2 / SQRT3, (2 * K_CU * amps * L / cm) / volts * 100 * 2, pct / 2];
      f = (v) => `${r_(v, 2).toFixed(2)}%`; val = r_(pct, 2); unit = "%";
    } else {
      correct = vd; wr = [vd / 2, vd * 2, (phase === 1 ? SQRT3 : 2) * K_CU * amps * L / cm];
      f = (v) => num(v, "V", 2); val = r_(vd, 2); unit = "V";
    }
    const { opts, letter, ct } = options(rng, correct, wr, f);
    const m = phase === 1 ? "2" : "1.732";
    const steps = [t("Circular mils of {size} (Chapter 9, Table 8) = {cm}.", { size: sz(size), cm: fmt(cm) }),
      `VD = ${m} x K x I x L / CM = ${m} x 12.9 x ${amps} x ${L} / ${fmt(cm)} = ${vd.toFixed(2)} V.`];
    if (askPct) steps.push(t("Percent = {vd} / {volts} x 100 = {pct}%.", { vd: vd.toFixed(2), volts, pct: pct.toFixed(2) }));
    return q({ type: "voltage_drop", topic_code: "BRN", difficulty: d, stem, options: opts, correct: letter,
      answer_value: val, answer_text: ct, unit, steps,
      explanation: t("Single-phase uses 2KIL/CM, three-phase uses 1.732KIL/CM. Common mistakes: using the wrong multiplier or forgetting to double the one-way length."),
      nec_refs: ["Chapter 9, Table 8", E.vd_notes], inputs: inp, nec_editions: [edition] });
  },
};

// ---------------------------------------------------------------------------------------
// 2. Conduit fill
// ---------------------------------------------------------------------------------------
const conduit_fill = {
  pick(d, rng) {
    let mix;
    if (d === "easy") mix = [[rng.choice(["12", "10"]), rng.randint(4, 9)]];
    else if (d === "medium") {
      const [a, b] = rng.sample(["12", "10", "8", "6"], 2);
      mix = [[a, rng.randint(3, 8)], [b, rng.randint(2, 6)]];
    } else {
      const [a, b, c] = rng.sample(["10", "8", "6", "4", "3", "2", "1/0"], 3);
      mix = [[a, rng.randint(2, 6)], [b, rng.randint(2, 4)], [c, rng.randint(1, 3)]];
    }
    return { mix, nipple: d === "hard" && rng.random() < 0.3 };
  },
  make(inp, d, edition, rng) {
    // mix is a list of [size, count] pairs (a {size: count} object is also accepted)
    const mix = Array.isArray(inp.mix) ? inp.mix : Object.entries(inp.mix);
    const nipple = !!inp.nipple;
    const total = sum(mix.map(([s, n]) => THHN_AREA[s] * n));
    const ncond = sum(mix.map(([, n]) => n));
    const pct = nipple ? FILL.nipple : (ncond > 2 ? FILL.over2 : FILL[ncond]);
    const pick = EMT_SIZES.find((s) => EMT_AREA[s] * pct >= total - 1e-9) ?? EMT_SIZES[EMT_SIZES.length - 1];
    const altPct = nipple ? 0.40 : 0.53;
    const i = EMT_SIZES.indexOf(pick);
    let wrong = [EMT_SIZES.find((s) => EMT_AREA[s] * altPct >= total) ?? EMT_SIZES[EMT_SIZES.length - 1]];
    wrong = wrong.concat(EMT_SIZES.filter((s) => s !== pick).sort((a, b) => {
      const ia = EMT_SIZES.indexOf(a), ib = EMT_SIZES.indexOf(b);
      return Math.abs(ia - i) - Math.abs(ib - i) || ib - ia;
    }));
    wrong = [...new Set(wrong)].filter((w) => w !== pick);
    const { opts, letter, ct } = options(rng, pick, wrong, (s) => t("{s} in. EMT", { s }));
    const desc = mix.map(([s, n]) => `${n} - ${sz(s)}`).join(", ");
    const stem = nipple ? t("What is the minimum trade size EMT nipple (24 in. or less) for these THHN copper conductors: {desc}?", { desc })
      : t("What is the minimum trade size EMT for these THHN copper conductors: {desc}?", { desc });
    const p = pct100(pct);
    const steps = mix.map(([s, n]) => t("{size} THHN area (Chapter 9, Table 5) = {area} sq in. x {n} = {total} sq in.", { size: sz(s), area: THHN_AREA[s], n, total: (THHN_AREA[s] * n).toFixed(4) }));
    steps.push(t("Total conductor area = {total} sq in.", { total: total.toFixed(4) }),
      nipple ? t("Allowed fill = {p}% (nipple, Note 4).", { p }) : t("Allowed fill = {p}% (Chapter 9, Table 1).", { p }),
      t("Smallest EMT with {p}% area >= {total}: {pick} in. ({area} x {pct} = {prod} sq in.).", { p, total: total.toFixed(4), pick, area: EMT_AREA[pick], pct, prod: (EMT_AREA[pick] * pct).toFixed(3) }));
    return q({ type: "conduit_fill", topic_code: "WIR", difficulty: d, stem, options: opts, correct: letter,
      answer_value: pick, answer_text: ct, unit: "trade size", steps,
      explanation: t("Add conductor areas from Table 5, then compare with the raceway's allowable fill area from Table 4 at the Table 1 percentage. Common mistakes: using 53% for several conductors or total area instead of the 40% column."),
      nec_refs: ["Chapter 9, Table 1", "Chapter 9, Table 4", "Chapter 9, Table 5"], inputs: { mix, nipple } });
  },
};

// ---------------------------------------------------------------------------------------
// 3. Box fill
// ---------------------------------------------------------------------------------------
const box_fill = {
  pick(d, rng) {
    const size = d !== "hard" ? rng.choice(["14", "12"]) : rng.choice(["14", "12", "10"]);
    const insulated = d === "easy" ? rng.randint(2, 6) : rng.randint(4, 8);
    const devices = d === "easy" ? 0 : rng.randint(1, 2);
    const clamps = d !== "easy" && rng.random() < 0.6;
    const egcs = d === "easy" ? 0 : rng.randint(1, 4);
    const fixture_studs = d === "hard" && rng.random() < 0.5 ? 1 : 0;
    return { size, insulated, devices, clamps, egcs, fixture_studs, ask: d === "hard" ? "box" : "volume" };
  },
  make(inp, d, edition, rng) {
    const E = edRefs(edition);
    const { size, insulated, devices, egcs } = inp; const clamps = !!inp.clamps; const studs = inp.fixture_studs || 0;
    const v = COND_VOL[size];
    const count = insulated + 2 * devices + (clamps ? 1 : 0) + (egcs ? 1 : 0) + studs;
    const need = count * v;
    const askBox = inp.ask === "box";
    let o, ans, unit;
    if (askBox) {
      // one box per volume so the answer is unambiguous (non-device boxes win a tie)
      const sorted = BOX.map((b, i) => [b, i]).sort((a, b) =>
        a[0][1] - b[0][1] || (a[0][0].includes("device") - b[0][0].includes("device")) || a[1] - b[1]).map((x) => x[0]);
      const uniq = new Map();
      for (const [name, vol] of sorted) if (!uniq.has(vol)) uniq.set(vol, name);
      const boxes = [...uniq.entries()].map(([vol, name]) => [name, vol]).sort((a, b) => a[1] - b[1]);
      const fit = boxes.find((b) => b[1] >= need - 1e-9) ?? boxes[boxes.length - 1];
      const wrongs = boxes.map((b) => b[0]).filter((n) => n !== fit[0]);
      wrongs.sort((a, b) => Math.abs(BOX_VOL[a] - fit[1]) - Math.abs(BOX_VOL[b] - fit[1]));
      const smaller = wrongs.filter((b) => BOX_VOL[b] < fit[1]);
      const larger = wrongs.filter((b) => BOX_VOL[b] > fit[1]);
      let cand = smaller.slice(0, 2).concat(larger.slice(0, 2));
      cand = cand.concat(wrongs.filter((b) => !cand.includes(b))).slice(0, 3);
      cand = cand.sort((a, b) => (BOX_VOL[a] > fit[1]) - (BOX_VOL[b] > fit[1])).slice(0, 3);
      o = options(rng, fit[0], cand, (b) => `${boxName(b)} (${pyf(BOX_VOL[b])} cu in.)`);
      ans = fit[0]; unit = "box";
    } else {
      const other = COND_VOL[size === "14" ? "12" : "14"];
      const wr = [];
      if (egcs > 1) wr.push((count - 1 + egcs) * v);   // counted every EGC
      if (devices) wr.push((count - devices) * v);     // counted each device once
      wr.push(count * other, (count + 1) * v, (count - 1) * v, (count + 2) * v);
      o = options(rng, need, wr, (x) => num(x, "cu in.", 2));
      ans = r_(need, 2); unit = "cu in.";
    }
    const parts = [t("{n} insulated {size} AWG conductors", { n: insulated, size })];
    if (devices) parts.push(devices > 1 ? t("{n} devices on separate yokes", { n: devices }) : t("{n} device on a yoke", { n: devices }));
    if (clamps) parts.push(t("internal cable clamps"));
    if (egcs) parts.push(egcs > 1 ? t("{n} equipment grounding conductors", { n: egcs }) : t("{n} equipment grounding conductor", { n: egcs }));
    if (studs) parts.push(t("one luminaire stud"));
    const stem = askBox ? t("A metal box contains {parts}. Which is the smallest listed metal box that can hold them?", { parts: parts.join(", ") })
      : t("A metal box contains {parts}. What minimum box volume is required?", { parts: parts.join(", ") });
    const adds = [t("{n} conductors", { n: insulated })];
    if (devices) adds.push(t("{n} for device(s) (2 each)", { n: 2 * devices }));
    if (clamps) adds.push(t("1 for clamps"));
    if (egcs) adds.push(t("1 for all EGCs together"));
    if (studs) adds.push(t("1 for the stud"));
    const steps = [t("Each {size} AWG conductor = {v} cu in. ({tbl}).", { size, v: pyf(v), tbl: localRef(E.box_tbl) }),
      t("Count: {adds} = {count}.", { adds: adds.join(" + "), count }),
      t("Required volume = {count} x {v} = {need} cu in.", { count, v: pyf(v), need: need.toFixed(2) })];
    if (askBox) steps.push(t("Smallest box with at least {need} cu in. = {box} ({vol} cu in.).", { need: need.toFixed(2), box: boxName(ans), vol: pyf(BOX_VOL[ans]) }));
    return q({ type: "box_fill", topic_code: "WIR", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: ans, answer_text: o.ct, unit, steps,
      explanation: t("Count conductor volumes under 314.16(B): devices count double, all EGCs count once, clamps count once, studs count once. Common mistakes: counting each EGC or counting a device once."),
      nec_refs: ["314.16(B)", E.box_tbl, "Table 314.16(A)"], inputs: inp, nec_editions: [edition],
      confidence: E.box_conf, review_check: E.box_conf === "high" ? "" : `${E.box_tbl} designation in the ${edition} NEC` });
  },
};

// ---------------------------------------------------------------------------------------
// 4. Dwelling load, standard method
// ---------------------------------------------------------------------------------------
function lightDemand(va) {
  let rem = va, prev = 0, tot = 0;
  for (const [lim, f] of LIGHT_DEMAND) {
    const part = Math.min(rem, lim - prev);
    if (part <= 0) break;
    tot += part * f; rem -= part; prev = lim;
  }
  return tot;
}
function rangeDemand(kw) {
  if (kw <= 12) return 8000;
  const over = Math.trunc(kw - 12) + ((kw - 12) % 1 >= 0.5 ? 1 : 0); // each kW or major fraction over 12
  return 8000 * (1 + 0.05 * over);
}

const dwelling_load = {
  pick(d, rng, edition) {
    const E = edRefs(edition);
    const area = rng.choice(range(1500, 3601, 100));
    if (d === "easy") return { area };
    const range_kw = d === "hard" ? rng.choice([8, 10, 12, 13, 14, 15, 16]) : rng.choice([8, 10, 12]);
    const dryer = rng.choice([4500, 5000, 5500, 6000]);
    const appliances = rng.sample(APPLIANCES, rng.choice([3, 4, 5]));
    const heat = d === "hard" ? rng.choice([7500, 10000, 12000]) : rng.choice([5000, 7500]);
    const ac = rng.choice([3600, 4800, 6000]);
    const ev = d === "hard" && E.ev_rule ? rng.choice([0, 5760, 7680, 9600, 11520]) : 0;
    return { area, range_kw, dryer, appliances, heat, ac, ev };
  },
  make(inp, d, edition, rng) {
    const E = edRefs(edition); const va = E.gl_va; const otherVa = va === 2 ? 3 : 2;
    const area = inp.area; const sa = 3000, laundry = 1500;
    const gl = area * va; const base = gl + sa + laundry; const light = lightDemand(base);
    let stem, steps, o, val, unit;
    if (d === "easy") {
      stem = t("A {area} sq ft one-family dwelling has the required two small-appliance circuits and one laundry circuit. Using the {edition} NEC standard method, what is the demand load for general lighting, small-appliance, and laundry loads?", { area: fmt(area), edition });
      const wr = [lightDemand(area * otherVa + sa + laundry), base, lightDemand(gl)];
      steps = [t("General lighting: {area} x {va} VA = {gl} VA ({ref}).", { area: fmt(area), va, gl: fmt(gl), ref: localRef(E.gl_ref) }),
        t("Add small-appliance 3,000 VA and laundry 1,500 VA ({ref}): {base} VA.", { ref: E.sa_ref, base: fmt(base) }),
        t("Demand ({tbl}): first 3,000 at 100% + {rest} x 35% = {light} VA.", { tbl: localRef(E.demand_tbl), rest: fmt(base - 3000), light: fmt(light) })];
      o = options(rng, light, wr, (v) => num(v, "VA", 0));
      val = r_(light, 0); unit = "VA";
    } else {
      const { range_kw, dryer, heat, ac } = inp; const apps = inp.appliances; const evName = inp.ev || 0;
      const ev = evName && E.ev_rule ? (E.ev_rule === "max7200" ? Math.max(7200, evName) : evName) : 0;
      const appSum = sum(apps.map((a) => a[1])); const appD = appSum * (apps.length >= 4 ? 0.75 : 1.0);
      const dryD = Math.max(5000, dryer); const rngD = rangeDemand(range_kw); const hvac = Math.max(heat, ac);
      const total = light + appD + dryD + rngD + hvac + ev;
      const amps = total / 240;
      const appTxt = apps.map(([n, v]) => `${applianceName(n)} ${fmt(v)} VA`).join(", ");
      const sv = { area: fmt(area), range_kw, dryer: fmt(dryer), apps: appTxt, heat: fmt(heat), ac: fmt(ac), edition,
        ev: ev ? t(", and a {w}-W EV charger", { w: fmt(evName) }) : "" };
      let svc, rating;
      if (d === "medium") {
        stem = t("A {area} sq ft one-family dwelling (120/240 V) has: a {range_kw}-kW range, a {dryer}-W dryer, fastened-in-place appliances ({apps}), {heat} W of electric heat and a {ac}-VA air conditioner{ev}. Using the {edition} NEC standard method, what is the calculated load in amperes?", sv);
        const wr = [(total - hvac + heat + ac) / 240, (light + appSum + dryD + rngD + hvac + ev) / 240, (total + gl / 2) / 240];
        o = options(rng, amps, wr, (v) => num(v, "A", 1)); val = r_(amps, 1); unit = "A";
      } else {
        const row = T310_12_CU.find(([a]) => a >= amps - 1e-9);
        svc = row ? row[1] : "400"; rating = row ? row[0] : 400;
        stem = t("A {area} sq ft one-family dwelling (120/240 V) has: a {range_kw}-kW range, a {dryer}-W dryer, fastened-in-place appliances ({apps}), {heat} W of electric heat and a {ac}-VA air conditioner{ev}. Using the {edition} NEC standard method, what is the minimum size copper service-entrance conductor using Table 310.12 (83% rule)?", sv);
        const w0 = T310_12_CU.find(([a]) => a >= (total * 1.25) / 240);
        o = sizeOptions(rng, svc, [w0 ? w0[1] : "400", minSize(amps, 1), minSize(amps, 0)]); val = svc; unit = "size";
      }
      steps = [t("General lighting {area} x {va} = {gl} VA ({ref}); + 3,000 small appliance + 1,500 laundry = {base} VA.", { area: fmt(area), va, gl: fmt(gl), ref: localRef(E.gl_ref), base: fmt(base) }),
        t("{tbl} demand: {light} VA.", { tbl: localRef(E.demand_tbl), light: fmt(light) }),
        apps.length >= 4 ? t("Fastened appliances: {sum} VA x 75% (4 or more) = {demand} VA.", { sum: fmt(appSum), demand: fmt(appD) })
          : t("Fastened appliances: {sum} VA at 100% (fewer than 4).", { sum: fmt(appSum) }),
        t("Dryer: larger of 5,000 or nameplate = {v} VA ({ref}).", { v: fmt(dryD), ref: E.dryer_ref }),
        t("Range {kw} kW: {tbl} Col C = {v} VA.", { kw: range_kw, tbl: localRef(E.range_tbl), v: fmt(rngD) }),
        t("Heat {heat} vs A/C {ac}: use the larger = {v} VA ({ref}).", { heat: fmt(heat), ac: fmt(ac), v: fmt(hvac), ref: E.noncoinc_ref })];
      if (ev) steps.push(E.ev_rule === "nameplate" ? t("EV charger = {v} VA ({ref}: nameplate).", { v: fmt(ev), ref: E.ev_ref })
        : t("EV charger = {v} VA ({ref}: larger of 7,200 W or nameplate).", { v: fmt(ev), ref: E.ev_ref }));
      steps.push(t("Total = {total} VA / 240 V = {amps} A.", { total: fmt(total), amps: amps.toFixed(1) }));
      if (d === "hard") steps.push(t("Table 310.12: next rating >= {amps} A is {rating} A -> {size} Cu.", { amps: amps.toFixed(1), rating, size: sz(svc) }));
    }
    const evTxt = E.ev_rule === "nameplate" ? t(", EVSE at nameplate") : E.ev_rule === "max7200" ? t(", EVSE at the larger of 7,200 W or nameplate") : "";
    return q({ type: "dwelling_load", topic_code: "SVC", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: val, answer_text: o.ct, unit, steps,
      explanation: t("{edition} NEC standard method ({art}): {va} VA/sq ft lighting, 1,500 VA per small-appliance and laundry circuit, {demand_tbl} demand, 75% for 4+ fastened appliances, dryer min 5,000, range per {range_tbl}, larger of heat or A/C{ev}. {no125}Common mistakes: using {other} VA/sq ft (the other edition's value), adding both heat and A/C, skipping the 75% factor.",
        { edition, art: localRef(E.art), va, demand_tbl: localRef(E.demand_tbl), range_tbl: localRef(E.range_tbl), ev: evTxt,
          no125: edition === "2026" ? t("No 125% factor inside the load calc. ") : "", other: otherVa }),
      nec_refs: [E.gl_ref, E.sa_ref, E.demand_tbl, E.fixed_ref, E.dryer_ref, E.range_tbl, E.noncoinc_ref, E.ev_ref, "Table 310.12"].filter(Boolean),
      inputs: inp, nec_editions: [edition] });
  },
};

// ---------------------------------------------------------------------------------------
// 5. Motor branch circuit
// ---------------------------------------------------------------------------------------
const motor_circuit = {
  pick(d, rng) {
    const hp = rng.choice([...FLC_3PH.keys()]); const vi = rng.choice([0, 1, 2]); const volts = MOTOR_VOLTS[vi];
    if (d === "easy") return { hp, volts, ask: "conductor_ampacity" };
    if (d === "medium") return { hp, volts, device: rng.choice(Object.keys(OCPD_PCT)), ask: "ocpd" };
    const flc = FLC_3PH.get(hp)[vi];
    const sf = rng.choice([1.0, 1.15]); const fla = r_(flc * rng.choice([0.92, 0.95, 0.97, 1.02]), 1);
    return { hp, volts, fla, sf, ask: rng.choice(["overload", "conductor_size"]) };
  },
  make(inp, d, edition, rng) {
    const { hp, volts } = inp; const flc = FLC_3PH.get(hp)[MOTOR_VOLTS.indexOf(volts)];
    let stem, o, steps, val, unit, refs;
    if (inp.ask === "conductor_ampacity") {
      const amp = flc * 1.25;
      stem = t("What is the minimum ampacity for branch-circuit conductors supplying a {hp}-hp, {volts}-V, three-phase continuous-duty motor?", { hp, volts });
      o = options(rng, amp, [flc, flc * 1.15, flc * 1.75], (v) => num(v, "A", 2));
      steps = [t("FLC from Table 430.250 = {flc} A.", { flc }), `125% x ${flc} = ${amp.toFixed(2)} A (430.22).`];
      val = r_(amp, 2); unit = "A"; refs = ["Table 430.250", "430.22"];
    } else if (inp.ask === "ocpd") {
      const dev = inp.device; const pct = OCPD_PCT[dev];
      const raw = flc * pct; const ans = nextStd(raw);
      stem = t("A {hp}-hp, {volts}-V, three-phase squirrel-cage motor (not Design B energy-efficient) is protected by a {dev}. Using the basic Table 430.52 percentage and the next-size-up allowance, what is the maximum rating?", { hp, volts, dev: deviceName(dev) });
      const wr = [stdAtOrBelow(raw), nextStd(flc * 1.25), nextStd(flc * (pct !== 2.5 ? 2.5 : 1.75))];
      o = options(rng, ans, wr, (v) => `${Math.trunc(v)} A`);
      steps = [t("FLC (Table 430.250) = {flc} A.", { flc }), t("{dev}: {pct}% x {flc} = {raw} A (Table 430.52).", { dev: deviceName(dev), pct: pct100(pct), flc, raw: raw.toFixed(1) }),
        t("Next standard size up (430.52(C)(1) Exc. 1, 240.6(A)) = {ans} A.", { ans })];
      val = ans; unit = "A"; refs = ["Table 430.250", "Table 430.52", "430.52(C)(1)", "240.6(A)"];
    } else if (inp.ask === "overload") {
      const { fla, sf } = inp; const pct = sf >= 1.15 ? 1.25 : 1.15;
      const ans = fla * pct;
      stem = t("A {hp}-hp, {volts}-V three-phase motor has a nameplate FLA of {fla} A and a service factor of {sf}. What is the maximum setting of a separate overload device under the basic rule?", { hp, volts, fla: pyf(fla), sf: sf.toFixed(2) });
      const wr = [flc * pct, fla * (pct === 1.25 ? 1.15 : 1.25), fla * (pct === 1.25 ? 1.40 : 1.30)];
      o = options(rng, ans, wr, (v) => num(v, "A", 2));
      steps = [t("Overloads use nameplate FLA = {fla} A (430.6(A)(2)).", { fla: pyf(fla) }), `SF ${sf.toFixed(2)} -> ${pct100(pct)}% (430.32(A)(1)).`,
        `${pyf(fla)} x ${pct} = ${ans.toFixed(2)} A.`];
      val = r_(ans, 2); unit = "A"; refs = ["430.6(A)(2)", "430.32(A)(1)"];
    } else {
      const { fla } = inp; const amp = flc * 1.25; const size = minSize(amp, 1);
      stem = t("What is the minimum THWN copper conductor size (75°C terminations) for a {hp}-hp, {volts}-V three-phase motor? The nameplate FLA is {fla} A.", { hp, volts, fla: pyf(fla) });
      o = sizeOptions(rng, size, [minSize(flc, 1), minSize(fla * 1.25, 1), minSize(amp, 0)]);
      steps = [t("Use table FLC, not nameplate: {flc} A (430.6(A)(1)).", { flc }), `125% x ${flc} = ${amp.toFixed(2)} A (430.22).`,
        t("Table 310.16, 75°C column: {size} ({amps} A).", { size: sz(size), amps: T310_16_CU.get(size)[1] })];
      val = size; unit = "size"; refs = ["430.6(A)(1)", "430.22", "Table 310.16"];
    }
    return q({ type: "motor_circuit", topic_code: "MOT", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: val, answer_text: o.ct, unit, steps,
      explanation: t("Conductors and short-circuit protection use the table FLC; overloads use nameplate FLA. Common mistakes: mixing nameplate and table current, rounding the breaker down, or using 125% for short-circuit protection."),
      nec_refs: refs, inputs: inp });
  },
};

// ---------------------------------------------------------------------------------------
// 6. Ampacity correction and adjustment
// ---------------------------------------------------------------------------------------
const ampacity = {
  pick(d, rng) {
    const size = rng.choice(["12", "10", "8", "6", "4", "3", "2", "1/0"]);
    const ambient = d !== "easy" ? rng.choice(Object.keys(AMBIENT)) : null;
    const ccc = d === "easy" ? rng.choice([4, 6, 7, 9]) : d === "medium" ? 3 : rng.choice([3, 4, 5, 6, 7, 8, 9]);
    return { size, ambient, ccc };
  },
  make(inp, d, edition, rng) {
    const E = edRefs(edition);
    const { size, ccc } = inp; const amb = inp.ambient || null;
    const row = T310_16_CU.get(size); const base = row[2];
    const af = amb ? AMBIENT[amb][2] : 1.0;
    const adj = ADJ.find(([n]) => ccc <= n)[1];
    const ans = base * af * adj;
    let stem = amb ? t("What is the adjusted ampacity of {size} THHN copper (90°C) with an ambient temperature of {amb}°C and {ccc} current-carrying conductors in the raceway?", { size: sz(size), amb, ccc })
      : t("What is the adjusted ampacity of {size} THHN copper (90°C) with {ccc} current-carrying conductors in the raceway?", { size: sz(size), ccc });
    if (d === "hard") stem += t(" (Give the derated value before checking termination limits.)");
    const wr = [row[1] * af * adj, base * af, amb ? base * adj : (adj !== 0.7 ? base * 0.7 : base * 0.8)];
    const { opts, letter, ct } = options(rng, ans, wr, (v) => num(v, "A", 2));
    const steps = [t("Table 310.16, 90°C column: {base} A.", { base })];
    if (amb) steps.push(t("Ambient {amb}°C factor (90°C column, {tbl}) = {af}.", { amb, tbl: localRef(E.amb_tbl), af }));
    steps.push(t("{ccc} CCC adjustment = {pct}% ({tbl}).", { ccc, pct: pct100(adj), tbl: localRef(E.adj_tbl) }));
    steps.push(`${base} x ${pyf(af)} x ${pyf(adj)} = ${ans.toFixed(2)} A.`);
    return q({ type: "ampacity", topic_code: "BRN", difficulty: d, stem, options: opts, correct: letter,
      answer_value: r_(ans, 2), answer_text: ct, unit: "A", steps,
      explanation: t("Start from the 90°C column for derating, multiply by the ambient correction factor and the conductor-count adjustment. Common mistakes: starting at 75°C, or applying only one factor."),
      nec_refs: ["Table 310.16", E.amb_tbl, E.adj_tbl], inputs: inp, nec_editions: [edition] });
  },
};

// ---------------------------------------------------------------------------------------
// 7. Feeder sizing
// ---------------------------------------------------------------------------------------
const feeder_sizing = {
  pick(d, rng) { return { cont: rng.choice(range(20, 161, 4)), noncont: rng.choice(range(10, 121, 5)) }; },
  make(inp, d, edition, rng) {
    const E = edRefs(edition); const FC = E.fdr_cond, FO = E.fdr_ocpd;
    const cont = inp.cont, non = inp.noncont; const need = cont * 1.25 + non;
    let stem, o, steps, val, unit, refs;
    if (d === "easy") {
      stem = t("A feeder supplies {cont} A of continuous load and {non} A of noncontinuous load. What minimum ampacity must the feeder conductors have (before adjustment)?", { cont, non });
      o = options(rng, need, [cont + non, (cont + non) * 1.25, cont + non * 1.25], (v) => num(v, "A", 1));
      steps = [`125% x ${cont} = ${(cont * 1.25).toFixed(1)} A; + ${non} A = ${need.toFixed(1)} A (${FC}).`];
      val = r_(need, 1); unit = "A"; refs = [FC];
    } else if (d === "medium") {
      const ans = nextStd(need);
      stem = t("A feeder carries {cont} A continuous and {non} A noncontinuous load. What is the minimum standard overcurrent device rating?", { cont, non });
      o = options(rng, ans, [nextStd(cont + non), nextStd((cont + non) * 1.25), stdAtOrBelow(need)], (v) => `${Math.trunc(v)} A`);
      steps = [`125% x ${cont} + ${non} = ${need.toFixed(1)} A (${FO}).`, t("Next standard rating (240.6(A)) = {ans} A.", { ans })];
      val = ans; unit = "A"; refs = [FO, "240.6(A)"];
    } else {
      const size = minSize(need, 1);
      stem = t("A feeder supplies {cont} A continuous and {non} A noncontinuous load. Terminations are rated 75°C. What is the minimum THWN copper conductor size?", { cont, non });
      o = sizeOptions(rng, size, [minSize(cont + non, 1), minSize(need, 0), minSize(need, 2)]);
      steps = [t("Required ampacity = 125% x {cont} + {non} = {need} A ({ref}).", { cont, non, need: need.toFixed(1), ref: FC }),
        t("Table 310.16, 75°C column: {size} ({amps} A) (110.14(C)).", { size: sz(size), amps: T310_16_CU.get(size)[1] })];
      val = size; unit = "size"; refs = [FC, "110.14(C)", "Table 310.16"];
    }
    return q({ type: "feeder_sizing", topic_code: "FDR", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: val, answer_text: o.ct, unit, steps,
      explanation: t("Feeder conductors and OCPDs: 125% of continuous plus 100% of noncontinuous ({edition} NEC {fc} and {fo}). Common mistakes: applying 125% to everything or not at all, using the 90°C column.", { edition, fc: FC, fo: FO }),
      nec_refs: refs, inputs: inp, nec_editions: [edition] });
  },
};

// ---------------------------------------------------------------------------------------
// 8. GEC / EGC sizing
// ---------------------------------------------------------------------------------------
const gec_egc = {
  pick(d, rng) {
    if (d === "hard" || (d === "medium" && rng.random() < 0.5)) {
      return { ask: "egc", ocpd: rng.choice([30, 40, 60, 90, 100, 125, 150, 200, 225, 300, 400, 600, 800]), parallel: d === "hard" };
    }
    const service = rng.choice(["4", "3", "2", "1", "1/0", "2/0", "3/0", "4/0", "250", "300", "350", "400", "500"]);
    const electrode = d === "medium" ? rng.choice(["metal underground water pipe", "building steel", "ground rod"]) : "metal underground water pipe";
    return { ask: "gec", service, electrode };
  },
  make(inp, d, edition, rng) {
    let stem, o, steps, refs, val, conf = "high", rc = "";
    if (inp.ask === "egc") {
      const { ocpd } = inp; const parallel = !!inp.parallel;
      const idx = EGC.findIndex(([lim]) => ocpd <= lim); const egc = EGC[idx][1]; const last = EGC.length - 1;
      const wrong = [EGC[Math.max(0, idx - 1)][1], EGC[Math.min(last, idx + 1)][1], EGC[Math.min(last, idx + 2)][1]];
      stem = parallel
        ? t("A feeder protected at {ocpd} A has its ungrounded conductors run in parallel in two raceways. What minimum copper EGC must be installed in each raceway?", { ocpd })
        : t("What is the minimum copper equipment grounding conductor for a circuit protected by a {ocpd}-A overcurrent device?", { ocpd });
      o = sizeOptions(rng, egc, wrong);
      steps = [t("Table 250.122: OCPD {ocpd} A -> {size} copper.", { ocpd, size: sz(egc) })];
      if (parallel) steps.push(t("Parallel runs: a full-size EGC (based on the OCPD) goes in each raceway (250.122(F))."));
      refs = ["Table 250.122"].concat(parallel ? ["250.122(F)"] : []); val = egc;
    } else {
      const svc = inp.service; const electrode = inp.electrode;
      const i = SIZES.indexOf(svc);
      const gec = GEC.find(([lim]) => i <= SIZES.indexOf(lim))[1];
      let ans = gec, note = "";
      if (electrode === "ground rod" && ["4", "2", "1/0"].includes(gec)) {
        ans = "6"; note = t("A GEC that is the sole connection to a rod need not be larger than 6 AWG copper (250.66(A)).");
      }
      stem = t("What is the minimum copper grounding electrode conductor for a service with {size} copper service-entrance conductors, connected to a {electrode}?", { size: sz(svc), electrode: electrodeName(electrode) });
      o = sizeOptions(rng, ans, [gec !== ans ? gec : "6", "8", "4", "2"]);
      steps = [t("Table 250.66: {svc} Cu service -> {gec} Cu GEC.", { svc: sz(svc), gec: sz(gec) })].concat(note ? [note] : []);
      refs = ["Table 250.66"].concat(note ? ["250.66(A)"] : []); val = ans;
    }
    return q({ type: "gec_egc", topic_code: "SVC", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: val, answer_text: o.ct, unit: "size", steps,
      explanation: t("GECs are sized from the largest service conductor (Table 250.66); EGCs from the OCPD rating (Table 250.122). Common mistakes: using the wrong table, or oversizing a rod GEC."),
      nec_refs: refs, inputs: inp, confidence: conf, review_check: rc });
  },
};

// ---------------------------------------------------------------------------------------
// 9. Three-phase power and transformers
// ---------------------------------------------------------------------------------------
const theory_3ph = {
  pick(d, rng, edition, kw = {}) {
    const mode = kw.mode ?? { easy: "current", medium: rng.choice(["current", "power"]), hard: rng.choice(["power", "transformer"]) }[d];
    if (mode === "current") return { mode, kva: d === "easy" ? rng.choice([15, 30, 45, 75]) : rng.choice([112.5, 150, 225, 300]), volts: rng.choice([208, 480]) };
    if (mode === "power") return { mode, volts: rng.choice([208, 240, 480]), amps: rng.choice([20, 30, 40, 50, 60, 75]), pf: d === "hard" ? rng.choice([0.9, 0.85, 0.8]) : 1.0 };
    return { mode, kva: rng.choice([30, 45, 75, 112.5, 150]), primary_v: 480 };
  },
  make(inp, d, edition, rng) {
    const E = edRefs(edition); const mode = inp.mode;
    let ans, stem, wr, steps, unit, nd;
    if (mode === "current") {
      const { kva } = inp; const v = inp.volts;
      ans = kva * 1000 / (SQRT3 * v);
      stem = t("What is the full-load current of a {kva}-kVA, {v}-V three-phase load?", { kva, v });
      wr = [kva * 1000 / v, kva * 1000 / (3 * v), ans * 1.25];
      steps = [`I = VA / (1.732 x V) = ${fmt(kva * 1000)} / (1.732 x ${v}) = ${ans.toFixed(1)} A.`];
      unit = "A"; nd = 1;
    } else if (mode === "power") {
      const v = inp.volts, i = inp.amps, pf = inp.pf ?? 1.0;
      ans = SQRT3 * v * i * pf / 1000;
      stem = pf !== 1.0 ? t("A three-phase {v}-V load draws {i} A per line at a power factor of {pf}. What is the true power in kW?", { v, i, pf })
        : t("A three-phase {v}-V load draws {i} A per line. What is the true power in kW?", { v, i });
      wr = [v * i * pf / 1000, pf !== 1 ? SQRT3 * v * i / 1000 : 3 * v * i / 1000, ans / SQRT3 * 2];
      steps = [`P = 1.732 x V x I x PF = 1.732 x ${v} x ${i} x ${pyf(pf)} = ${fmt(ans * 1000)} W = ${ans.toFixed(2)} kW.`];
      unit = "kW"; nd = 2;
    } else {
      const { kva } = inp; const vp = inp.primary_v ?? 480;
      const ip = kva * 1000 / (SQRT3 * vp); ans = ip * 1.25;
      stem = t("A {kva}-kVA, {vp}-V primary, three-phase transformer is protected on the primary only. What is the maximum primary overcurrent device rating before rounding up?", { kva, vp });
      wr = [ip, ip * 2.5, kva * 1000 / vp * 1.25];
      steps = [t("Primary current = {va} / (1.732 x {vp}) = {ip} A.", { va: fmt(kva * 1000), vp, ip: ip.toFixed(1) }),
        t("Primary-only protection: 125% x {ip} = {ans} A ({tbl}); next standard size permitted = {std} A.", { ip: ip.toFixed(1), ans: ans.toFixed(1), tbl: localRef(E.xfmr_tbl), std: nextStd(ans) })];
      unit = "A"; nd = 1;
    }
    const { opts, letter, ct } = options(rng, ans, wr, (x) => num(x, unit, nd));
    const xf = mode === "transformer";
    return q({ type: "theory_3ph", topic_code: xf ? "EQP" : "THEORY", difficulty: d, stem, options: opts, correct: letter,
      answer_value: r_(ans, nd), answer_text: ct, unit, steps,
      explanation: t("Three-phase: VA = 1.732 x V x I. Common mistakes: dropping the 1.732, using 3 instead of 1.732, or ignoring power factor."),
      nec_refs: [t("Ohm's law / power formulas")].concat(xf ? [E.xfmr_tbl] : []), inputs: inp,
      nec_editions: xf ? [edition] : [...EDITIONS] });
  },
};

// ---------------------------------------------------------------------------------------
// 10. PV and EV charging
// ---------------------------------------------------------------------------------------
const pv_evse = {
  pick(d, rng) {
    if (d === "easy" || (d === "medium" && rng.random() < 0.5)) return { mode: "evse", amps: rng.choice([16, 24, 32, 40, 48, 64, 80]) };
    return { mode: "pv", isc: rng.choice([9.2, 9.8, 10.4, 11.1, 13.9, 14.5]), strings: d === "medium" ? rng.choice([1, 2]) : rng.choice([2, 3]) };
  },
  make(inp, d, edition, rng) {
    let stem, o, steps, val, unit, refs;
    if (inp.mode === "evse") {
      const amps = inp.amps; const ans = nextStd(amps * 1.25);
      stem = t("An EV charger is rated {amps} A. What is the minimum standard branch-circuit overcurrent device?", { amps });
      const wr = [nextStd(amps), stdAtOrBelow(amps * 1.25 - 0.1), nextStd(amps * 1.5), nextStd(amps * 2)];
      o = options(rng, ans, wr, (v) => `${Math.trunc(v)} A`);
      steps = [t("EVSE is a continuous load (625.41)."), t("125% x {amps} = {load} A (210.20(A)); standard size = {ans} A (240.6(A)).", { amps, load: (amps * 1.25).toFixed(0), ans })];
      val = ans; unit = "A"; refs = ["625.41", "210.20(A)", "240.6(A)"];
    } else {
      const { isc, strings } = inp; const imax = isc * strings * 1.25; const amp = imax * 1.25;
      let ans, wr;
      if (d === "hard") {
        ans = amp;
        stem = t("PV output combines {strings} parallel strings with module Isc = {isc} A. Before any correction or adjustment, what minimum conductor ampacity is required?", { strings, isc });
        wr = [imax, isc * strings, isc * strings * 1.25 * 1.25 * 1.25];
        steps = [t("Max current = {strings} x {isc} x 1.25 = {imax} A (690.8(A)).", { strings, isc, imax: imax.toFixed(2) }), t("Conductor ampacity = 125% x {imax} = {amp} A (690.8(B)).", { imax: imax.toFixed(2), amp: amp.toFixed(2) })];
      } else {
        ans = imax;
        stem = strings > 1 ? t("A PV source circuit has {strings} parallel strings of modules with Isc = {isc} A. What is the maximum circuit current?", { strings, isc })
          : t("A PV source circuit has {strings} parallel string of modules with Isc = {isc} A. What is the maximum circuit current?", { strings, isc });
        wr = [isc * strings, amp, isc * 1.25];
        steps = [t("Max current = {strings} x {isc} x 1.25 = {imax} A (690.8(A)).", { strings, isc, imax: imax.toFixed(2) })];
      }
      o = options(rng, ans, wr, (v) => num(v, "A", 2));
      val = r_(ans, 2); unit = "A"; refs = ["690.8(A)", "690.8(B)"];
    }
    return q({ type: "pv_evse", topic_code: "REN", difficulty: d, stem, options: o.opts, correct: o.letter,
      answer_value: val, answer_text: o.ct, unit, steps,
      explanation: t("EVSE is continuous (125%); PV maximum current is 125% of Isc and conductors carry another 125%. Common mistakes: skipping one 125% factor or applying it twice."),
      nec_refs: refs, inputs: inp });
  },
};

// ---------------------------------------------------------------------------------------
// 11. Ohm's law and basic circuits (edition-independent)
// ---------------------------------------------------------------------------------------
// Two inputs are added that the Python reference leaves out of `inputs`:
//   series (hard):  target_index  which resistor's voltage is asked for
//   parallel:       ask           "resistance" (total R) or "current" (total I)
const ohms_law = {
  pick(d, rng, edition, kw = {}) {
    const mode = kw.mode ?? { easy: rng.choice(["voltage", "current", "resistance", "power"]),
      medium: rng.choice(["power", "series", "current", "resistance"]), hard: rng.choice(["series", "parallel"]) }[d];
    if (mode === "voltage") return { mode, amps: rng.choice([2, 4, 5, 8, 10, 12, 15]), ohms: rng.choice([4, 6, 8, 10, 12, 16, 20]) };
    if (mode === "current") return { mode, volts: rng.choice([120, 208, 240, 277]), ohms: rng.choice([8, 10, 12, 15, 16, 20, 24, 30]) };
    if (mode === "resistance") return { mode, volts: rng.choice([120, 240]), watts: rng.choice([600, 1000, 1200, 1500, 1800, 2400, 3000, 4500]) };
    if (mode === "power") return { mode, volts: rng.choice([120, 240]), amps: rng.choice([5, 8, 10, 12.5, 15, 16, 20]) };
    if (mode === "series") {
      const inp = { mode, resistors: rng.sample([4, 6, 8, 10, 12, 15, 20, 24, 30], 3), volts: rng.choice([120, 240]) };
      if (d === "hard") inp.target_index = rng.randrange(3);
      return inp;
    }
    return { mode: "parallel", resistors: rng.sample([6, 10, 12, 15, 20, 30, 60], 3), volts: rng.choice([120, 240]),
      ask: rng.random() < 0.5 ? "resistance" : "current" };
  },
  make(inp, d, edition, rng) {
    const mode = inp.mode; let nd = 2, ans, unit, stem, wr, steps;
    if (mode === "voltage") {
      const i = inp.amps, r = inp.ohms; ans = i * r; unit = "V";
      stem = t("A {r}-ohm resistive load draws {i} A. What voltage is applied across it?", { r, i });
      wr = [i / r, r !== i * i ? r / i : i + r, i * r * 2];
      steps = [`E = I x R = ${i} x ${r} = ${ans} V.`];
    } else if (mode === "current") {
      const v = inp.volts, r = inp.ohms; ans = v / r; unit = "A";
      stem = t("A {r}-ohm heating element is connected to {v} V. How much current does it draw?", { r, v });
      wr = [v * r / 100, r / v * 100, v / r / 2];
      steps = [`I = E / R = ${v} / ${r} = ${ans.toFixed(2)} A.`];
    } else if (mode === "resistance") {
      const v = inp.volts, w = inp.watts; ans = v * v / w; unit = "ohms";
      stem = t("A resistive appliance is rated {w} W at {v} V. What is its resistance when operating?", { w: fmt(w), v });
      wr = [w / v, v / (w / v) * 2, w / (v * v) * 100];
      steps = [t("R = E² / P = {v}² / {w} = {vv} / {w} = {ans} ohms.", { v, w: fmt(w), vv: fmt(v * v), ans: ans.toFixed(2) })];
    } else if (mode === "power") {
      const v = inp.volts, i = inp.amps; const r = v / i; ans = i * i * r; unit = "W";
      if (d === "easy" || !Number.isInteger(r)) {
        stem = t("A resistive load on {v} V draws {i} A. How much power does it use?", { v, i });
        steps = [`P = E x I = ${v} x ${i} = ${fmt(ans)} W.`];
      } else {
        stem = t("A {r}-ohm resistor carries {i} A. How much power does it dissipate?", { r, i });
        steps = [`P = I² x R = ${i}² x ${r} = ${fmt(ans)} W.`];
      }
      wr = [ans / 2, ans * 2, v / i]; nd = 0;
    } else if (mode === "series") {
      const rs = inp.resistors, v = inp.volts; const rt = sum(rs); const i = v / rt;
      if (d === "hard") {
        const k = inp.target_index ?? 0; ans = i * rs[k]; unit = "V";
        stem = t("Resistors of {a}, {b}, and {c} ohms are connected in series across {v} V. What is the voltage across the {rk}-ohm resistor?", { a: rs[0], b: rs[1], c: rs[2], v, rk: rs[k] });
        const mx = Math.max(...rs);
        wr = [v / 3, rs[k] !== mx ? v * rs[k] / mx : v / rt, i];
        steps = [t("R total = {a} + {b} + {c} = {rt} ohms.", { a: rs[0], b: rs[1], c: rs[2], rt }), `I = ${v} / ${rt} = ${i.toFixed(3)} A.`, `E = I x R = ${i.toFixed(3)} x ${rs[k]} = ${ans.toFixed(2)} V.`];
      } else {
        ans = i; unit = "A";
        stem = t("Resistors of {a}, {b}, and {c} ohms are connected in series across {v} V. What current flows?", { a: rs[0], b: rs[1], c: rs[2], v });
        const par = 1 / sum(rs.map((x) => 1 / x));
        wr = [v / par, v / rs[0], v / (rt / 3)];
        steps = [t("R total = {a} + {b} + {c} = {rt} ohms.", { a: rs[0], b: rs[1], c: rs[2], rt }), `I = E / R = ${v} / ${rt} = ${ans.toFixed(2)} A.`];
      }
    } else {
      const rs = inp.resistors, v = inp.volts; const rt = 1 / sum(rs.map((x) => 1 / x)); const mn = Math.min(...rs);
      if ((inp.ask ?? "resistance") === "resistance") {
        ans = rt; unit = "ohms";
        stem = t("Resistors of {a}, {b}, and {c} ohms are connected in parallel. What is the total resistance?", { a: rs[0], b: rs[1], c: rs[2] });
        wr = [sum(rs), sum(rs) / 3, mn / 2 !== rt ? mn / 2 : mn];
        steps = [`1/R = 1/${rs[0]} + 1/${rs[1]} + 1/${rs[2]} = ${(1 / rt).toFixed(4)}`, t("R total = {rt} ohms (less than the smallest branch).", { rt: rt.toFixed(2) })];
      } else {
        ans = v / rt; unit = "A";
        stem = t("Resistors of {a}, {b}, and {c} ohms are connected in parallel across {v} V. What is the total current?", { a: rs[0], b: rs[1], c: rs[2], v });
        wr = [v / sum(rs), v / Math.max(...rs), v / (sum(rs) / 3)];
        steps = [t("Branch currents: {list}.", { list: rs.map((x) => `${v}/${x} = ${(v / x).toFixed(2)} A`).join(", ") }), `Total = ${ans.toFixed(2)} A.`];
      }
    }
    const { opts, letter, ct } = options(rng, ans, wr, (x) => num(x, unitWord(unit), nd));
    return q({ type: "ohms_law", topic_code: "THEORY", difficulty: d, stem, options: opts, correct: letter,
      answer_value: r_(ans, nd), answer_text: ct, unit, steps,
      explanation: t("Ohm's law: E = I x R; power: P = E x I = I² x R = E²/R. Series resistances add; parallel total is less than the smallest branch. Common mistakes: inverting the ratio, adding parallel resistances, or squaring the wrong quantity."),
      nec_refs: [t("Ohm's law / power formulas (not an NEC rule)")], inputs: inp });
  },
};

// ---------------------------------------------------------------------------------------
export const GENERATORS = { voltage_drop, conduit_fill, box_fill, dwelling_load, motor_circuit, ampacity,
  feeder_sizing, gec_egc, theory_3ph, pv_evse, ohms_law };
export const TYPES = Object.keys(GENERATORS);
export const TYPE_LABELS = {
  voltage_drop: "Voltage drop", conduit_fill: "Conduit fill", box_fill: "Box fill", dwelling_load: "Dwelling load",
  motor_circuit: "Motor circuits", ampacity: "Ampacity correction", feeder_sizing: "Feeder sizing",
  gec_egc: "Grounding conductor sizing", theory_3ph: "Three-phase and transformers", pv_evse: "PV and EV charging",
  ohms_law: "Ohm's law",
};
// The label in the current language. TYPE_LABELS itself stays English (it is read at import time).
export const typeLabel = (type) => (TYPE_LABELS[type] ? t(TYPE_LABELS[type]) : undefined);

function checkArgs(type, difficulty, edition) {
  if (!GENERATORS[type]) throw new Error(`unknown generator ${type}`);
  if (!DIFFICULTIES.includes(difficulty)) throw new Error(`unknown difficulty ${difficulty}`);
  if (!EDITIONS.includes(edition)) throw new Error(`edition must be one of ${EDITIONS}`);
}

// Build the full question (answer, steps, options) from given inputs.
export function makeQuestion(type, inputs, difficulty = "medium", edition = "2026", rng = new RNG("options")) {
  checkArgs(type, difficulty, edition);
  const out = GENERATORS[type].make(inputs, difficulty, edition, rng);
  out.edition = edition;
  return out;
}

// The answer computed from inputs alone: a number, or a string for size/trade-size/box answers.
export function computeAnswer(type, inputs, difficulty = "medium", edition = "2026") {
  return makeQuestion(type, inputs, difficulty, edition).answer_value;
}

// Generate one question for the requested edition. kwargs: { mode } for theory_3ph and ohms_law.
export function generate(type, difficulty = "medium", seed = null, edition = "2026", kwargs = {}) {
  checkArgs(type, difficulty, edition);
  const rng = new RNG(seed);
  const inputs = GENERATORS[type].pick(difficulty, rng, edition, kwargs);
  const out = makeQuestion(type, inputs, difficulty, edition, rng);
  out.seed = seed;
  return out;
}
