// Explains what a profile / quote line actually is, so the market search looks for the right product.
// Example: "5600 כנף ורשת" → KLIL Bauhaus 5600, a hinged (casement) window sash with an insect screen.
// Built from the series catalogue and a glossary of Israeli aluminium terms; product wording only.
import type { SeriesRecord } from "../quote/series/catalog";
import type { MarketCategory, MarketSpec } from "./contract";

type Term = { re: RegExp; he: string; en: string };

/** Words that appear in profile names, most specific first. */
const TERMS: Term[] = [
  { re: /תריס\s*אור|קלילאור/, he: "תריס אור", en: "light shutter: a roller shutter whose slats open small gaps for light and air in the middle position (KLIL קלילאור); usually motorised, with a shutter box" },
  { re: /תריס\s*גלילה|גלילה/, he: "תריס גלילה", en: "roller shutter (rolls up into a box above the opening)" },
  { re: /רפפה/, he: "רפפה", en: "louvre shutter with adjustable slats (KLIL 1200 sliding louvre / 1300 hinged louvre)" },
  { re: /החלפת\s*(?:שדה|שלבי|וילון)/, he: "החלפת שדה תריס", en: "replacing the shutter curtain (slats) only, not a complete shutter" },
  { re: /ארגז/, he: "ארגז", en: "shutter box, priced per linear metre" },
  { re: /מונובלוק/, he: "מונובלוק", en: "monoblock: window frame with an integrated shutter box" },
  { re: /צילינדר/, he: "צילינדר", en: "lock cylinder, priced per piece" },
  { re: /הרם\s*-?\s*(?:ו)?הזז/, he: "הרם־הזז", en: "lift-and-slide door (heavy, wide sliding door)" },
  { re: /דר[יי]+\s*-?\s*קי[פף]|ציר\s*-?\s*נטוי/, he: "דריי־קיפ / ציר־נטוי", en: "tilt-and-turn: the sash both swings open on hinges and tilts inward from the top" },
  { re: /קי[פף](?!\S*דר)/, he: "קיפ", en: "tilt (top-hung / bottom-hung ventilation opening)" },
  { re: /מג['׳]?יקליל/, he: "מג׳יקליל", en: "KLIL sliding sash that also swings in for cleaning" },
  { re: /הזזה/, he: "הזזה", en: "sliding window/door (sashes slide sideways on tracks)" },
  { re: /ציר|פתיחה/, he: "ציר / פתיחה", en: "hinged (casement) opening" },
  { re: /כנף/, he: "כנף", en: "operable sash / wing (the opening part of the window); in a hinged series it means a casement sash" },
  { re: /קבוע/, he: "קבוע", en: "fixed (non-opening) glazed section" },
  { re: /ויטרינה/, he: "ויטרינה", en: "large glazed storefront / patio wall, usually floor to ceiling" },
  { re: /דלת/, he: "דלת", en: "door" },
  { re: /דו\s*-?\s*כנפי/, he: "דו־כנפי", en: "two sashes" },
  { re: /זכוכית\s*בידודית|בידודית|דו\s*-?\s*שכבתי|תרמי/, he: "זכוכית בידודית", en: "insulated double glazing (IGU)" },
  { re: /שכבתית|טריפלקס|רבודה/, he: "זכוכית שכבתית", en: "laminated safety glass" },
  { re: /זכוכית/, he: "זכוכית", en: "glazed (the price includes the glass)" },
  { re: /רשת/, he: "רשת", en: "insect screen (fly screen) included" },
  { re: /חשמלי|מנוע/, he: "חשמלי", en: "electric motor operation" },
  { re: /ידני|רצועה|ארכובה/, he: "ידני", en: "manual operation (strap / crank)" },
];

const CATEGORY_EN: Record<MarketCategory, string> = {
  window: "aluminium window",
  door: "aluminium door",
  shutter_box: "shutter box",
  cylinder: "lock cylinder",
  shutter: "shutter",
  curtain_replacement: "shutter curtain replacement",
  louver: "louvre shutter system",
  other: "aluminium product",
};

/** Glossary entries whose word appears in the product text (a more specific term hides the generic one). */
export function termsIn(text: string): Term[] {
  const found: Term[] = [];
  let rest = text;
  for (const t of TERMS) {
    if (t.re.test(rest)) {
      found.push(t);
      rest = rest.replace(new RegExp(t.re.source, "g"), " ");
    }
  }
  return found;
}

export function describeMeaning(spec: Pick<MarketSpec, "category" | "manufacturer" | "openingType" | "productText" | "seriesEntered" | "seriesConfirmed">, record?: SeriesRecord): string {
  const parts: string[] = [];
  const series = spec.seriesConfirmed ?? spec.seriesEntered;
  if (record) {
    const brandLatin = record.brand === "klil" ? "KLIL" : "ALUMIL";
    parts.push(
      `Series: ${brandLatin} ${record.family} ${record.code} (${record.title}). What it is: ${record.usage} Glazing: ${record.glazing} Screens/shutters: ${record.screens}`
    );
  } else if (series) {
    parts.push(`Series code "${series}"${spec.manufacturer ? ` of ${spec.manufacturer}` : ""} (not in our catalogue — identify it on the manufacturer's site).`);
  }
  parts.push(`Product type: ${CATEGORY_EN[spec.category]}${spec.openingType ? `, opening: ${spec.openingType}` : ""}.`);
  const terms = termsIn(spec.productText);
  if (terms.length) parts.push(`Words in the name: ${terms.map((t) => `"${t.he}" = ${t.en}`).join("; ")}.`);
  const brandHe = record ? (record.brand === "klil" ? "קליל" : "אלומיל") : spec.manufacturer;
  const code = record?.code ?? series;
  const typeHe =
    spec.category === "door" ? "דלת" : spec.category === "window" ? (/הזזה/.test(spec.openingType ?? "") ? "חלון הזזה" : /ציר|פתיחה|נטוי/.test(spec.openingType ?? "") ? "חלון ציר" : "חלון") : "";
  const queries = [
    code && brandHe ? `"${brandHe} ${code}" מחיר למ״ר` : "",
    code && typeHe ? `${typeHe} ${code} מחיר` : "",
    typeHe && brandHe ? `מחיר ${typeHe} ${brandHe} למטר` : "",
  ].filter(Boolean);
  if (queries.length) parts.push(`Useful Hebrew searches: ${queries.join(" | ")}.`);
  return parts.join(" ");
}
