// Helpers of the profile library (הגדרות פרופילים ← פרופילים): groups inside a series, which windows and doors
// use each profile, and saving an edit as a custom profile or as an override of a catalog profile.
import { templateKind } from "./matching";
import type { CostingSettings, OpeningKind, ProfileDef, ProfileOverride, TemplateDef, TemplatePart } from "./types";

/** Groups shown inside a series, in this order. The keywords are matched against the profile name. */
export const PROFILE_CATEGORIES: { name: string; words: string[] }[] = [
  { name: "מסילות", words: ["מסילה", "מסילות"] },
  { name: "מזוזות ומשקופים", words: ["מזוזה", "מזוה", "משקוף", "סף", "עמוד", "קורה"] },
  { name: "כנפיים", words: ["כנף", "כנפיים", "שולב", "נושק", "צד", "עליון תחתון", "מתהפך"] },
  { name: "חציצים ומעברים", words: ["חציץ", "חציצים", "מעבר", "מחיצה", "מוליון", "איש"] },
  { name: "סרגלי זיגוג", words: ["סרגל", "סרגיל", "זיגוג"] },
  { name: "תריס וארגז", words: ["ארגז", "שלב", "תריס", "מכסה"] },
  { name: "הלבשות, חיבורים ואביזרים", words: ["הלבשה", "מתאם", "מחבר", "פינה", "פינת", "פקק", "שתל", "אף מים", "מרחיק", "חיזוק", "תפס", "זוית", "זווית", "מברשת", "מעצור", "תומך", "מסעד", "השלמת", "הגבהה", "הגבהת", "שלת"] },
];
export const OTHER_CATEGORY = "אחר";

/** The group a profile belongs to: the one chosen by the user, else the keyword found earliest in its name. */
export function profileCategory(p: Pick<ProfileDef, "name" | "category">): string {
  if (p.category?.trim()) return p.category.trim();
  const name = ` ${p.name} `;
  let best: { at: number; cat: string } | null = null;
  for (const c of PROFILE_CATEGORIES) {
    for (const w of c.words) {
      const at = name.indexOf(w);
      if (at >= 0 && (!best || at < best.at)) best = { at, cat: c.name };
    }
  }
  return best?.cat ?? OTHER_CATEGORY;
}

/** Group names in display order (the built-in ones, then any custom group, then "אחר"). */
export function orderCategories(names: Iterable<string>): string[] {
  const set = new Set(names);
  const known = PROFILE_CATEGORIES.map((c) => c.name).filter((n) => set.has(n));
  const custom = [...set].filter((n) => n !== OTHER_CATEGORY && !PROFILE_CATEGORIES.some((c) => c.name === n)).sort((a, b) => a.localeCompare(b, "he"));
  return [...known, ...custom, ...(set.has(OTHER_CATEGORY) ? [OTHER_CATEGORY] : [])];
}

export type ProfileUse = { template: TemplateDef; kind: OpeningKind; parts: TemplatePart[] };

/** For every profile id: the window / door templates that cut it, with the parts (label, formula, quantity). */
export function profileUsage(templates: TemplateDef[]): Map<string, ProfileUse[]> {
  const out = new Map<string, ProfileUse[]>();
  for (const t of templates) {
    const byProfile = new Map<string, TemplatePart[]>();
    for (const part of t.parts) {
      if (!part.profileId) continue;
      byProfile.set(part.profileId, [...(byProfile.get(part.profileId) ?? []), part]);
    }
    const kind = templateKind(t);
    for (const [id, parts] of byProfile) out.set(id, [...(out.get(id) ?? []), { template: t, kind, parts }]);
  }
  return out;
}

/** Fields of a catalog profile the user may change (makat, series and id stay the catalog's). */
export const OVERRIDABLE_FIELDS = ["weightGm", "stockLengthMm", "name", "supplier", "image", "category", "notes", "hidden"] as const;

const blank = (v: unknown) => v === undefined || v === null || v === "" || v === false;

/**
 * Stores `next` as the profile's new state: a custom profile is replaced; a catalog profile (`base` = the
 * catalog's own data) keeps only the fields that differ from the catalog as its override.
 */
export function saveProfileEdit(x: CostingSettings, next: ProfileDef, base: ProfileDef | undefined): CostingSettings {
  if (!base) {
    const clean: ProfileDef = { ...next, makat: next.makat.trim(), series: next.series.trim(), name: next.name.trim() };
    for (const k of ["image", "category", "notes", "stockLengthMm"] as const) if (blank(clean[k])) delete clean[k];
    if (!clean.hidden) delete clean.hidden;
    const exists = x.customProfiles.some((p) => p.id === next.id);
    return { ...x, customProfiles: exists ? x.customProfiles.map((p) => (p.id === next.id ? clean : p)) : [...x.customProfiles, clean] };
  }
  const o: ProfileOverride = {};
  for (const k of OVERRIDABLE_FIELDS) {
    const v = next[k];
    const b = base[k];
    if (blank(v) && blank(b)) continue;
    if (v === b) continue;
    if (blank(v)) {
      // Cleared: a number or text the catalog has goes back to it (weight 0 is a real correction).
      if (k === "weightGm" && next.weightGm === 0) o.weightGm = 0;
      continue;
    }
    (o as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
  }
  const overrides = { ...x.profileOverrides };
  if (Object.keys(o).length) overrides[next.id] = o;
  else delete overrides[next.id];
  return { ...x, profileOverrides: overrides };
}

/** Removes a custom profile and the template parts that cut it. */
export function deleteCustomProfile(x: CostingSettings, id: string): CostingSettings {
  return {
    ...x,
    customProfiles: x.customProfiles.filter((p) => p.id !== id),
    customTemplates: x.customTemplates.map((t) => (t.parts.some((p) => p.profileId === id) ? { ...t, parts: t.parts.filter((p) => p.profileId !== id) } : t)),
  };
}

/** Reads an image file (or pasted image) and returns a data URL at most `max` px on its longer side. */
export function imageFileToDataUrl(file: Blob, max = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("not an image"));
      img.onload = () => {
        const w0 = img.naturalWidth || 1;
        const h0 = img.naturalHeight || 1;
        const scale = Math.min(1, max / Math.max(w0, h0));
        const w = Math.max(1, Math.round(w0 * scale));
        const h = Math.max(1, Math.round(h0 * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("no canvas"));
        // White background: drawings with transparency stay readable in the PDFs (which embed JPEG / PNG).
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const png = canvas.toDataURL("image/png");
        // Line drawings compress well as PNG; photos are smaller as JPEG.
        resolve(png.length <= 180_000 ? png : canvas.toDataURL("image/jpeg", 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
