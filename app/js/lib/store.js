// Progress store. Pure logic over a Storage-like object ({ getItem, setItem }), so it runs
// under Node with a fake and in the browser with localStorage. Everything is one JSON blob.

import { studyPlan } from "./plan.js";

export const STORE_KEY = "kilohm.v1";
export const WEAK_MIN_ATTEMPTS = 5;
export const WEAK_BELOW = 0.7;
const HISTORY_MAX = 50;

const blank = () => ({
  state: null,            // selected state code
  dev: false,             // developer toggle: also show needs-review items
  topics: {},             // topicKey -> { seen, correct }
  items: {},              // item id -> 1 (last answer right) | 0 (wrong)
  cards: {},              // flashcard id -> { box, due }
  mocks: [],              // finished mocks, newest first
  activeMock: null,       // in-progress mock, survives a reload
  daily: { day: null, n: 0 }, // practice questions answered today (for the free plan's limit)
  bookmarks: {},          // item id -> 1. Not progress: reset() keeps them
  last: null,             // topic key of the last practice answer (not mocks), for "pick up where you left off"
  onboarded: false,       // the pre-sign-up flow is finished (set at the first sign-in). Not progress: reset() keeps it
  paywallSeen: false,     // the plans screen offered after sign-up has been shown once. reset() keeps it
  plan: null,             // study plan: { examWhen, calcFeel, check, missedTypes, focus, dailyTarget }. reset() keeps it
});

export class Store {
  constructor(storage) {
    this.storage = storage;
    let data = null;
    try { data = JSON.parse(storage.getItem(STORE_KEY) || "null"); } catch { data = null; }
    this.data = { ...blank(), ...(data && typeof data === "object" ? data : {}) };
    if (!this.data.bookmarks || typeof this.data.bookmarks !== "object") this.data.bookmarks = {};
  }
  save() { try { this.storage.setItem(STORE_KEY, JSON.stringify(this.data)); } catch { /* storage full or blocked */ } }
  reset() { const { state, dev, daily, bookmarks, onboarded, paywallSeen, plan } = this.data; this.data = { ...blank(), state, dev, daily, bookmarks, onboarded, paywallSeen, plan }; this.save(); }

  get state() { return this.data.state; }
  setState(code) { this.data.state = code; this.save(); }
  get dev() { return !!this.data.dev; }
  setDev(on) { this.data.dev = !!on; this.save(); }

  get onboarded() { return !!this.data.onboarded; }
  setOnboarded() { this.data.onboarded = true; this.save(); }
  get paywallSeen() { return !!this.data.paywallSeen; }
  setPaywallSeen() { this.data.paywallSeen = true; this.save(); }
  get plan() { return this.data.plan; }
  // Saves the answers and re-derives focus and dailyTarget from them, so the two can never drift apart.
  setPlan(answers) {
    const { examWhen, calcFeel, check = null, missedTypes = [] } = answers;
    this.data.plan = { examWhen, calcFeel, check, missedTypes, ...studyPlan({ examWhen, calcFeel, missedTypes }) };
    this.save(); return this.data.plan;
  }

  // One answered question. topicKey is a topic code ("BRN") or "LAW".
  recordAnswer(topicKey, correct, itemId = null, day = null) {
    if (day) { this.data.daily = { day, n: this.answeredOn(day) + 1 }; this.data.last = topicKey; }
    const t = (this.data.topics[topicKey] ||= { seen: 0, correct: 0 });
    t.seen++; if (correct) t.correct++;
    if (itemId) this.data.items[itemId] = correct ? 1 : 0;
    this.save();
  }
  answeredOn(day) { const d = this.data.daily; return d && d.day === day ? d.n : 0; }
  get lastTopic() { return this.data.last && this.data.topics[this.data.last] ? this.data.last : null; }
  itemResult(id) { return this.data.items[id]; }
  // Ids whose last answer was wrong. An id leaves the list when it is next answered correctly.
  mistakeIds() { return Object.keys(this.data.items).filter((id) => this.data.items[id] === 0); }

  isBookmarked(id) { return !!this.data.bookmarks[id]; }
  bookmarkIds() { return Object.keys(this.data.bookmarks); }
  // Returns the new state (true = bookmarked).
  toggleBookmark(id) {
    if (this.data.bookmarks[id]) delete this.data.bookmarks[id]; else this.data.bookmarks[id] = 1;
    this.save(); return this.isBookmarked(id);
  }

  // [{ key, seen, correct, accuracy }] sorted by key
  topicStats() {
    return Object.entries(this.data.topics).map(([key, t]) => ({ key, seen: t.seen, correct: t.correct, accuracy: t.seen ? t.correct / t.seen : 0 }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }
  // Topics with enough attempts and accuracy under the bar, worst first.
  weakTopics() {
    return this.topicStats().filter((t) => t.seen >= WEAK_MIN_ATTEMPTS && t.accuracy < WEAK_BELOW).sort((a, b) => a.accuracy - b.accuracy);
  }

  card(id) { return this.data.cards[id]; }
  setCard(id, card) { this.data.cards[id] = card; this.save(); }

  get activeMock() { return this.data.activeMock; }
  setActiveMock(m) { this.data.activeMock = m; this.save(); }
  addMockResult(result) {
    this.data.mocks.unshift(result);
    this.data.mocks.length = Math.min(this.data.mocks.length, HISTORY_MAX);
    this.data.activeMock = null; this.save();
  }
  get mocks() { return this.data.mocks; }
}

export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
}
