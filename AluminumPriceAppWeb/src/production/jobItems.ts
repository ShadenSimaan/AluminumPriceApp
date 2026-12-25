// The windows of a job as they are really made: the quotation's items with the sizes measured on site
// (מדידה בשטח), plus windows added on site. Everything that is cut, ordered or drawn reads the items through
// jobItems(), so a measured size reaches glass, profiles, hardware, motors and the cutting list at once.
// The customer's price always stays the quotation's (computeProject takes the revenue from the original items).
import type { LineItem } from "../types";
import type { FrameNode, GlazingNode, RfqItem, SizedChild } from "../rfq/types";
import { resolveSizes } from "../rfq/layout";
import { nextReference } from "../rfq/presets";
import { parseLooseNumber } from "../quote/pricing";
import type { ProjectRecord, SiteMeasure } from "./types";

export type JobSource = Pick<ProjectRecord, "measurements" | "extraWindows">;

const text = (n: number) => String(Math.round(n * 100) / 100);

function scaleChildren<T>(children: SizedChild<T>[], oldTotal: number, newTotal: number, child: (n: T, oldLen: number, newLen: number) => T): SizedChild<T>[] {
  const before = resolveSizes(children.map((c) => c.sizeCm), oldTotal).sizes;
  const fixed = children.reduce((s, c) => s + (c.sizeCm ?? 0), 0);
  // An automatic part takes the change; when every part has a size (or the fixed ones no longer fit) all are scaled.
  const keep = children.some((c) => c.sizeCm == null) && fixed < newTotal;
  const next = children.map((c) => (keep || c.sizeCm == null || oldTotal <= 0 ? c.sizeCm : (c.sizeCm * newTotal) / oldTotal));
  const after = resolveSizes(next, newTotal).sizes;
  return children.map((c, i) => ({ sizeCm: next[i], node: child(c.node, before[i], after[i]) }));
}

function scaleGlazing(n: GlazingNode, ow: number, oh: number, nw: number, nh: number): GlazingNode {
  if (n.kind !== "glassSplit") return n;
  const cols = n.direction === "columns";
  return { ...n, children: scaleChildren(n.children, cols ? ow : oh, cols ? nw : nh, (c, a, b) => (cols ? scaleGlazing(c, a, oh, b, nh) : scaleGlazing(c, ow, a, nw, b))) };
}

function scaleLayout(n: FrameNode, ow: number, oh: number, nw: number, nh: number): FrameNode {
  if (n.kind === "panel") return { ...n, glazing: scaleGlazing(n.glazing, ow, oh, nw, nh) };
  const cols = n.direction === "columns";
  return { ...n, children: scaleChildren(n.children, cols ? ow : oh, cols ? nw : nh, (c, a, b) => (cols ? scaleLayout(c, a, oh, b, nh) : scaleLayout(c, ow, a, nw, b))) };
}

/** The main parts of a window (columns left to right, or rows top to bottom) with their sizes; none = one part. */
export function windowSections(item: LineItem): { direction: "columns" | "rows"; sizes: number[] } | null {
  const cfg = item.configuration;
  if (!cfg || cfg.layout.kind !== "frameSplit") return null;
  const total = cfg.layout.direction === "columns" ? parseLooseNumber(item.widthCm) : parseLooseNumber(item.heightCm);
  return total > 0 ? { direction: cfg.layout.direction, sizes: resolveSizes(cfg.layout.children.map((c) => c.sizeCm), total).sizes } : null;
}

function withSections(cfg: RfqItem, sections: SiteMeasure["sections"], w: number, h: number): RfqItem {
  const root = cfg.layout;
  if (!sections || root.kind !== "frameSplit" || sections.length !== root.children.length || !sections.some((s) => s != null)) return cfg;
  const cols = root.direction === "columns";
  const total = cols ? w : h;
  const now = resolveSizes(root.children.map((c) => c.sizeCm), total).sizes;
  // The parts that were not measured share what is left, in their proportions.
  const left = Math.max(0, total - sections.reduce<number>((s, v) => s + (v ?? 0), 0));
  const open = now.reduce((s, v, i) => s + (sections[i] == null ? v : 0), 0);
  const sizes = now.map((v, i) => sections[i] ?? (open > 0 ? (v * left) / open : 0));
  return {
    ...cfg,
    layout: { ...root, children: root.children.map((c, i) => ({ sizeCm: sizes[i], node: cols ? scaleLayout(c.node, now[i], h, sizes[i], h) : scaleLayout(c.node, w, now[i], w, sizes[i]) })) },
  };
}

function measured(item: LineItem, m: SiteMeasure | undefined): LineItem {
  if (!m) return item;
  const qw = parseLooseNumber(item.widthCm);
  const qh = parseLooseNumber(item.heightCm);
  const w = m.widthCm ?? qw;
  const h = m.heightCm ?? qh;
  let cfg = item.configuration;
  if (cfg && w > 0 && h > 0) {
    if (w !== qw || h !== qh) cfg = { ...cfg, widthCm: w, heightCm: h, layout: scaleLayout(cfg.layout, qw || w, qh || h, w, h) };
    cfg = withSections(cfg, m.sections, w, h);
  }
  return {
    ...item,
    ...(m.widthCm != null ? { widthCm: text(m.widthCm) } : {}),
    ...(m.heightCm != null ? { heightCm: text(m.heightCm) } : {}),
    ...(m.qty != null ? { qty: String(m.qty) } : {}),
    ...(m.location != null ? { location: m.location } : {}),
    ...(cfg ? { configuration: cfg } : {}),
  };
}

/** An item with a drawing or a size is a window (or door) and gets a number. */
export const isWindowLine = (it: LineItem) =>
  Boolean(it.configuration) || (parseLooseNumber(it.widthCm) > 0 && parseLooseNumber(it.heightCm) > 0);

/**
 * The name of every window, always in the drawings' format (W-01, D-02): the name given on site, else the drawing's
 * reference, else the next free number. An item without a drawing or a size is not a window and keeps "פריט N".
 */
function withNames(items: LineItem[], measurements: ProjectRecord["measurements"]): LineItem[] {
  const own = items.map((it) => measurements?.[it.id]?.reference?.trim() || (it.jobExtra ? "" : it.configuration?.reference?.trim()) || "");
  const taken = own.filter(Boolean);
  return items.map((it, i) => {
    let name = own[i];
    if (!name && isWindowLine(it)) {
      name = nextReference(it.configuration?.category ?? (/דלת/.test(`${it.profileName ?? ""} ${it.details ?? ""}`) ? "door" : "window"), taken);
      taken.push(name);
    }
    return { ...it, jobName: name || `פריט ${i + 1}` };
  });
}

const cache = new WeakMap<LineItem[], { m: JobSource["measurements"]; x: JobSource["extraWindows"]; out: LineItem[] }>();
const done = new WeakSet<LineItem[]>();

/** Safe to call on its own result. */
export function jobItems(items: LineItem[], project: JobSource | undefined): LineItem[] {
  if (done.has(items)) return items;
  const m = project?.measurements;
  const x = project?.extraWindows;
  const hit = cache.get(items);
  if (hit && hit.m === m && hit.x === x) return hit.out;
  const extra = (x ?? []).flatMap((e): LineItem[] => {
    const like = items.find((it) => it.id === e.like);
    return like ? [{ ...like, id: e.id, location: "", jobExtra: true }] : [];
  });
  const out = withNames([...items, ...extra].map((it) => measured(it, m?.[it.id])), m);
  done.add(out);
  cache.set(items, { m, x, out });
  return out;
}

export const jobItemName = (item: LineItem, index: number) => item.jobName || item.configuration?.reference?.trim() || `פריט ${index + 1}`;
