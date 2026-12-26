// The text the EKLIEN calculator writes in a line's details ("חלון ציר EKLIEN AWR75 עם נתק תרמי · דופן 1.8 מ״מ · …"),
// recognised also after it was edited by hand or written by an earlier version, so it can be taken off a line that
// moved to another company's profile. Notes typed by the user stay.
import { eklienDetails, type EklienLineConfig } from "./eklienPricing";

const SEP = " · ";
/** The calculator's first part names the product and the series; a note that only mentions EKLIEN is not one. */
const TITLE = /^(חלון|דלת|ויטרינה|מערכת).*\bEKLIEN [A-Z]{2,}\d*/;
const PARTS = [
  /^דופן /,
  /^זכוכית /,
  /^קבוע$/,
  /^(כנף נפתחת אחת|\d+ כנפיים)/,
  /^(\d+ × )?(רשת|מסך הצללה)/,
  /^צילון/,
  /^פרזול /,
  /^(מנגנון הרמה|הזזה חשמלית|הרמה והזזה)/,
];

export function withoutEklienText(details: string | undefined, cfg?: EklienLineConfig): string {
  const text = details ?? "";
  if (!text.trim() || text === cfg?.autoDetails) return "";
  const own = new Set([...(cfg?.autoDetails ?? "").split(SEP), ...(cfg ? eklienDetails(cfg).split(SEP) : [])].map((p) => p.trim()).filter(Boolean));
  let touched = false;
  const lines = text.split("\n").map((line) => {
    const parts = line.split(SEP).map((p) => p.trim());
    if (!parts.some((p) => TITLE.test(p))) return line;
    touched = true;
    return parts.filter((p) => !own.has(p) && !TITLE.test(p) && !PARTS.some((re) => re.test(p))).join(SEP);
  });
  return touched ? lines.filter((l) => l.trim()).join("\n") : text;
}
