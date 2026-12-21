// Tiny DOM helper. Text always goes in as text nodes, never as HTML.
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
// Replace an element's children (null/false entries are skipped, arrays are flattened).
export function mount(el, ...kids) { el.replaceChildren(); add(el, kids); return el; }
