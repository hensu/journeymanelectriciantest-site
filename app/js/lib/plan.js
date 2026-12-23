// The study plan built from the answers given before sign-up. Pure, so the iPhone app can mirror it.
import { FREE_DAILY } from "./access.js";

// [value, label]
export const EXAM_WHEN = [["soon", "In the next 2 weeks"], ["months", "In 1 to 2 months"], ["later", "In 3 months or more"], ["unbooked", "I have not booked it yet"]];
// [value, label, one-line description]
export const CALC_FEEL = [["solid", "Solid", "I get most of them right"], ["shaky", "Shaky", "I know the steps but slip on the numbers"], ["none", "Not started", "I have not practiced them yet"]];
export const labelOf = (list, value) => (list.find(([v]) => v === value) || [])[1] ?? null;

// One line under the exam date choice.
export const EXAM_NOTE = {
  soon: "That is close. Every day counts from here.", months: "Enough time if you practice most days.",
  later: "Plenty of time. A steady pace will do it.", unbooked: "No date yet is fine. Start now and book when your scores hold.",
};
// Shown on the plan when the exam is inside two months.
export const PLAN_URGENCY = {
  soon: "Your exam is within 2 weeks. Do your 20 questions today.", months: "Your exam is within 2 months. Practice most days to be ready.",
};

const DAILY = { soon: 20, months: 15, later: 10, unbooked: 10 };
export const FOCUS_CALC = "calc", FOCUS_MIXED = "mixed";

// { examWhen, calcFeel, missedTypes[] } -> { dailyTarget, focus }
// focus is the first calculation type missed in the check ("box_fill"), else "calc" (all calculation types) when the
// calculations feel shaky or not started, else "mixed". The free plan allows FREE_DAILY questions a day, so the target never goes above it.
export function studyPlan({ examWhen, calcFeel, missedTypes = [] } = {}) {
  const dailyTarget = Math.min(DAILY[examWhen] ?? DAILY.unbooked, FREE_DAILY);
  const focus = missedTypes && missedTypes.length ? missedTypes[0] : calcFeel === "shaky" || calcFeel === "none" ? FOCUS_CALC : FOCUS_MIXED;
  return { dailyTarget, focus };
}

// The plans screen is offered once, right after the first signed-in landing: only where plans are on sale,
// never to a paid account, and never again once it has been shown in this browser.
export const softPaywallDue = ({ signedIn, enforced, paid, seen }) => !!signedIn && !!enforced && !paid && !seen;

// ---------- the three-question calculation check ----------
// Difficulty of each check question: a little tougher than the level the visitor chose.
const CHECK_LEVELS = { none: ["easy", "medium", "medium"], shaky: ["medium", "medium", "hard"], solid: ["hard", "hard", "hard"] };
export const checkDifficulties = (calcFeel) => [...(CHECK_LEVELS[calcFeel] ?? CHECK_LEVELS.shaky)];

// One [type, difficulty] per difficulty, every type different. available(type, difficulty) says what may be shown
// for the state. A difficulty with no type left is dropped.
export function pickCheckTypes(types, difficulties, available, rng) {
  const out = [];
  for (const d of difficulties) {
    const pool = types.filter((t) => available(t, d) && !out.some(([used]) => used === t));
    if (pool.length) out.push([rng.choice(pool), d]);
  }
  return out;
}

// answers: [{ item, picked }] for the questions that were answered. item is a generated question.
export function checkResult(answers) {
  const missed = answers.filter((a) => a.picked !== a.item.correct);
  return { correct: answers.length - missed.length, count: answers.length, missedTypes: [...new Set(missed.map((a) => a.item.type))] };
}
