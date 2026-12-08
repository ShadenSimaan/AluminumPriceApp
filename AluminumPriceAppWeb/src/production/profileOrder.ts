// הזמנת פרופילים — the aluminium a job needs, as whole bars per makat (from the cutting optimisation), split by
// supplier (קליל / אלומיל), with the bar weight and price so the order and the job cost agree.
import type { ProfileGroup, ProjectCosting } from "./compute";
import type { ProjectRecord } from "./types";

export type ProfileOrderRow = {
  key: string;
  makat: string;
  name: string;
  series: string;
  supplier: string;
  stockMm: number;
  /** Bars to order (after manual correction). */
  bars: number;
  /** Bars the cutting plan needs. */
  plannedBars: number;
  barKg: number;
  kgPrice: number | null;
  /** Used length (net, mm) — for the waste figure. */
  netMm: number;
  extra?: boolean;
  /** Manual row typed by hand (not picked from the catalog). */
  manual?: boolean;
  note?: string;
  edited?: boolean;
};

/** Supplier group name: Alumil profiles are ordered from Alumil, everything else from קליל. */
export function supplierGroup(supplier: string, series: string): string {
  if (/alumil|אלומיל/i.test(supplier) || /^(s350|S350|S560|M9660|MD9660)$/i.test(series)) return "אלומיל";
  return supplier && supplier !== "קליל" ? supplier : "קליל";
}

/** `kgPriceBySeries` prices the bars added by hand (the planned rows carry their own price). */
export function profileOrderRows(
  costing: Pick<ProjectCosting, "groups">,
  project: Pick<ProjectRecord, "profileEdits" | "extraProfiles">,
  kgPriceBySeries: Record<string, number> = {}
): ProfileOrderRow[] {
  const rows: ProfileOrderRow[] = costing.groups
    .filter((g: ProfileGroup) => !project.profileEdits[g.key]?.removed)
    .map((g: ProfileGroup) => {
      const planned = g.plan.bars.length + g.plan.oversize.length;
      const edit = project.profileEdits[g.key];
      return {
        key: g.key,
        makat: g.makat,
        name: g.name,
        series: g.series,
        supplier: supplierGroup(g.supplier, g.series),
        stockMm: g.stockMm,
        bars: edit?.bars ?? planned,
        plannedBars: planned,
        barKg: g.barKg,
        kgPrice: g.kgPrice,
        netMm: g.plan.netMm,
        ...(edit?.bars != null ? { edited: true } : {}),
      };
    });
  for (const x of project.extraProfiles) {
    rows.push({
      key: `extra:${x.id}`,
      makat: x.makat,
      name: x.name,
      series: x.series,
      supplier: supplierGroup(x.supplier, x.series),
      stockMm: x.stockMm,
      bars: x.bars,
      plannedBars: 0,
      barKg: (x.stockMm * x.weightGm) / 1e6,
      kgPrice: kgPriceBySeries[x.series] ?? null,
      netMm: 0,
      extra: true,
      ...(x.profileId ? {} : { manual: true }),
      ...(x.note ? { note: x.note } : {}),
    });
  }
  return rows;
}

export function rowKg(r: ProfileOrderRow): number {
  return r.bars * r.barKg;
}

export function rowCost(r: ProfileOrderRow): number | null {
  return r.kgPrice != null ? rowKg(r) * r.kgPrice : null;
}

export function bySupplier(rows: ProfileOrderRow[]): Map<string, ProfileOrderRow[]> {
  const m = new Map<string, ProfileOrderRow[]>();
  for (const r of rows) m.set(r.supplier, [...(m.get(r.supplier) ?? []), r]);
  for (const list of m.values()) list.sort((a, b) => a.series.localeCompare(b.series, "he", { numeric: true }) || a.makat.localeCompare(b.makat, undefined, { numeric: true }));
  return m;
}
