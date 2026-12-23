// Links quote lines that came from an EKLIEN supplier request (or name an EKLIEN series) to the EKLIEN catalog
// profiles, and prices them by the EKLIEN price list in the settings: series, drawn shape, screens and glass.
// The supplier's own quoted price stays on the line (supplierCost) as the real cost.
import type { LineItem, Profile } from "../types";
import { eklienSeriesForProfile, eklienConfigForSeries, eklienSeriesInText } from "./eklienCatalog";
import { isEklienSupplierName } from "./eklienLogo";
import { applyEklienToLine, computeEklienQuote, eklienProductLabel, findEklienSeries, type EklienDefaults, type EklienLineConfig, type EklienSeries } from "./eklienPricing";
import { eklienConfigFromShape } from "./eklienShape";
import { parseLooseNumber } from "./pricing";
import { withSubtotal } from "./windowLine";

/**
 * The EKLIEN series a line stands for: its calculator series, its catalog profile, the supplier's series or the
 * series in its profile name. Undefined for lines of another company's profile.
 */
export function eklienSeriesOfLine(line: LineItem, profiles: Profile[]): EklienSeries | undefined {
  if (line.eklien) return findEklienSeries(line.eklien.seriesId);
  const profile = line.profileId ? profiles.find((p) => p.id === line.profileId) : undefined;
  if (profile) return eklienSeriesForProfile(profile);
  const s = line.supplierCost;
  if (s) {
    const series = eklienSeriesInText(s.profileSeries) ?? eklienSeriesInText(s.remarks);
    if (series && (isEklienSupplierName(s.supplierName) || /EKLIEN|KLEIN/i.test(line.profileName ?? ""))) return series;
  }
  return /EKLIEN|KLEIN/i.test(line.profileName ?? "") ? eklienSeriesInText(line.profileName) : undefined;
}

/**
 * True when the line is EKLIEN but not priced by the configuration list: not in the calculator yet, or carrying a
 * supplier extra that the old "never below cost" rule added to an imported window.
 */
export function needsEklienPricing(line: LineItem, profiles: Profile[]): boolean {
  if (!eklienSeriesOfLine(line, profiles)) return false;
  // An addition with a note was typed or completed on purpose (supplierGap.ts): it stays.
  return !line.eklien || (Boolean(line.supplierCost) && (line.eklien.extraUsd ?? 0) > 0 && !line.eklien.extraNote);
}

/** Calculator settings for the line: its series, the drawn shape, and the screens and glass the window asks for. */
export function eklienConfigForLine(line: LineItem, series: EklienSeries, defaults: EklienDefaults): EklienLineConfig {
  const cfg = line.configuration;
  const base = eklienConfigForSeries(series.id, line.eklien, cfg?.openingType, defaults);
  const shaped = eklienConfigFromShape({ ...base, usdToIls: defaults.usdToIls, markupPercent: defaults.markupPercent }, cfg);
  if (line.eklien) return shaped;
  const remarks = `${line.supplierCost?.remarks ?? ""} ${line.supplierCost?.quoted?.remarks ?? ""} ${line.supplierCost?.quoted?.productType ?? ""}`;
  // A tall casement (or one the supplier calls a door) is a hinged door on the price list.
  // (A fixed unit stays a window.)
  const door = series.kind === "casement" && shaped.operableSashes > 0 && (/door/i.test(remarks) || parseLooseNumber(line.heightCm) >= 200);
  const product = series.kind === "casement" ? (door ? "door" : shaped.product) : shaped.product;
  // Screens: asked for in the request, or included in the supplier's quote ("mesh screen", a screen price).
  const supplierScreen = (line.supplierCost?.screenPriceOriginal ?? 0) > 0 || /mesh|screen/i.test(remarks.replace(/screen is standard/i, ""));
  const screens =
    (cfg?.insectScreen === "required" || supplierScreen) && series.screen && !series.screen.included
      ? series.kind === "casement"
        ? Math.max(1, shaped.operableSashes)
        : 1
      : shaped.screens;
  const tiltTurn = series.kind === "casement" && (Boolean(cfg?.panels?.some((x) => x.operation === "tilt_turn")) || /tilt/i.test(remarks));
  const lowE = cfg?.glassSpec?.coatings?.includes("low_e") ? (["lowE"] as const) : [];
  // Blinds asked for in the request (any shading but a roller shutter) are priced as EKLIEN צילון; integrated blinds
  // that are motorized need a motor in each glass unit.
  const shading = (cfg?.shading ?? []).filter((x) => x.type !== "roller_shutter");
  const blinds = shading.length > 0;
  const motors = shading.some((x) => x.operation === "motorized") ? Math.max(1, cfg?.panels?.length ?? 1) : 0;
  return {
    ...shaped,
    product,
    screens,
    tiltTurn: shaped.tiltTurn || tiltTurn,
    blinds: shaped.blinds || blinds,
    blindsMotors: shaped.blindsMotors || motors,
    glassOptions: [...new Set([...shaped.glassOptions, ...lowE])],
  };
}

/** The line linked to its EKLIEN catalog series and priced by the price list (unchanged for non-EKLIEN lines). */
export function priceLineByEklienList(line: LineItem, profiles: Profile[], defaults: EklienDefaults): LineItem {
  const series = eklienSeriesOfLine(line, profiles);
  if (!series) return line;
  // An imported window is rebuilt from the configuration list (its earlier calculator choices are not kept).
  if (line.eklien && line.supplierCost) line = { ...line, eklien: undefined };
  const priced = applyEklienToLine(line, eklienConfigForLine(line, series, defaults), parseLooseNumber);
  return withSubtotal(priced);
}

/**
 * Every EKLIEN line of the quote not priced by the calculator yet, linked and priced by the price list (lines already
 * in the calculator keep their own choices); `count` is how many lines were changed.
 */
export function priceLinesByEklienList(items: LineItem[], profiles: Profile[], defaults: EklienDefaults): { items: LineItem[]; count: number } {
  let count = 0;
  const next = items.map((line) => {
    if (!needsEklienPricing(line, profiles)) return line;
    const priced = priceLineByEklienList(line, profiles, defaults);
    if (priced !== line) count += 1;
    return priced;
  });
  return { items: count ? next : items, count };
}

export type EklienMatchRow = {
  lineId: string;
  reference: string;
  series: string;
  /** What was priced, in short: product, sashes, screens, glass, blinds. */
  config: string;
  units: number;
  /** Configuration list, USD per unit. */
  listUsd: number | null;
  /** The supplier's quoted price, USD per unit (window + screen). */
  quotedUsd: number | null;
  confirm: string[];
};

/** Each EKLIEN window of a quote: the configuration-list price next to what the supplier quoted for it. */
export function eklienMatchRows(items: LineItem[], profiles: Profile[], defaults: EklienDefaults): EklienMatchRow[] {
  return items.flatMap((line) => {
    const series = eklienSeriesOfLine(line, profiles);
    if (!series) return [];
    // A window still to be repriced is compared as the configuration list would price it.
    const cfg = line.eklien && !needsEklienPricing(line, profiles) ? line.eklien : eklienConfigForLine({ ...line, eklien: undefined }, series, defaults);
    const q = computeEklienQuote(cfg, parseLooseNumber(line.widthCm), parseLooseNumber(line.heightCm));
    const s = line.supplierCost;
    const usd = s && (s.currency || "USD").toUpperCase() === "USD";
    const bits = [
      eklienProductLabel(cfg),
      series.kind === "casement" ? (cfg.operableSashes ? `${cfg.operableSashes === 1 ? "כנף אחת" : `${cfg.operableSashes} כנפיים`}${cfg.tiltTurn ? " Tilt & Turn" : ""}` : "קבוע") : `${cfg.panels} כנפיים`,
      cfg.screens ? `${cfg.screens} רשת` : "",
      cfg.glassOptions.includes("lowE") ? "Low-E" : "",
      cfg.blinds ? `צילון${cfg.blindsMotors ? ` + ${cfg.blindsMotors} מנועים` : ""}` : "",
      cfg.cmech ? "CMECH" : "",
    ].filter(Boolean);
    return [
      {
        lineId: line.id,
        reference: line.configuration?.reference || s?.reference || "",
        series: series.name,
        config: bits.join(" · "),
        units: Math.max(1, parseLooseNumber(line.qty) || 1),
        listUsd: q ? q.unitUsd : null,
        quotedUsd: usd ? (s!.unitPriceOriginal || 0) + (s!.screenPriceOriginal || 0) || null : null,
        confirm: q?.confirm ?? [],
      },
    ];
  });
}
