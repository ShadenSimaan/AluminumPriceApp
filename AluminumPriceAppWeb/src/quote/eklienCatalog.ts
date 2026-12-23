// Links the catalog (state.profiles) to the EKLIEN price list: one catalog profile per price-list series.
// A catalog profile whose name carries a series code (SLM2-118, AWR75, ...) is priced by the EKLIEN
// calculator when it is chosen for a line, never by its own price per m².
import type { Profile } from "../types";
import type { RfqOpeningType } from "../rfq/types";
import { EKLEIN_ID } from "./manufacturers";
import type { ProfileSpec } from "./profileSpec";
import {
  CASEMENT_MIN_M2,
  defaultEklienConfig,
  defaultPanels,
  EKLIEN_SERIES,
  eklienSeriesPriced,
  findEklienSeries,
  type EklienDefaults,
  type EklienLineConfig,
  type EklienSeries,
} from "./eklienPricing";

/** Bumped when new price-list series must be added to saved catalogs. */
export const EKLIEN_CATALOG_VERSION = 2;
/** Series added to the price list after the first version: saved catalogs get only these. */
const ADDED_LATER: Record<number, string[]> = { 2: ["SERIES86"] };

/** The price-list series named in the text ("EKLIEN SLM2-118", "awr 75", "SWR110-3 חלון"). */
export function eklienSeriesInText(text: string | undefined): EklienSeries | undefined {
  if (!text) return undefined;
  const t = text.toUpperCase().replace(/\s+/g, "");
  const exact = EKLIEN_SERIES.find((s) => new RegExp(`${s.id.replace("-", "-?")}(?![0-9])`).test(t));
  if (exact) return exact;
  // The code without its track suffix ("SWR110" = SWR110-3), when only one series has that code.
  const byBase = EKLIEN_SERIES.filter((s) => s.id.includes("-") && new RegExp(`${s.id.split("-")[0]}(?![0-9])`).test(t));
  return byBase.length === 1 ? byBase[0] : undefined;
}

/** The price-list series a catalog profile stands for, or undefined for ordinary profiles. */
export function eklienSeriesForProfile(profile: Profile | undefined): EklienSeries | undefined {
  if (!profile) return undefined;
  if (profile.manufacturerId && profile.manufacturerId !== EKLEIN_ID) return undefined;
  return eklienSeriesInText(profile.name) ?? eklienSeriesInText(profile.originalName);
}

/** Selling price per m² (ILS) of the series' base rate with the default rate and markup; a guide for the catalog only. */
export function eklienCatalogPricePerM2(series: EklienSeries, defaults: EklienDefaults): number {
  return Math.round(series.usdPerM2 * defaults.usdToIls * (1 + defaults.markupPercent / 100));
}

/** One-line summary of the price-list rules for the catalog row. */
export function eklienPriceListSummary(series: EklienSeries): string {
  if (!eklienSeriesPriced(series)) return "המחיר והמינימום לא אושרו על ידי הספק";
  const parts = [`$${series.usdPerM2}/מ״ר`];
  if (series.kind === "casement") {
    parts.push(`מינ׳ ${CASEMENT_MIN_M2.window} מ״ר לחלון, ${CASEMENT_MIN_M2.door} לדלת`);
    if (series.operableSash) parts.push(`כנף נפתחת +$${series.operableSash.window} חלון / +$${series.operableSash.door} דלת`);
  } else {
    parts.push(`מינ׳ ${series.minM2PerPanel} מ״ר לכנף`);
    if (series.kind === "sliding_door") parts.push("פרזול סטנדרטי כלול");
  }
  if (series.screen?.included) parts.push("רשת כלולה");
  else if (series.screen) {
    const s = series.screen;
    parts.push(series.kind === "casement" ? `רשת $${s.window} חלון / $${s.door} דלת` : `רשת $${s.window}`);
  }
  if (series.standardGlass) parts.push(`זכוכית ${series.standardGlass} כלולה`);
  return parts.join(" · ");
}

function seriesSpec(series: EklienSeries): ProfileSpec {
  const casement = series.kind === "casement";
  return {
    category: casement ? "window_door" : series.kind === "sliding_door" ? "door" : "window",
    series: series.name,
    opening: series.id === "SERIES86" ? "tilt_turn" : casement ? "casement" : "sliding",
    glass: true,
    screen: Boolean(series.screen?.included),
    shutter: "none",
    shutterBox: false,
    glazing: `בידודית ${series.standardGlass}`.trim(),
    extras: ["תרמי", ...(series.tracks ? [`${series.tracks} נתיבים`] : [])],
    production: { templateIds: [] },
    notes: [`מחירון EKLIEN: ${eklienPriceListSummary(series)}. המחיר בשורה מחושב במחשבון EKLIEN (מינימום שטח, כנפיים, זכוכית ורשתות).`],
    confirmed: true,
  };
}

/** Catalog profile name for a price-list series. */
export function eklienCatalogProfileName(series: EklienSeries): string {
  return `EKLIEN ${series.name} — ${series.titleHe}`;
}

/** Catalog profiles for the price-list series not in the catalog yet. */
export function missingEklienProfiles(profiles: Profile[], defaults: EklienDefaults, savedVersion = 0): Profile[] {
  const wanted = savedVersion > 0 ? new Set(Object.entries(ADDED_LATER).flatMap(([v, ids]) => (Number(v) > savedVersion ? ids : []))) : undefined;
  const have = new Set(profiles.map((p) => eklienSeriesForProfile(p)?.id).filter(Boolean));
  return EKLIEN_SERIES.filter((s) => !have.has(s.id) && (!wanted || wanted.has(s.id))).map((s) => ({
    // Fixed id: every copy of the app (desktop, phone) adds the same record, so cloud sync never doubles it.
    id: `eklien-${s.id}`,
    name: eklienCatalogProfileName(s),
    unitPrice: eklienCatalogPricePerM2(s, defaults),
    manufacturerId: EKLEIN_ID,
    spec: seriesSpec(s),
  }));
}

/** The catalog guide price follows the saved rate and markup. */
export function repriceEklienProfiles(profiles: Profile[], defaults: EklienDefaults): Profile[] {
  let changed = false;
  const out = profiles.map((p) => {
    const s = eklienSeriesForProfile(p);
    if (!s) return p;
    const unitPrice = eklienCatalogPricePerM2(s, defaults);
    if (unitPrice === p.unitPrice) return p;
    changed = true;
    return { ...p, unitPrice };
  });
  return changed ? out : profiles;
}

/**
 * Calculator settings for a line whose catalog profile is a price-list series. Keeps what the line already
 * chose in the calculator (glass, screens, rate…) when only the series changes.
 */
export function eklienConfigForSeries(
  seriesId: string,
  current: EklienLineConfig | undefined,
  openingType: RfqOpeningType | undefined,
  defaults: EklienDefaults,
  profileName?: string,
): EklienLineConfig {
  const series = findEklienSeries(seriesId)!;
  const base = current ?? defaultEklienConfig(openingType, defaults);
  const door = /דלת/.test(profileName ?? "") && !/חלון/.test(profileName ?? "");
  return {
    ...base,
    seriesId: series.id,
    product: series.kind === "casement" ? (current ? base.product : door ? "door" : base.product) : base.product,
    panels: series.kind === "casement" || current?.seriesId === series.id ? base.panels : defaultPanels(series),
    glassTracks: current?.seriesId === series.id ? base.glassTracks : undefined,
    noScreen: current?.seriesId === series.id ? base.noScreen : undefined,
    screenUsd: current?.seriesId === series.id ? base.screenUsd : undefined,
    screens: series.screen && !series.screen.included ? base.screens : 0,
    liftSlide: series.liftSlideAvailable ? base.liftSlide : false,
  };
}
