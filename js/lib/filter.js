// The one filtering rule, used by every feature.
// An item is shown only if its nec_editions contains the state's edition, its state_scope is
// "all" or contains the state code, and its confidence is "high" (the developer toggle also
// allows "needs-review"). A base item and its edition variant are never shown together.

export function isVisible(item, stateCode, edition, includeNeedsReview = false) {
  if (!Array.isArray(item.nec_editions) || !item.nec_editions.includes(edition)) return false;
  const scope = item.state_scope ?? "all";
  if (!(scope === "all" || (Array.isArray(scope) && scope.includes(stateCode)))) return false;
  if (item.confidence === "high") return true;
  return includeNeedsReview && item.confidence === "needs-review";
}

export function filterItems(items, stateCfg, { includeNeedsReview = false } = {}) {
  const out = items.filter((q) => isVisible(q, stateCfg.state, stateCfg.nec_edition, includeNeedsReview));
  // If a base item and its variant both pass, keep the edition-specific variant.
  const superseded = new Set(out.filter((q) => q.variant_of).map((q) => q.variant_of));
  return superseded.size ? out.filter((q) => !superseded.has(q.id)) : out;
}
