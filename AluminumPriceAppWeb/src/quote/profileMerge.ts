// Duplicate price profiles: two profiles that sell the same product (same company, series, opening, glass, screen,
// shutter, box, glazing and extras) are one. Same price → merged on their own (quote lines are pointed at the kept
// profile; their saved names and prices stay as issued). Different prices → listed, and the user chooses the price
// before merging — a price is never made up.
import type { AppState, Profile } from "../types";
import { isValidSpec } from "./profileSpec";

/** What the profile sells, or null when it cannot be compared (no analysed spec). */
export function profileIdentity(p: Profile): string | null {
  const s = p.spec;
  if (!isValidSpec(s)) return null;
  const product = [
    p.manufacturerId ?? "",
    s.category,
    // A name with only the series number ("7600") is the plain product of the series.
    s.series ?? "",
    s.altSeries ?? "",
    s.opening ?? "",
    s.glass ? "g" : "",
    s.screen ? "s" : "",
    s.shutter,
    s.shutterBox ? "b" : "",
    (s.glazing ?? "").replace(/\s+/g, ""),
    [...s.extras].sort().join("+"),
  ];
  // Services and other items without a series are only the same when the name is.
  if (!s.series) product.push(p.name.replace(/\s+/g, " ").trim());
  return product.join("|");
}

/** The kept copy takes the clearest name and fields of its group (confirmed, then a full name, then organised). */
export function combineProfiles(kept: Profile, group: Profile[]): Profile {
  const score = (p: Profile) => (p.spec?.confirmed ? 4 : 0) + (p.spec?.seriesOnly ? 0 : 2) + (p.originalName && p.name !== p.originalName ? 1 : 0);
  const best = [...group].sort((a, b) => score(b) - score(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
  const spec = best.spec ? { ...best.spec, notes: best.spec.notes.filter((n) => !n.startsWith("כפול")) } : kept.spec;
  return { ...kept, name: best.name, ...(best.originalName ? { originalName: best.originalName } : {}), ...(spec ? { spec } : {}) };
}

export type DuplicateGroup = {
  key: string;
  /** The profile that stays: the one most used in quotations (then an organised name, then the first). */
  keep: Profile;
  others: Profile[];
  /** Every price in the group, most used first. */
  prices: number[];
  samePrice: boolean;
  /** Quote lines on each profile. */
  uses: Record<string, number>;
};

/** Quote lines per profile id (saved quotations and the open one). */
export function profileUses(state: Pick<AppState, "quotes" | "current">): Record<string, number> {
  const uses: Record<string, number> = {};
  const count = (id?: string) => {
    if (id) uses[id] = (uses[id] ?? 0) + 1;
  };
  for (const q of state.quotes) for (const it of q.items ?? []) count(it.profileId);
  if (!state.quotes.some((q) => q.id === state.current.quoteId)) for (const it of state.current.items ?? []) count(it.profileId);
  return uses;
}

export function duplicateProfileGroups(profiles: Profile[], uses: Record<string, number>): DuplicateGroup[] {
  const groups = new Map<string, Profile[]>();
  for (const p of profiles) {
    const key = profileIdentity(p);
    if (!key) continue;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const out: DuplicateGroup[] = [];
  for (const [key, list] of groups) {
    if (list.length < 2) continue;
    const rank = (p: Profile) =>
      (uses[p.id] ?? 0) * 100 + (p.spec?.confirmed ? 50 : 0) + (p.id.startsWith("profile-default-") ? 0 : 10) + (p.spec?.seriesOnly ? 0 : 5) + (p.originalName && p.name !== p.originalName ? 1 : 0);
    const sorted = [...list].sort((a, b) => rank(b) - rank(a) || list.indexOf(a) - list.indexOf(b));
    const prices = [...new Set(sorted.map((p) => p.unitPrice))];
    out.push({ key, keep: sorted[0], others: sorted.slice(1), prices, samePrice: prices.length === 1, uses: Object.fromEntries(list.map((p) => [p.id, uses[p.id] ?? 0])) });
  }
  return out;
}

/**
 * Merges groups into their kept profile: the others are removed, quote lines that used them point at the kept one
 * (their saved name and price stay — issued quotations do not change), and the kept profile takes `price` when given.
 */
export function mergeProfileGroups<S extends Pick<AppState, "profiles" | "quotes" | "current">>(state: S, groups: { keep: Profile; others: Profile[]; price?: number }[]): S {
  if (!groups.length) return state;
  const mapping = new Map<string, string>();
  const prices = new Map<string, number>();
  const combined = new Map<string, Profile>();
  for (const g of groups) {
    for (const o of g.others) mapping.set(o.id, g.keep.id);
    if (g.price != null) prices.set(g.keep.id, g.price);
    combined.set(g.keep.id, combineProfiles(g.keep, [g.keep, ...g.others]));
  }
  const remap = <T extends { profileId?: string }>(items: T[]): T[] =>
    items.map((it) => (it.profileId && mapping.has(it.profileId) ? { ...it, profileId: mapping.get(it.profileId) } : it));
  const profiles = state.profiles
    .filter((p) => !mapping.has(p.id))
    .map((p) => combined.get(p.id) ?? p)
    .map((p) => {
      const price = prices.get(p.id);
      const notes = p.spec?.notes.filter((n) => !n.startsWith("כפול"));
      const spec = p.spec && notes ? { ...p.spec, notes } : p.spec;
      return { ...p, ...(price != null ? { unitPrice: price } : {}), ...(spec ? { spec } : {}) };
    });
  return {
    ...state,
    profiles,
    quotes: state.quotes.map((q) => (q.items?.some((it) => it.profileId && mapping.has(it.profileId)) ? { ...q, items: remap(q.items) } : q)),
    current: { ...state.current, items: remap(state.current.items ?? []) },
  };
}

/** Bump to merge same-price duplicates again on the next load. */
export const PROFILE_MERGE_VERSION = 1;

/** Merges every duplicate group whose profiles all have the same price. */
export function mergeSamePriceDuplicates<S extends Pick<AppState, "profiles" | "quotes" | "current">>(state: S): S {
  const groups = duplicateProfileGroups(state.profiles, profileUses(state)).filter((g) => g.samePrice);
  return mergeProfileGroups(state, groups);
}
