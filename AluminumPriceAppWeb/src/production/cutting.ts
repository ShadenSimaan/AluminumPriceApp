// One-dimensional cutting optimisation for aluminium bars (מיטוב חיתוך פרופילים).
//
// Every new bar loses `trimMm` at each end; every cut loses `kerfMm` (saw blade). A bar's usable length
// is stock − 2×trim and every piece consumes its length + kerf (kerf / sin θ for an angled cut, see kerfAlongBar). Two strategies are run per profile and
// the better plan (fewer bars, then the longest reusable offcut) is kept:
//   • First-Fit Decreasing — the classic workshop method;
//   • Max-fill — each new bar takes the subset of remaining pieces that fills it best (subset-sum DP).

import type { CutInfo } from "./cutShapes";

export type CutPiece = {
  lengthMm: number;
  /** Shown on the cutting list: window reference, location and part label. */
  label: string;
  ref?: string;
  angle?: string;
  /** Cutting shape, direction and position of the piece (from the Klil catalog or set by hand). */
  cut?: CutInfo;
};

export type CutBar = {
  stockMm: number;
  cuts: CutPiece[];
  /** Length consumed by pieces, kerf and trims. */
  usedMm: number;
  /** Remaining length at the end of the bar after the last cut. */
  offcutMm: number;
};

export type CutPlan = {
  bars: CutBar[];
  /** Pieces longer than the usable bar length — must be joined or bought in a longer bar. */
  oversize: CutPiece[];
  stockMm: number;
  netMm: number;
  purchasedMm: number;
  /** Offcuts long enough to keep for later jobs. */
  reusableMm: number;
  wasteMm: number;
  /** waste / purchased, 0–1 (reusable offcuts are not counted as waste). */
  wasteRatio: number;
  strategy: "ffd" | "maxfill";
};

export type CutOptions = { stockMm: number; kerfMm: number; trimMm: number; minReusableMm: number };

/** Groups of identical bars (same cut lengths in the same order) for a compact cutting sheet. */
export type BarPattern = { bar: CutBar; count: number };

const usableOf = (o: CutOptions) => Math.max(0, o.stockMm - 2 * o.trimMm);
/**
 * Saw loss along the bar for one piece. A cut at an angle θ to the bar removes the blade width measured across the
 * cut, which is kerf / sin θ along the bar: 45° → kerf × 1.414. The steepest end of the piece counts. Lengths are
 * the catalog cut lengths (the long edge of a mitred piece), so pieces placed end to end never overlap.
 */
export function kerfAlongBar(p: Pick<CutPiece, "cut">, kerfMm: number): number {
  const s = p.cut?.shape;
  const deg = s ? Math.min(s.left.deg, s.right.deg) : 90;
  return deg >= 90 ? kerfMm : kerfMm / Math.sin((deg * Math.PI) / 180);
}

const need = (p: CutPiece, o: CutOptions) => p.lengthMm + kerfAlongBar(p, o.kerfMm);

function makeBar(cuts: CutPiece[], o: CutOptions): CutBar {
  const consumed = cuts.reduce((s, c) => s + need(c, o), 0);
  const usedMm = o.trimMm + consumed;
  return { stockMm: o.stockMm, cuts, usedMm, offcutMm: Math.max(0, o.stockMm - usedMm) };
}

function ffd(pieces: CutPiece[], o: CutOptions): CutPiece[][] {
  const usable = usableOf(o);
  const bins: { left: number; cuts: CutPiece[] }[] = [];
  for (const p of [...pieces].sort((a, b) => b.lengthMm - a.lengthMm)) {
    const n = need(p, o);
    // Best fit: the bar where the piece leaves the least room.
    let best = -1;
    for (let i = 0; i < bins.length; i++) {
      if (bins[i].left >= n && (best < 0 || bins[i].left < bins[best].left)) best = i;
    }
    if (best < 0) bins.push({ left: usable - n, cuts: [p] });
    else {
      bins[best].left -= n;
      bins[best].cuts.push(p);
    }
  }
  return bins.map((b) => b.cuts);
}

/** Subset of `pieces` with the largest total need ≤ capacity (0/1 subset-sum on whole millimetres). */
function bestFill(pieces: CutPiece[], capacity: number, o: CutOptions): number[] {
  const cap = Math.floor(capacity);
  const from = new Int32Array(cap + 1).fill(-1); // index of the piece that first reached this sum
  const prev = new Int32Array(cap + 1).fill(-1);
  const reach = new Uint8Array(cap + 1);
  reach[0] = 1;
  let top = 0;
  for (let i = 0; i < pieces.length; i++) {
    const w = Math.ceil(need(pieces[i], o));
    if (w > cap) continue;
    for (let s = Math.min(top, cap - w); s >= 0; s--) {
      if (reach[s] && !reach[s + w]) {
        reach[s + w] = 1;
        from[s + w] = i;
        prev[s + w] = s;
        if (s + w > top) top = s + w;
      }
    }
    if (top === cap) break;
  }
  const picked: number[] = [];
  for (let s = top; s > 0; s = prev[s]) picked.push(from[s]);
  return picked;
}

function maxFill(pieces: CutPiece[], o: CutOptions): CutPiece[][] {
  const usable = usableOf(o);
  let rest = [...pieces].sort((a, b) => b.lengthMm - a.lengthMm);
  const bars: CutPiece[][] = [];
  while (rest.length) {
    const picked = new Set(bestFill(rest, usable, o));
    if (!picked.size) break;
    bars.push(rest.filter((_, i) => picked.has(i)).sort((a, b) => b.lengthMm - a.lengthMm));
    rest = rest.filter((_, i) => !picked.has(i));
  }
  return bars;
}

function summarize(groups: CutPiece[][], oversize: CutPiece[], o: CutOptions, strategy: CutPlan["strategy"]): CutPlan {
  const bars = groups.map((g) => makeBar(g, o)).sort((a, b) => a.offcutMm - b.offcutMm);
  const netMm = bars.reduce((s, b) => s + b.cuts.reduce((x, c) => x + c.lengthMm, 0), 0);
  const purchasedMm = bars.length * o.stockMm;
  const reusableMm = bars.reduce((s, b) => s + (b.offcutMm >= o.minReusableMm ? b.offcutMm : 0), 0);
  const wasteMm = Math.max(0, purchasedMm - netMm - reusableMm);
  return {
    bars,
    oversize,
    stockMm: o.stockMm,
    netMm,
    purchasedMm,
    reusableMm,
    wasteMm,
    wasteRatio: purchasedMm > 0 ? wasteMm / purchasedMm : 0,
    strategy,
  };
}

const DP_LIMIT = 600;

export function optimizeCuts(pieces: CutPiece[], o: CutOptions): CutPlan {
  const usable = usableOf(o);
  const valid = pieces.filter((p) => p.lengthMm > 0 && need(p, o) <= usable);
  const oversize = pieces.filter((p) => p.lengthMm > 0 && need(p, o) > usable);
  const a = summarize(ffd(valid, o), oversize, o, "ffd");
  if (valid.length > DP_LIMIT) return a;
  const b = summarize(maxFill(valid, o), oversize, o, "maxfill");
  if (b.bars.length !== a.bars.length) return b.bars.length < a.bars.length ? b : a;
  const longest = (p: CutPlan) => Math.max(0, ...p.bars.map((x) => x.offcutMm));
  return longest(b) > longest(a) ? b : a;
}

/** Identical bars grouped (cut lengths compared to 0.1 mm). */
export function barPatterns(plan: CutPlan): BarPattern[] {
  const map = new Map<string, BarPattern>();
  for (const bar of plan.bars) {
    const key = bar.cuts.map((c) => c.lengthMm.toFixed(1)).join("|");
    const hit = map.get(key);
    if (hit) hit.count += 1;
    else map.set(key, { bar, count: 1 });
  }
  return [...map.values()];
}
