// Moving a quote line to another catalog profile, also between companies: the specification that belonged to the old
// company goes, and what the new one offers for the same request is priced by its own list.
import type { AppState, LineItem, Profile } from "../types";
import { lineBlinds, makerHasBlinds, withBlinds, type BlindsRates } from "./blinds";
import { eklienConfigForSeries, eklienSeriesForProfile } from "./eklienCatalog";
import { applyEklienToLine, type EklienDefaults } from "./eklienPricing";
import { eklienConfigFromShape } from "./eklienShape";
import { withoutGlassLine } from "./glassChange";
import { parseLooseNumber } from "./pricing";
import { applyProfileToLineItem, remapQuoteItems, withoutOtherMakersEklien, withSubtotal } from "./windowLine";

export type SwapContext = { eklien: EklienDefaults; blinds: BlindsRates; newId: () => string };

export function swapLineProfile(line: LineItem, profile: Profile, ctx: SwapContext): LineItem {
  const series = eklienSeriesForProfile(profile);
  if (series) {
    const blinds = lineBlinds(line.addons);
    const cfg = eklienConfigFromShape(eklienConfigForSeries(series.id, line.eklien, line.configuration?.openingType, ctx.eklien, profile.name), line.configuration);
    const own = { ...line, details: withoutGlassLine(line.details), addons: line.addons.filter((a) => !a.blinds && !a.autoRule && !a.glassUpgrade) };
    return withSubtotal(applyEklienToLine(own, blinds ? { ...cfg, blinds: true, blindsMotors: blinds.blinds === "electric" ? Math.max(1, cfg.blindsMotors ?? 0) : 0 } : cfg, parseLooseNumber));
  }
  const next = applyProfileToLineItem(line, profile);
  // An EKLIEN window with blinds keeps them, at the new company's price per m².
  if (line.eklien?.blinds && makerHasBlinds(profile.manufacturerId)) return withSubtotal(withBlinds(next, (line.eklien.blindsMotors ?? 0) > 0 ? "electric" : "manual", ctx.blinds, ctx.newId));
  if (!makerHasBlinds(profile.manufacturerId) && next.addons.some((a) => a.blinds)) return withSubtotal({ ...next, addons: next.addons.filter((a) => !a.blinds) });
  return next;
}

export const swapQuoteProfiles = (items: LineItem[], mapping: Record<string, string>, profiles: Profile[], ctx: SwapContext): LineItem[] =>
  remapQuoteItems(items, mapping, profiles, (it, p) => swapLineProfile(it, p, ctx));

/**
 * Lines moved to another company before the swap cleaned them still held the EKLIEN choices and text. Prices stay as
 * they are. Same object when there is nothing to clean.
 */
export function cleanSwappedLines(state: AppState): AppState {
  const byId = new Map(state.profiles.map((p) => [p.id, p]));
  const clean = (items: LineItem[]) => {
    let changed = false;
    const next = items.map((it) => {
      const out = withoutOtherMakersEklien(it, it.profileId ? byId.get(it.profileId) : undefined);
      if (out !== it) changed = true;
      return out;
    });
    return changed ? next : items;
  };
  let any = false;
  const quotes = state.quotes.map((q) => {
    const items = clean(q.items ?? []);
    if (items === (q.items ?? items)) return q;
    any = true;
    return { ...q, items };
  });
  const items = clean(state.current.items);
  if (!any && items === state.current.items) return state;
  return { ...state, quotes: any ? quotes : state.quotes, current: items === state.current.items ? state.current : { ...state.current, items } };
}
