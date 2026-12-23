// מדידה בשטח — writing a measurement and carrying it to what the job keeps as its own copy: draft glass orders and
// the blind frames / pre-frames copied from the window. What was typed by hand or already sent is never overwritten;
// measurementNotices() lists it instead.
import type { AppState, Quote } from "../types";
import type { ShutterMotorSettings } from "../quote/shutterMotors";
import type { Profile } from "../types";
import { lineQuantity, parseLooseNumber } from "../quote/pricing";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, quoteLike, type GlassRow } from "./compute";
import { linesFromRows, orderNumberText } from "./glassOrders";
import { jobItemName, jobItems } from "./jobItems";
import { clearGlassSizes, hasTypedGlass } from "./missingData";
import type { GlassOrderLine, ProductionState, ProjectRecord, SiteMeasure } from "./types";

export type MeasureContext = { profiles: Profile[]; shutterMotors: ShutterMotorSettings };

export const projectOf = (p: ProductionState, quoteId: string): ProjectRecord => p.projects[quoteId] ?? newProject(quoteId, p.settings);

const glassRowsOf = (p: ProductionState, quote: Quote, ctx: MeasureContext) =>
  computeProject(quoteLike(quote), projectOf(p, quote.id), p.settings, effectiveCatalog(p.settings), ctx.profiles, ctx.shutterMotors).glassRows;

const sameSize = (l: GlassOrderLine, r: GlassRow) => l.widthMm === (r.widthMm ?? 0) && l.heightMm === (r.heightMm ?? 0);
const ofLine = (key: string | undefined, lineId: string) => Boolean(key?.startsWith(`${lineId}:`));

/** Changes the project, then moves the draft glass orders' untouched rows of this window to the new sizes. */
function withGlass(p: ProductionState, quote: Quote, ctx: MeasureContext, lineId: string, fn: (r: ProjectRecord) => ProjectRecord): ProductionState {
  const next = { ...p, projects: { ...p.projects, [quote.id]: { ...fn(projectOf(p, quote.id)), updatedAt: Date.now() } } };
  const drafts = p.glassOrders.filter((o) => o.quoteId === quote.id && o.status === "draft");
  if (!drafts.length) return next;
  const before = new Map(glassRowsOf(p, quote, ctx).filter((r) => ofLine(r.key, lineId)).map((r) => [r.key, r]));
  const after = new Map(glassRowsOf(next, quote, ctx).filter((r) => ofLine(r.key, lineId)).map((r) => [r.key, r]));
  // A window that had no glass (added on site, or its quantity is back from 0) joins the job's draft, unless an order has it.
  const ordered = p.glassOrders.some((o) => o.quoteId === quote.id && o.status !== "cancelled" && o.lines.some((l) => ofLine(l.rowKey, lineId)));
  const joins = !before.size && after.size && !ordered ? drafts[0].id : undefined;
  return {
    ...next,
    glassOrders: next.glassOrders.map((o) => {
      if (o.quoteId !== quote.id || o.status !== "draft" || (o.id !== joins && !o.lines.some((l) => ofLine(l.rowKey, lineId)))) return o;
      const kept = o.lines.flatMap((l) => {
        const b = l.rowKey && ofLine(l.rowKey, lineId) ? before.get(l.rowKey) : undefined;
        if (!b || !sameSize(l, b)) return [l];
        const a = after.get(b.key);
        if (!a) return l.qty === b.qty ? [] : [l];
        const { needsReview: _old, ...rest } = l;
        return [
          {
            ...rest,
            widthMm: a.widthMm ?? 0,
            heightMm: a.heightMm ?? 0,
            qty: l.qty === b.qty ? a.qty : l.qty,
            reference: l.reference === b.reference ? a.reference : l.reference,
            location: l.location === b.location ? a.location : l.location,
            ...(a.needsReview || !a.widthMm || !a.heightMm ? { needsReview: true } : {}),
          },
        ];
      });
      // The window now has panes it did not have (its quantity came back from 0, or its division changed).
      const fresh = [...after.values()].filter((r) => !before.has(r.key) && !o.lines.some((l) => l.rowKey === r.key));
      return { ...o, lines: [...kept, ...linesFromRows(fresh, p.settings.defaultGlassTypeId)], updatedAt: Date.now() };
    }),
  };
}

const itemAt = (p: ProductionState, quote: Quote, lineId: string) => {
  const items = jobItems(quote.items, projectOf(p, quote.id));
  const i = items.findIndex((x) => x.id === lineId);
  const it = items[i];
  return it && { name: jobItemName(it, i), w: parseLooseNumber(it.widthCm), h: parseLooseNumber(it.heightCm), qty: lineQuantity(it), location: it.location ?? "" };
};

const clean = (m: SiteMeasure): SiteMeasure => Object.fromEntries(Object.entries(m).filter(([, v]) => v != null && v !== "")) as SiteMeasure;

/** Saves what was measured for one window. A field set to undefined goes back to the quotation's. */
export function setMeasurement(p: ProductionState, quote: Quote, lineId: string, patch: Partial<SiteMeasure>, ctx: MeasureContext): ProductionState {
  const before = itemAt(p, quote, lineId);
  const next = withGlass(p, quote, ctx, lineId, (r) => {
    const m = clean({ ...r.measurements?.[lineId], ...patch });
    const { [lineId]: _old, ...others } = r.measurements ?? {};
    return { ...r, measurements: Object.keys(m).length ? { ...others, [lineId]: m } : others };
  });
  const after = itemAt(next, quote, lineId);
  if (!before || !after) return next;
  // Frames linked to the window follow the fields in which they were equal to it; a frame with its own size stays.
  const follow = <T extends { lineId?: string; reference: string; location: string; widthCm: number; heightCm: number; qty: number }>(row: T): T =>
    row.lineId !== lineId
      ? row
      : {
          ...row,
          reference: row.reference === before.name ? after.name : row.reference,
          location: row.location === before.location ? after.location : row.location,
          widthCm: row.widthCm === before.w ? after.w : row.widthCm,
          heightCm: row.heightCm === before.h ? after.h : row.heightCm,
          qty: row.qty === before.qty ? after.qty : row.qty,
        };
  const r = projectOf(next, quote.id);
  const preframes = { ...r.preframes, rows: r.preframes.rows.map(follow), blindRows: r.preframes.blindRows.map(follow) };
  return { ...next, projects: { ...next.projects, [quote.id]: { ...r, preframes } } };
}

/** A window found on site that is not in the quotation: made like one of the job's windows, in its own size. */
export function addWindow(p: ProductionState, quote: Quote, like: string, m: SiteMeasure, ctx: MeasureContext, id: string = crypto.randomUUID()): ProductionState {
  return withGlass(p, quote, ctx, id, (r) => ({
    ...r,
    extraWindows: [...(r.extraWindows ?? []), { id, like: r.extraWindows?.find((x) => x.id === like)?.like ?? like }],
    measurements: { ...r.measurements, [id]: clean(m) },
    // Its production choices, without glass sizes typed for the other window.
    ...(r.lines[like] ? { lines: { ...r.lines, [id]: { ...(clearGlassSizes(r, like).lines[like] ?? {}) } } } : {}),
  }));
}

export function removeWindow(p: ProductionState, quote: Quote, id: string, ctx: MeasureContext): ProductionState {
  return withGlass(p, quote, ctx, id, (r) => {
    const { [id]: _m, ...measurements } = r.measurements ?? {};
    const { [id]: _l, ...lines } = r.lines;
    return { ...r, measurements, lines, extraWindows: r.extraWindows?.filter((x) => x.id !== id) };
  });
}

/** Forgets glass sizes typed by hand for a window, so they are calculated from its measured size. */
export const recalcGlass = (p: ProductionState, quote: Quote, lineId: string, ctx: MeasureContext) => withGlass(p, quote, ctx, lineId, (r) => clearGlassSizes(r, lineId));

export type MeasureNotice = { key: string; text: string; lineId?: string; fix?: "glass" };

/** What did not follow the measured sizes, because it was typed by hand or already sent. */
export function measurementNotices(p: ProductionState, quote: Quote, ctx: MeasureContext): MeasureNotice[] {
  const r = projectOf(p, quote.id);
  const items = jobItems(quote.items, r);
  const quoted = new Map(quote.items.map((it) => [it.id, it]));
  const resized = items.filter((it) => {
    const q = quoted.get(it.id);
    return q && (parseLooseNumber(q.widthCm) !== parseLooseNumber(it.widthCm) || parseLooseNumber(q.heightCm) !== parseLooseNumber(it.heightCm) || r.measurements?.[it.id]?.sections?.some((s) => s != null));
  });
  const out: MeasureNotice[] = [];
  for (const it of resized) {
    const name = it.jobName ?? "";
    if (hasTypedGlass(r, it.id)) out.push({ key: `glass:${it.id}`, lineId: it.id, fix: "glass", text: `${name}: מידות הזכוכית הוקלדו ידנית ולכן לא השתנו עם המדידה` });
    const w = parseLooseNumber(it.widthCm);
    const h = parseLooseNumber(it.heightCm);
    for (const f of [...r.preframes.blindRows, ...r.preframes.rows])
      if (f.lineId === it.id && (f.widthCm !== w || f.heightCm !== h)) out.push({ key: `frame:${f.id}`, lineId: it.id, text: `${name}: המשקוף (${f.widthCm} × ${f.heightCm} ס״מ) הוזן במידה משלו ולא השתנה — הארגז והתריס מחושבים ממנו` });
    if (Object.entries(r.motorEdits).some(([k, e]) => k.startsWith(`${it.id}|`) && e.maxKg != null)) out.push({ key: `motor:${it.id}`, lineId: it.id, text: `${name}: המנוע נבחר ידנית — לבדוק שהוא מתאים למידה החדשה` });
    if (it.supplierCost) out.push({ key: `supplier:${it.id}`, lineId: it.id, text: `${name}: מוצר מוכן מהספק — המחיר הוא למידה הקודמת, לבקש מחיר מעודכן` });
  }
  if (!resized.length && !r.extraWindows?.length && !Object.keys(r.measurements ?? {}).length) return out;
  const bars = Object.values(r.profileEdits).filter((e) => e.bars != null && !e.removed).length;
  if (bars) out.push({ key: "bars", text: `בהזמנת החומר כמות המוטות הוקלדה ידנית ב-${bars} מק״טים — לא השתנתה עם המדידה` });
  const rows = glassRowsOf(p, quote, ctx);
  for (const o of p.glassOrders) {
    if (o.quoteId !== quote.id || o.status === "cancelled") continue;
    const missing = rows.filter((g) => !o.lines.some((l) => l.rowKey === g.key)).length;
    const differ = o.lines.filter((l) => l.rowKey && !rows.some((g) => g.key === l.rowKey && sameSize(l, g) && l.qty === g.qty)).length;
    const what = [differ ? `${differ} שורות שונות מהמידות שנמדדו` : "", missing ? `${missing} שורות חסרות` : ""].filter(Boolean).join(", ");
    if (what) out.push({ key: `order:${o.id}`, text: `הזמנת זכוכית ${orderNumberText(o)}${o.status === "draft" ? "" : " (כבר נשלחה)"}: ${what}` });
  }
  return out;
}

/** Windows checked on site, out of all the job's windows. */
export function measureProgress(quote: Quote, project: ProjectRecord): { done: number; total: number; changed: number } {
  const items = jobItems(quote.items, project);
  const quoted = new Map(quote.items.map((it) => [it.id, it]));
  const changed = items.filter((it) => {
    const q = quoted.get(it.id);
    return !q || parseLooseNumber(q.widthCm) !== parseLooseNumber(it.widthCm) || parseLooseNumber(q.heightCm) !== parseLooseNumber(it.heightCm) || lineQuantity(q) !== lineQuantity(it);
  }).length;
  return { done: items.filter((it) => project.measurements?.[it.id]?.done).length, total: items.length, changed };
}

/** Which window each unlinked frame most likely belongs to, by size only: the closest pairs first, within 10 cm. */
export function suggestFrameWindows(frames: { id: string; lineId?: string; widthCm: number; heightCm: number }[], items: AppState["quotes"][number]["items"]): Map<string, string> {
  const taken = new Set(frames.map((f) => f.lineId).filter(Boolean));
  const pairs = frames
    .filter((f) => !f.lineId && f.widthCm > 0 && f.heightCm > 0)
    .flatMap((f) =>
      items.filter((it) => !taken.has(it.id)).map((it) => {
        const dw = Math.abs(parseLooseNumber(it.widthCm) - f.widthCm);
        const dh = Math.abs(parseLooseNumber(it.heightCm) - f.heightCm);
        return { f: f.id, it: it.id, far: Math.max(dw, dh), cost: dw + dh };
      })
    )
    .filter((x) => x.far <= 10)
    .sort((a, b) => a.cost - b.cost);
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const x of pairs)
    if (!out.has(x.f) && !used.has(x.it)) {
      out.set(x.f, x.it);
      used.add(x.it);
    }
  return out;
}

/** Links a frame to its window and names it like the window; its own number is kept in the note. */
export function linkFrame<T extends { lineId?: string; reference: string; location: string; note: string }>(row: T, item: { id: string; jobName?: string; location?: string } | undefined): T {
  if (!item) {
    const { lineId: _gone, ...rest } = row;
    return rest as T;
  }
  const name = item.jobName ?? row.reference;
  const old = row.reference.trim();
  const keep = old && old !== name && !row.lineId ? `מס׳ קודם: ${old}` : "";
  return { ...row, lineId: item.id, reference: name, location: row.location || item.location || "", note: [row.note, keep].filter(Boolean).join(" · ") };
}
