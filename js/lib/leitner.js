// Simple Leitner boxes. A card starts in box 1. Knowing it moves it up one box (max 5);
// missing it sends it back to box 1. Higher boxes come back less often.

export const MAX_BOX = 5;
export const INTERVAL_DAYS = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 14 };
const DAY = 86400000;

export function review(card, knew, now = Date.now()) {
  const box = knew ? Math.min(MAX_BOX, (card?.box ?? 1) + 1) : 1;
  return { box, due: now + INTERVAL_DAYS[box] * DAY };
}

export function isDue(card, now = Date.now()) { return !card || card.due <= now; }

// ids due now: unseen cards first in the given order, then seen cards, lowest box first.
export function dueIds(ids, cards, now = Date.now(), limit = Infinity) {
  const due = ids.filter((id) => isDue(cards[id], now));
  const rank = (id) => (cards[id] ? cards[id].box : 0);
  return due.map((id, i) => [id, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]).slice(0, limit);
}

export function boxCounts(ids, cards) {
  const c = { new: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const id of ids) { if (cards[id]) c[cards[id].box]++; else c.new++; }
  return c;
}
