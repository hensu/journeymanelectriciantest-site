// Progress store. Pure logic over a Storage-like object ({ getItem, setItem }), so it runs
// under Node with a fake and in the browser with localStorage. Everything is one JSON blob.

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
});

export class Store {
  constructor(storage) {
    this.storage = storage;
    let data = null;
    try { data = JSON.parse(storage.getItem(STORE_KEY) || "null"); } catch { data = null; }
    this.data = { ...blank(), ...(data && typeof data === "object" ? data : {}) };
  }
  save() { try { this.storage.setItem(STORE_KEY, JSON.stringify(this.data)); } catch { /* storage full or blocked */ } }
  reset() { const { state, dev } = this.data; this.data = { ...blank(), state, dev }; this.save(); }

  get state() { return this.data.state; }
  setState(code) { this.data.state = code; this.save(); }
  get dev() { return !!this.data.dev; }
  setDev(on) { this.data.dev = !!on; this.save(); }

  // One answered question. topicKey is a topic code ("BRN") or "LAW".
  recordAnswer(topicKey, correct, itemId = null) {
    const t = (this.data.topics[topicKey] ||= { seen: 0, correct: 0 });
    t.seen++; if (correct) t.correct++;
    if (itemId) this.data.items[itemId] = correct ? 1 : 0;
    this.save();
  }
  itemResult(id) { return this.data.items[id]; }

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
