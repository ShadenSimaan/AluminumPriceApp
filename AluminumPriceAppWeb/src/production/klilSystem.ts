// Data from the Klil professional centre (system.klil.co.il), built by scripts/klil-system (crawl.py → build.mjs →
// images.py). It is a layer over the Alumin-Packer catalog, under the user's own edits:
//  * the official picture of every Klil makat (public/klil), shown instead of the Alumin-Packer drawing;
//  * Klil's weight where Alumin-Packer had another one, and Klil's bar length;
//  * profiles of Klil series the app did not have (2600, 1600, 7800, BASIC, SKY…) and missing makats of the others;
//  * the 2600 accessories and the 2600 lift-and-slide cutting templates from the series catalog.
// A makat whose Alumin-Packer name describes a different Klil item keeps its own data (listed in `mismatches`).
import data from "./data/klilSystem.json";
import images from "./data/klilImages.json";
import type { AccessoryDef, KlilCatalog, ProfileDef, TemplateDef } from "./types";

/** Official data of one Klil makat. */
export type KlilInfo = {
  makat: string;
  kind: "profile" | "accessory";
  name: string;
  /** Klil series pages listing the item. */
  series: string[];
  /** Series the profile fits ("תואם לסדרות"). */
  compatible?: string[];
  weightGm?: number;
  barLengthM?: number;
  areaMm2?: number;
  perimeterMm?: number;
  ixCm4?: number;
  iyCm4?: number;
  wxCm3?: number;
  wyCm3?: number;
  pdf?: string;
  dwg?: string;
  /** Printed in the series catalog but not listed on the website. */
  catalogOnly?: boolean;
  inStock?: boolean;
};

export type KlilMismatch = { id: string; series: string; makat: string; appName: string; klilName: string; appWeight?: number; klilWeight?: number; reason?: string };

type KlilSystemData = {
  source: string;
  fetchedAt: string;
  info: Record<string, KlilInfo>;
  corrections: { id: string; makat: string; from: { weightGm?: number; stockLengthMm?: number }; set: Partial<Pick<ProfileDef, "weightGm" | "stockLengthMm">> }[];
  mismatches: KlilMismatch[];
  accessoryImages: Record<string, string>;
  newProfiles: ProfileDef[];
  newAccessories: AccessoryDef[];
  templates: TemplateDef[];
};

export const KLIL_SYSTEM = data as unknown as KlilSystemData;
const IMAGES = images as Record<string, string>;

/** "07704" / "7704" / " 7704 " → "7704" (Klil writes makats with a leading zero, Alumin-Packer without). */
export const klilKey = (makat: string | undefined | null) => String(makat ?? "").replace(/\s+/g, "").replace(/^0+/, "").toUpperCase();

/** Makats of the app whose Alumin-Packer entry is a different Klil item: their Klil data must not be shown. */
const MISMATCHED = new Set(KLIL_SYSTEM.mismatches.map((m) => klilKey(m.makat)));

/** Official Klil data of a makat (undefined when Klil does not list it, or the app's makat is another item). */
export function klilInfo(makat: string | undefined | null): KlilInfo | undefined {
  const key = klilKey(makat);
  return key && !MISMATCHED.has(key) ? KLIL_SYSTEM.info[key] : undefined;
}

/** URL of the bundled Klil picture of a profile makat (accessories carry theirs in `image`). */
export function klilProfileImageUrl(makat: string | undefined | null): string | undefined {
  const key = klilKey(makat);
  if (!key || MISMATCHED.has(key)) return undefined;
  if (KLIL_SYSTEM.info[key]?.kind === "accessory") return undefined;
  const file = IMAGES[key];
  return file ? `/klil/${file}` : undefined;
}

/** URL of the bundled Klil picture of any Klil makat (profile or accessory). */
export function klilImageUrl(makat: string | undefined | null): string | undefined {
  const key = klilKey(makat);
  const file = key && !MISMATCHED.has(key) ? IMAGES[key] : undefined;
  return file ? `/klil/${file}` : undefined;
}

/** Weight corrections taken from Klil, in the shape of PROFILE_CORRECTIONS (shown by the catalog scan). */
export const KLIL_WEIGHT_CORRECTIONS: Record<string, { set: Partial<ProfileDef>; reason: string }> = Object.fromEntries(
  KLIL_SYSTEM.corrections
    .filter((c) => c.set.weightGm != null)
    .map((c) => [c.id, { set: { weightGm: c.set.weightGm }, reason: `משקל לפי אתר קליל: ${c.from.weightGm} ← ${c.set.weightGm} גרם/מ׳` }]),
);

/** The Alumin-Packer catalog with the Klil layer: bar lengths, new profiles, accessories with photos, 2600 templates. */
export function withKlilSystem(seed: KlilCatalog): KlilCatalog {
  const bars = new Map(KLIL_SYSTEM.corrections.filter((c) => c.set.stockLengthMm).map((c) => [c.id, c.set.stockLengthMm!]));
  const profiles = seed.profiles.map((p) => (bars.has(p.id) && !p.stockLengthMm ? { ...p, stockLengthMm: bars.get(p.id) } : p));
  const accessories = seed.accessories.map((a) => {
    const key = KLIL_SYSTEM.accessoryImages[a.id];
    const file = key && IMAGES[key];
    return file && !a.image ? { ...a, image: `/klil/${file}` } : a;
  });
  const newAccessories = KLIL_SYSTEM.newAccessories.map((a) => {
    const file = IMAGES[klilKey(a.makat)];
    return file ? { ...a, image: `/klil/${file}` } : a;
  });
  const series = [...new Set([...seed.series, ...KLIL_SYSTEM.newProfiles.map((p) => p.series)])];
  return {
    ...seed,
    series,
    profiles: [...profiles, ...KLIL_SYSTEM.newProfiles],
    accessories: [...accessories, ...newAccessories],
    templates: [...seed.templates, ...KLIL_SYSTEM.templates],
  };
}
