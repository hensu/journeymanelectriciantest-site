// Languages. English is the source: every on-screen string is written in English in the code and passed
// through t(). The Spanish text lives in i18n-es.js, keyed by that English string, and is shared by both
// regional variants. The few everyday words that differ between Mexico and Puerto Rico are written there
// as {receptacle}, {breaker}, {panel} (plural and capitalized forms too) and filled in per variant.
// The question bank is not translated here: translated copies of the data files sit in data/i18n/<lang>/.

export const LANG_KEY = "kilohm.lang"; // shared with the marketing site (same origin), so a choice made there carries over
export const LANGS = [
  { code: "en", name: "English" },
  { code: "es-MX", name: "Español (México)" },
  { code: "es-PR", name: "Español (Puerto Rico)" },
];
const TERMS = {
  "es-MX": { receptacle: "contacto", receptacles: "contactos", Receptacle: "Contacto", Receptacles: "Contactos",
    breaker: "interruptor automático", breakers: "interruptores automáticos", Breaker: "Interruptor automático", Breakers: "Interruptores automáticos",
    panel: "tablero", panels: "tableros", Panel: "Tablero", Panels: "Tableros" },
  "es-PR": { receptacle: "receptáculo", receptacles: "receptáculos", Receptacle: "Receptáculo", Receptacles: "Receptáculos",
    breaker: "breaker", breakers: "breakers", Breaker: "Breaker", Breakers: "Breakers",
    panel: "panel", panels: "paneles", Panel: "Panel", Panels: "Paneles" },
};
const isLang = (code) => LANGS.some((l) => l.code === code);

let lang = "en";
let dict = null;

export const currentLang = () => lang;
export const isSpanish = () => lang !== "en";
// Folder prefix for the data files of the current language ("" for English).
export const dataPrefix = () => (lang === "en" ? "" : `i18n/${lang}/`);

// The language to start in: the saved choice, else the browser's language.
export function preferredLang(storage, browserLangs = []) {
  let saved = null;
  try { saved = storage.getItem(LANG_KEY); } catch { /* storage blocked */ }
  if (isLang(saved)) return saved;
  for (const l of browserLangs) {
    if (/^es-PR$/i.test(l)) return "es-PR";
    if (/^es\b/i.test(l)) return "es-MX";
    if (/^en\b/i.test(l)) return "en";
  }
  return "en";
}
// True once the user has picked a language themselves (the onboarding step is skipped after that).
export function hasSavedLang(storage) {
  try { return isLang(storage.getItem(LANG_KEY)); } catch { return false; }
}
export function saveLang(storage, code) {
  if (!isLang(code)) return;
  try { storage.setItem(LANG_KEY, code); } catch { /* storage full or blocked */ }
}

// Switches the language used by t(). Loads the Spanish strings the first time they are needed.
export async function setLang(code) {
  if (!isLang(code)) code = "en";
  if (code !== "en" && !dict) dict = (await import("./i18n-es.js")).ES;
  lang = code;
  if (typeof document !== "undefined") document.documentElement.lang = code;
  return lang;
}

// t("Mock exams"), t("{n} questions", { n: 20 }). Unknown strings come back in English.
export function t(s, vars) {
  const src = lang !== "en" && dict && Object.prototype.hasOwnProperty.call(dict, s) ? dict[s] : s;
  if (!vars && lang === "en") return src;
  const terms = TERMS[lang];
  return src.replace(/\{(\w+)\}/g, (m, k) => (vars && k in vars ? String(vars[k]) : terms && k in terms ? terms[k] : m));
}
