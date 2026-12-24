// Tiny DOM helper. Text always goes in as text nodes, never as HTML.
import { t, LANGS, currentLang } from "./lib/i18n.js";

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}
export const pct = (correct, seen) => (seen ? Math.round(100 * correct / seen) : 0);
export const back = (href, label) => h("a", { class: "back", href }, label);
export function linkRow(href, title, sub, side) {
  return h("li", null, h("a", { class: "row link", href },
    h("span", { class: "grow" }, h("span", { class: "title" }, title), sub ? h("span", { class: "sub" }, sub) : null),
    side ? h("span", { class: "side" }, side) : null));
}
// The languages as one select, each shown in its own name. onPick(code) gets the choice.
export function langSelect(onPick, id = null) {
  return h("select", { id, class: "langsel", "aria-label": id ? null : t("Language"), onchange: (e) => onPick(e.target.value) },
    LANGS.map((l) => h("option", { value: l.code, lang: l.code, selected: l.code === currentLang() }, l.name)));
}
// Replace an element's children (null/false entries are skipped, arrays are flattened).
export function mount(el, ...kids) { el.replaceChildren(); add(el, kids); return el; }

// Inline stroke icons (24px grid). Decorative: always aria-hidden.
export const ICON = {
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5",
  cards: "M5 7h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2",
  calc: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01",
  cross: "M6 6l12 12M18 6 6 18",
  bookmark: "M6 4h12v17l-6-4-6 4z",
  book: "M5 4.5h11a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3zM5 16.5a3 3 0 0 1 3-3h11",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "m5 12.5 4.5 4.5L19 7",
  lock: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V7a4 4 0 0 1 8 0v4",
  clock: "M12 7.5v5l3 2M12 3.5a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
};
export function icon(d, cls = "ic") {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", cls);
  const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); svg.append(p);
  return svg;
}
