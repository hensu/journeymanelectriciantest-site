// Loads the app's own static JSON (the only network requests the app makes) and caches it.
import { filterItems } from "./lib/filter.js";

export const STATE_CODES = ["VA", "UT", "CA", "MI", "CO", "TX"];
const cache = new Map();

export function loadJSON(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(`data/${path}`).then((r) => {
      if (!r.ok) throw new Error(`Could not load data/${path} (${r.status})`);
      return r.json();
    }).catch((e) => { cache.delete(path); throw e; }));
  }
  return cache.get(path);
}

export async function loadStates() {
  const list = await Promise.all(STATE_CODES.map((c) => loadJSON(`states/${c}.json`)));
  return Object.fromEntries(list.map((c) => [c.state, c]));
}
export const loadLaw = (code) => loadJSON(`state_law/${code}.json`);
const items = async (name) => (await loadJSON(`content/${name}.json`)).items;
export const loadKnowledgeRaw = () => items("knowledge");

// Everything shown to the user goes through the shared filter.
export const visible = (list, ctx) => filterItems(list, ctx.cfg, { includeNeedsReview: ctx.store.dev });
export const loadKnowledge = async (ctx) => visible(await items("knowledge"), ctx);
export const loadDrills = async (ctx) => visible(await items("drills"), ctx);
export const loadFlashcards = async (ctx) => visible(await items("flashcards"), ctx);
export async function loadLawVisible(ctx) {
  const pack = await loadLaw(ctx.cfg.state);
  return { pack, items: visible(pack.items, ctx) };
}

export const DISCLAIMER = "NEC® and National Electrical Code® are registered trademarks of the National Fire Protection Association, Inc. (NFPA®). This app is not affiliated with, endorsed by, or sponsored by NFPA.";
export const APP_NAME = "Kilohm: Journeyman Electrician";
export const VERSION = "1.0.0";
export const OPTIONAL_LABEL = "Optional study (not on your exam)";

export function topicLabel(ctx, key) {
  if (key === "LAW") return "State law";
  return ctx.cfg?.topic_labels?.[key] ?? key;
}
