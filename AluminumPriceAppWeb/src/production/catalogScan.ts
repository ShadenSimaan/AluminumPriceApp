// Consistency scan between the production data (תבניות ייצור: templates, profiles, weights, formulas) and the
// sales catalog (קטלוג — חברות, פרופילים ותוספות: price profiles with company and series). Lists what does not
// match, what was corrected automatically, and what still needs a decision.
import type { Manufacturer, Profile } from "../types";
import { SERIES_INFO, isWindowProduct, seriesInfo } from "../quote/profileSpec";
import { findManufacturer } from "../quote/manufacturers";
import type { EffectiveCatalog } from "./catalog";
import { PROFILE_CORRECTIONS } from "./catalog";
import { KLIL_SYSTEM } from "./klilSystem";
import { computeFormula } from "./formula";
import { templateKind } from "./matching";
import type { CostingSettings, OpeningKind, ProfileDef } from "./types";
import { OPENING_KIND_LABELS } from "./compute";

/** Plastic inserts and gaskets listed among the profiles: no aluminium weight. */
export function isNonAluminum(p: Pick<ProfileDef, "name" | "weightGm">): boolean {
  return !p.weightGm && /פלסטיק|גומי|PVC|EPDM/i.test(p.name);
}

export type ScanArea = "data" | "formula" | "link" | "company" | "price";
export type ScanIssue = { level: "error" | "warn" | "info" | "fixed"; area: ScanArea; text: string };

export const SCAN_AREA_LABELS: Record<ScanArea, string> = {
  data: "נתוני פרופילים (משקלים)",
  formula: "נוסחאות חיתוך וזכוכית",
  link: "קישור פרופילים במחירון לתבניות",
  company: "חברה וסדרה",
  price: "מחירים",
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

const PRODUCTION_ALIAS: Record<string, string> = { S350: "s350", "9200": "9000" };

export function scanCatalog(settings: CostingSettings, catalog: EffectiveCatalog, profiles: Profile[], manufacturers: Manufacturer[]): ScanIssue[] {
  const out: ScanIssue[] = [];
  const all = [...catalog.profiles.values()];
  const usedIds = new Set(catalog.templates.flatMap((t) => t.parts.map((p) => p.profileId)));

  // 1. Corrections already applied.
  for (const [id, c] of Object.entries(PROFILE_CORRECTIONS)) {
    const p = catalog.profiles.get(id);
    if (p && settings.profileOverrides[id]?.weightGm == null) out.push({ level: "fixed", area: "data", text: `${p.makat} (${p.series}) — ${c.reason}` });
  }

  // 1b. Makats whose Alumin-Packer description is a different item on the Klil website.
  for (const m of KLIL_SYSTEM.mismatches) {
    const p = catalog.profiles.get(m.id);
    if (!p || settings.profileOverrides[m.id]) continue;
    out.push({
      level: "warn",
      area: "data",
      text: `${m.makat} (${m.series}) "${m.appName}" — באתר קליל המק״ט הזה הוא "${m.klilName}"${m.klilWeight ? ` (${m.klilWeight} גרם/מ׳)` : ""}. כנראה מק״ט שגוי; הנתונים והשרטוט נשארו כמו שהיו`,
    });
  }

  // 2. Same makat with different weights in different series.
  const byMakat = new Map<string, ProfileDef[]>();
  for (const p of all) if (p.weightGm) byMakat.set(p.makat.replace(/\s+/g, ""), [...(byMakat.get(p.makat.replace(/\s+/g, "")) ?? []), p]);
  for (const [makat, list] of byMakat) {
    const ws = new Set(list.map((p) => p.weightGm));
    if (ws.size > 1) out.push({ level: "warn", area: "data", text: `מק״ט ${makat} מופיע במשקלים שונים: ${list.map((p) => `${p.series} ${p.weightGm} גרם/מ׳`).join(", ")}` });
  }

  // 3. Weights far from similar profiles of the same series (same first word: כנף, מסילה, משקוף…).
  const groups = new Map<string, ProfileDef[]>();
  for (const p of all) {
    if (!p.weightGm) continue;
    const key = `${p.series}|${p.name.trim().split(/\s+/)[0]}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const list of groups.values()) {
    if (list.length < 4) continue;
    const m = median(list.map((p) => p.weightGm));
    for (const p of list) {
      if (settings.profileOverrides[p.id]?.weightGm != null) continue;
      if (p.weightGm > m * 3 || p.weightGm < m / 10) {
        out.push({
          level: "warn",
          area: "data",
          text: `${p.makat} ${p.name} (${p.series}): ${p.weightGm} גרם/מ׳ — רחוק מהחציון ${Math.round(m)} של פרופילים דומים בסדרה${usedIds.has(p.id) ? " · בשימוש בתבניות" : ""}. לאמת מול קטלוג היצרן ולתקן ברשימת הפרופילים`,
        });
      }
    }
  }

  // 4. Profiles in templates with no weight.
  for (const p of all) {
    if (!p.weightGm && usedIds.has(p.id)) {
      out.push(
        isNonAluminum(p)
          ? { level: "info", area: "data", text: `${p.makat} ${p.name} (${p.series}) — חלק פלסטיק: נחתך ומוזמן, ללא משקל אלומיניום` }
          : { level: "error", area: "data", text: `${p.makat} ${p.name} (${p.series}) — חסר משקל למטר` }
      );
    }
  }

  // 5. Formulas: each cutting and glass formula is evaluated on a sample window.
  const vars: Record<string, number> = { L: 1500, H: 1500 };
  for (let i = 1; i <= 9; i++) {
    vars[`L${i}`] = 700;
    vars[`H${i}`] = 700;
  }
  let fixed = 0;
  for (const t of catalog.templates) {
    for (const part of t.parts) {
      const r = computeFormula(part.eq, vars);
      if (r.fixes.length) fixed++;
      if (r.value == null && !/^[+*]$/.test(part.eq.trim())) out.push({ level: "error", area: "formula", text: `${t.id} ${t.name}: נוסחת חיתוך לא קריאה ״${part.eq}״ (${part.label || part.profileId})` });
      else if (r.value != null && r.value <= 0) out.push({ level: "warn", area: "formula", text: `${t.id} ${t.name}: הנוסחה ״${part.eq}״ נותנת אורך ${r.value} בחלון 1500×1500` });
    }
    for (const g of t.glass) {
      for (const eq of [g.eqW, g.eqH]) {
        if (!eq.trim()) {
          out.push({ level: "warn", area: "formula", text: `${t.id} ${t.name}: נוסחת זכוכית ריקה${g.label ? ` (${g.label})` : ""} — מידה ידנית או השלמה בתבנית` });
          continue;
        }
        const r = computeFormula(eq, vars);
        if (r.fixes.length) fixed++;
        if (r.value == null) out.push({ level: "error", area: "formula", text: `${t.id} ${t.name}: נוסחת זכוכית לא קריאה ״${eq}״` });
      }
    }
  }
  if (fixed) out.push({ level: "fixed", area: "formula", text: `${fixed} נוסחאות עם שגיאות הקלדה (למשל L.2 במקום L/2) מתוקנות אוטומטית בחישוב` });
  const plusParts = catalog.templates.reduce((s, t) => s + t.parts.filter((p) => /^[+*]$/.test(p.eq.trim())).length, 0);
  if (plusParts) out.push({ level: "info", area: "formula", text: `${plusParts} חלקים עם אורך ״+״/״*״ במקור (מוטות נעילה) — לא נכנסים לחיתוך; מזינים אורך בתבנית אם צריך` });

  // 6. Alumil templates using Kalil profiles and the reverse.
  for (const t of catalog.templates) {
    const alumil = /^(s350|M9660|S560)$/i.test(t.series);
    const wrong = t.parts.map((p) => catalog.profiles.get(p.profileId)).filter((p) => p && (alumil ? !/alumil/i.test(p.supplier) : /alumil/i.test(p.supplier)));
    if (wrong.length) out.push({ level: "warn", area: "company", text: `${t.id} ${t.name} (${t.series}): ${wrong.length} פרופילים של ספק אחר (${wrong.map((p) => p!.makat).join(", ")})` });
  }

  // 7–10. Price profiles (catalog) against series and templates.
  const templateSeries = new Set(catalog.templates.map((t) => t.series));
  const usedSeries = new Set<string>();
  for (const p of profiles) {
    const s = p.spec;
    if (!s || !isWindowProduct(s.category)) continue;
    if (s.series) usedSeries.add(PRODUCTION_ALIAS[s.series] ?? s.series);
    if (s.production.series) usedSeries.add(s.production.series);
    const info = seriesInfo(s.series);
    if (info && p.manufacturerId && p.manufacturerId !== info.manufacturerId) {
      out.push({
        level: "error",
        area: "company",
        text: `״${p.name}״: החברה ${findManufacturer(manufacturers, p.manufacturerId)?.name ?? p.manufacturerId} אבל סדרה ${s.series} שייכת ל${findManufacturer(manufacturers, info.manufacturerId)?.name ?? info.manufacturerId}`,
      });
    }
    if (s.series && !info) out.push({ level: "warn", area: "company", text: `״${p.name}״: סדרה ${s.series} לא מוכרת ברשימת הסדרות` });
    if (!s.series) {
      out.push({ level: "warn", area: "link", text: `״${p.name}״: לא נבחרה סדרה — אין תבניות חיתוך וזכוכית${s.extras.includes("ממ״ד תקני") ? " (חלון ממ״ד: לבחור את סדרת החלון שמותקנת בממ״ד)" : ""}` });
      continue;
    }
    if (s.series && !s.production.series) {
      out.push({ level: "warn", area: "link", text: `״${p.name}״: לסדרה ${s.series} אין תבניות חיתוך — העלות לפי שטח, מידות זכוכית ידניות. מוסיפים תבנית ב״תבניות ייצור״` });
      continue;
    }
    const linked = s.production.templateIds.map((id) => catalog.templateById.get(id)).filter((t): t is NonNullable<typeof t> => Boolean(t));
    if (s.production.series && !linked.length) {
      out.push({ level: "warn", area: "link", text: `״${p.name}״: אין בסדרה ${s.production.series} תבנית מתאימה (${s.category === "door" ? "דלת" : s.category === "fixed" ? "קבוע" : "חלון"}${s.extras.length ? `, ${s.extras.join(", ")}` : ""})` });
      continue;
    }
    const kinds = new Set(linked.map((t) => templateKind(t)));
    const want = s.category === "door" ? "door" : s.category === "fixed" ? "fixed" : s.opening === "top_hung" ? "top_hung" : s.opening === "sliding" || s.opening === "lift_slide" ? "sliding" : null;
    const ok = want === "sliding" && s.category === "window_door" ? kinds.has("sliding") || kinds.has("door") : want ? kinds.has(want as never) : true;
    if (!ok) {
      out.push({ level: "warn", area: "link", text: `״${p.name}״: מקושר לתבניות ${[...kinds].map((k) => OPENING_KIND_LABELS[k]).join("/")} — לא ${OPENING_KIND_LABELS[want as OpeningKind]}. לבדוק את הקישור בפרופיל` });
    }
    if (s.production.series && settings.kgPriceBySeries[s.production.series] == null) {
      out.push({ level: "warn", area: "price", text: `״${p.name}״: אין מחיר לק״ג לסדרה ${s.production.series}` });
    }
  }
  const sold = new Set(SERIES_INFO.map((x) => PRODUCTION_ALIAS[x.code] ?? x.code));
  for (const ts of templateSeries) {
    if (!usedSeries.has(ts) && sold.has(ts)) out.push({ level: "info", area: "link", text: `לסדרה ${ts} יש תבניות ייצור אבל אין לה פרופיל במחירון` });
  }
  return out;
}
