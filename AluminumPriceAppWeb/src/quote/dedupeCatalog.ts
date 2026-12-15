// Duplicate catalog entries: the built-in add-ons / profiles used to get a random id on every fresh copy of the app
// (desktop, app_dev, phone), and cloud sync merges by id, so each copy added its own set. Same-named add-ons and
// identical profiles are merged here. The kept copy is chosen the same way on every device (the built-in fixed id,
// else the smallest id), so two devices never delete each other's copy.
import type { Addon, AppState, LineItem, Profile } from "../types";
import { eklienSeriesForProfile, eklienCatalogProfileName } from "./eklienCatalog";

const isFixedId = (id: string) => id.startsWith("addon-default-") || id.startsWith("profile-default-") || id.startsWith("eklien-");

function pickKept<T extends { id: string }>(group: T[]): T {
  return group.find((x) => isFixedId(x.id)) ?? [...group].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
}

/** Keep one of each key, in the place of its first copy. `removed` maps each dropped id to the kept id. */
function dedupe<T extends { id: string }>(list: T[], keyOf: (x: T) => string | null): { list: T[]; removed: Map<string, string> } {
  const groups = new Map<string, T[]>();
  for (const x of list) {
    const k = keyOf(x);
    if (k == null) continue;
    groups.set(k, [...(groups.get(k) ?? []), x]);
  }
  const removed = new Map<string, string>();
  const placed = new Set<string>();
  const out: T[] = [];
  for (const x of list) {
    const k = keyOf(x);
    const group = k == null ? undefined : groups.get(k);
    if (!group || group.length < 2) {
      out.push(x);
      continue;
    }
    const kept = pickKept(group);
    if (x.id !== kept.id) removed.set(x.id, kept.id);
    if (placed.has(k!)) continue;
    placed.add(k!);
    out.push(kept);
  }
  return removed.size ? { list: out, removed } : { list, removed };
}

const addonKey = (a: Addon) => a.name.trim().replace(/\s+/g, " ") || null;

function profileKey(p: Profile): string | null {
  const series = eklienSeriesForProfile(p);
  if (series && p.name === eklienCatalogProfileName(series)) return `eklien|${series.id}`;
  const name = p.name.trim().replace(/\s+/g, " ");
  return name ? `${name}|${p.manufacturerId ?? ""}|${p.unitPrice}` : null;
}

export function dedupeAddons(addons: Addon[]): Addon[] {
  return dedupe(addons, addonKey).list;
}

export function dedupeProfiles(profiles: Profile[]): { profiles: Profile[]; removed: Map<string, string> } {
  const r = dedupe(profiles, profileKey);
  return { profiles: r.list, removed: r.removed };
}

function relink(items: LineItem[], removed: Map<string, string>): LineItem[] {
  if (!removed.size || !items.some((l) => l.profileId && removed.has(l.profileId))) return items;
  return items.map((l) => (l.profileId && removed.has(l.profileId) ? { ...l, profileId: removed.get(l.profileId) } : l));
}

/** The state with duplicate add-ons and profiles merged (lines keep pointing at the kept profile). Same object when clean. */
export function dedupeCatalog<S extends Pick<AppState, "addons" | "profiles" | "quotes" | "current">>(state: S): S {
  const addons = dedupeAddons(state.addons);
  const { profiles, removed } = dedupeProfiles(state.profiles);
  if (addons === state.addons && profiles === state.profiles) return state;
  return {
    ...state,
    addons,
    profiles,
    quotes: removed.size ? state.quotes.map((q) => {
      const items = relink(q.items, removed);
      return items === q.items ? q : { ...q, items };
    }) : state.quotes,
    current: removed.size ? { ...state.current, items: relink(state.current.items, removed) } : state.current,
  };
}
