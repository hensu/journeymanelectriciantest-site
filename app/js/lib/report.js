// "Report a problem" link for one question. Opens the user's own mail app; nothing is sent by the app
// and nothing about the user goes into the link.
import { t } from "./i18n.js";
export const REPORT_TO = "coach@journeymanelectriciantest.com";

export function reportHref(itemId, state, version) {
  const subject = `Question report: ${itemId}`;
  const body = `Item: ${itemId}\r\nState: ${state}\r\nApp version: web ${version}\r\n\r\n${t("What is wrong with this question?")}\r\n`;
  return `mailto:${REPORT_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
