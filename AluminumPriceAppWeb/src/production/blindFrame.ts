// משקופי עיוור — the blind frames ordered with the pre-frames (same page, same supplier, same PDF). Each blind frame
// is the window opening (width × height) and, when it has a shutter box (ארגז תריס), the box on top with its own
// width × height — a T, like the order sheet drawings. Four choices: assembled at the corners or loose pieces
// (מחובר / לא מחובר), with or without a bottom sill (סף תחתון), with or without the box, through or regular anchors.
// The profile sizes are the same along an order, so they are typed once (BlindFrameSpec): the frame with its lip,
// the U channel beside it and the distance between them, and the bottom sill.
//
// blindFrontScene() draws one blind frame from the front, and blindSectionScene() / sillSectionScene() the profiles
// from the side, as plain polygons, lines and labels (y down), so the page (SVG) and the PDF draw the same picture.

export type BlindAnchor = "through" | "regular";

export type BlindFrameRow = {
  id: string;
  /** Quote line the size was copied from (its window number is the reference); unset = typed by hand. */
  lineId?: string;
  reference: string;
  location: string;
  /** Opening (outside of the frame), in cm. */
  widthCm: number;
  heightCm: number;
  qty: number;
  /** Assembled at the corners (true) or supplied as loose pieces. */
  connected: boolean;
  /** Bottom sill (משקוף תחתון) — false = 3 sides. */
  sill: boolean;
  /** Shutter box on top. */
  box: boolean;
  /** Shutter box width in cm (when `box`); 0 = as wide as the opening. */
  boxWidthCm: number;
  /** Shutter box height in cm (when `box`); 0 = the order's box height. */
  boxHeightCm: number;
  anchor: BlindAnchor;
  /** Anchors of the shutter box (when `box`): through or regular, apart from the frame's. */
  boxAnchor: BlindAnchor;
  /** Wall thickness at the opening (the frame's depth into the wall), in cm; 0 = not given. */
  wallThicknessCm: number;
  /** This frame's own profile sizes (mm), where they differ from the order's; a missing size = the order's. */
  profile: BlindProfile;
  note: string;
};

/** The profile sizes (the two cross-sections), in mm: the order's, or one frame's own. */
export const PROFILE_KEYS = ["uGapMm", "uWidthMm", "uDepthMm", "frameWidthMm", "sillDepthMm", "sillHeightMm"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];
export type BlindProfile = Partial<Record<ProfileKey, number>>;
export const PROFILE_LABELS: Record<ProfileKey, string> = {
  uGapMm: "מרחק",
  uWidthMm: "רוחב U",
  uDepthMm: "עומק U",
  frameWidthMm: "שפה",
  sillDepthMm: "רוחב סף",
  sillHeightMm: "גובה סף",
};

/** The sizes one frame is made with: the order's, with the frame's own sizes over them. */
export function effectiveSpec(r: Pick<BlindFrameRow, "profile">, spec: BlindFrameSpec): BlindFrameSpec {
  const out = { ...spec };
  for (const k of PROFILE_KEYS) {
    const v = r.profile?.[k];
    if (v && v > 0) out[k] = v;
  }
  return out;
}

/** "מרחק 90 · רוחב U 30" — the sizes a frame has of its own (only those that differ from the order's), or "". */
export function profileOverrideText(r: Pick<BlindFrameRow, "profile" | "sill">, spec: BlindFrameSpec): string {
  return PROFILE_KEYS.filter((k) => r.sill || (k !== "sillDepthMm" && k !== "sillHeightMm"))
    .flatMap((k) => {
      const v = r.profile?.[k];
      return v && v > 0 && v !== spec[k] ? [`${PROFILE_LABELS[k]} ${fmt(v)}`] : [];
    })
    .join(" · ");
}

/** Sizes that are the same for the whole order (typed once). Profile sizes in mm; 0 = not given. */
export type BlindFrameSpec = {
  /** The frame's lip (שפה). */
  frameWidthMm: number;
  uWidthMm: number;
  uDepthMm: number;
  /** Distance from the frame's outer edge to the U channel (as in the section guide). */
  uGapMm: number;
  /** Bottom sill: height of the outer leg (with the bent foot). */
  sillHeightMm: number;
  /** Bottom sill: width of the top plate. */
  sillDepthMm: number;
  /** Shutter box height for every blind frame with a box that has none of its own, in cm. */
  boxHeightCm: number;
};

export const ANCHOR_LABELS: Record<BlindAnchor, string> = { through: "עוגן עובר", regular: "עוגן רגיל" };
export const BOX_ANCHOR_LABELS: Record<BlindAnchor, string> = { through: "ארגז: עוגן עובר", regular: "ארגז: עוגן רגיל" };

export function emptyBlindSpec(): BlindFrameSpec {
  return { frameWidthMm: 0, uWidthMm: 0, uDepthMm: 0, uGapMm: 0, sillHeightMm: 0, sillDepthMm: 0, boxHeightCm: 0 };
}

export function newBlindFrameRow(patch: Partial<BlindFrameRow> = {}): BlindFrameRow {
  return {
    id: crypto.randomUUID(),
    reference: "",
    location: "",
    widthCm: 0,
    heightCm: 0,
    qty: 1,
    connected: true,
    sill: true,
    box: false,
    boxWidthCm: 0,
    boxHeightCm: 0,
    anchor: "regular",
    boxAnchor: "regular",
    wallThicknessCm: 0,
    profile: {},
    note: "",
    ...patch,
  };
}

/** The four choices in words, for chips, tables and the message. */
export function blindOptionLabels(r: Pick<BlindFrameRow, "connected" | "sill" | "box" | "anchor"> & Partial<Pick<BlindFrameRow, "boxAnchor">>): string[] {
  return [r.connected ? "מחובר" : "לא מחובר", r.sill ? "עם סף תחתון" : "דלת — בלי סף", r.box ? "עם ארגז" : "בלי ארגז", ANCHOR_LABELS[r.anchor], ...(r.box ? [BOX_ANCHOR_LABELS[r.boxAnchor ?? "regular"]] : [])];
}

/** The shutter box of a row in cm, or null without one: its own size, else the opening's width / the order's height. */
export function blindBox(r: BlindFrameRow, spec?: Pick<BlindFrameSpec, "boxHeightCm">): { widthCm: number; heightCm: number } | null {
  if (!r.box) return null;
  return { widthCm: r.boxWidthCm > 0 ? r.boxWidthCm : r.widthCm, heightCm: r.boxHeightCm > 0 ? r.boxHeightCm : spec?.boxHeightCm ?? 0 };
}

const fmt = (v: number) => (Math.round(v * 10) / 10).toString();

/**
 * Running metres of one row: the outline of the frame — two sides, the top and the sill when there is one; with a
 * shutter box, the outline of the T (twice the wider part across, twice the full height up).
 */
export function blindFrameMeters(r: BlindFrameRow, spec?: Pick<BlindFrameSpec, "boxHeightCm">): number {
  const b = blindBox(r, spec);
  const wide = b ? Math.max(b.widthCm, r.widthCm) : r.widthCm;
  const outline = 2 * wide + 2 * (r.heightCm + (b ? b.heightCm : 0)) - (r.sill ? 0 : r.widthCm);
  return (outline / 100) * r.qty;
}

/** Running metres of the U channels (one on each side). */
export function blindUMeters(r: BlindFrameRow): number {
  return ((2 * r.heightCm) / 100) * r.qty;
}

export const isBlindRowComplete = (r: BlindFrameRow) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0;

export function blindTotals(rows: BlindFrameRow[], pricePerM: number, spec?: Pick<BlindFrameSpec, "boxHeightCm">): { pieces: number; meters: number; uMeters: number; cost: number } {
  const valid = rows.filter(isBlindRowComplete);
  const meters = valid.reduce((s, r) => s + blindFrameMeters(r, spec), 0);
  return {
    pieces: valid.reduce((s, r) => s + r.qty, 0),
    meters,
    uMeters: valid.reduce((s, r) => s + blindUMeters(r), 0),
    cost: meters * (pricePerM || 0),
  };
}

/** "50 × 20" (mm) or "—". */
export const mmPair = (a: number, b: number) => (a > 0 || b > 0 ? `${a > 0 ? fmt(a) : "?"} × ${b > 0 ? fmt(b) : "?"}` : "—");

export function normalizeBlindSpec(raw: unknown): BlindFrameSpec {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const n = (v: unknown) => (isFinite(Number(v)) && v !== "" && v != null ? Math.max(0, Number(v)) : 0);
  return {
    frameWidthMm: n(r.frameWidthMm),
    uWidthMm: n(r.uWidthMm),
    uDepthMm: n(r.uDepthMm),
    uGapMm: n(r.uGapMm),
    sillHeightMm: n(r.sillHeightMm),
    sillDepthMm: n(r.sillDepthMm),
    boxHeightCm: n(r.boxHeightCm),
  };
}

function normalizeProfile(raw: unknown): BlindProfile {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: BlindProfile = {};
  for (const k of PROFILE_KEYS) {
    const v = Number(r[k]);
    if (isFinite(v) && v > 0) out[k] = v;
  }
  return out;
}

export function normalizeBlindRows(raw: unknown): BlindFrameRow[] {
  if (!Array.isArray(raw)) return [];
  const n = (v: unknown, d = 0) => (isFinite(Number(v)) && v !== "" && v != null ? Number(v) : d);
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return raw.flatMap((x: any) =>
    x && typeof x.id === "string"
      ? [
          {
            id: x.id,
            ...(typeof x.lineId === "string" ? { lineId: x.lineId } : {}),
            reference: s(x.reference),
            location: s(x.location),
            widthCm: n(x.widthCm),
            heightCm: n(x.heightCm),
            qty: n(x.qty, 1),
            connected: x.connected !== false,
            sill: x.sill !== false,
            box: x.box === true,
            boxWidthCm: n(x.boxWidthCm),
            boxHeightCm: n(x.boxHeightCm),
            anchor: (x.anchor === "through" ? "through" : "regular") as BlindAnchor,
            boxAnchor: (x.boxAnchor === "through" ? "through" : "regular") as BlindAnchor,
            wallThicknessCm: n(x.wallThicknessCm),
            profile: normalizeProfile(x.profile),
            note: s(x.note),
          },
        ]
      : []
  );
}

// ------------------------------------------------------------------------------------------------ drawings

export type ScenePoly = { pts: [number, number][]; fill: string; stroke: string; width?: number; dash?: boolean };
export type SceneLine = { x1: number; y1: number; x2: number; y2: number; color: string; width?: number; dash?: boolean };
/** A label: a Hebrew word and/or a number (drawn left-to-right: number, then the word). */
export type SceneLabel = { x: number; y: number; he?: string; num?: string; align: "left" | "center" | "right"; color: string; bold?: boolean; size: number };
export type BlindScene = { width: number; height: number; polys: ScenePoly[]; lines: SceneLine[]; labels: SceneLabel[] };

const C = {
  frame: ["#cbd5e1", "#e2e8f0", "#94a3b8"],
  u: ["#7dd3fc", "#bae6fd", "#38bdf8"],
  sill: ["#fcd34d", "#fde68a", "#f59e0b"],
  box: ["#d1fae5", "#ecfdf5", "#6ee7b7"],
  anchor: ["#fb923c", "#fdba74", "#ea580c"],
  stroke: "#334155",
  dim: "#0284c7",
  ink: "#0f172a",
  muted: "#64748b",
  warn: "#b45309",
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Moves a drawing so it starts at (pad, pad) and returns its size. */
function finishScene(polys: ScenePoly[], lines: SceneLine[], labels: SceneLabel[], pad = 6): BlindScene {
  const xs: number[] = [];
  const ys: number[] = [];
  polys.forEach((p) => p.pts.forEach(([x, y]) => (xs.push(x), ys.push(y))));
  lines.forEach((l) => (xs.push(l.x1, l.x2), ys.push(l.y1, l.y2)));
  labels.forEach((l) => {
    const w = ((l.he?.length ?? 0) + (l.num?.length ?? 0) + 1) * l.size * 0.55;
    const x0 = l.align === "left" ? l.x : l.align === "right" ? l.x - w : l.x - w / 2;
    xs.push(x0, x0 + w);
    ys.push(l.y - l.size, l.y + 2);
  });
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const dx = (x: number) => x - minX;
  const dy = (y: number) => y - minY;
  return {
    width: Math.max(...xs) + pad - minX,
    height: Math.max(...ys) + pad - minY,
    polys: polys.map((p) => ({ ...p, pts: p.pts.map(([x, y]) => [dx(x), dy(y)] as [number, number]) })),
    lines: lines.map((l) => ({ ...l, x1: dx(l.x1), y1: dy(l.y1), x2: dx(l.x2), y2: dy(l.y2) })),
    labels: labels.map((l) => ({ ...l, x: dx(l.x), y: dy(l.y) })),
  };
}

/**
 * One blind frame from the front, like the order sheet: the shutter box on top (when there is one) and the window
 * opening under it, with every size beside its edge; and on it the choices — the U channels inside the sides, the
 * anchors out of the sides (a short strap, or a rod through with a plate), the bottom sill (or an open, dashed
 * bottom), and gaps at the corners when the pieces come loose. The profile sizes are in the cross-sections.
 */
export function blindFrontScene(row: BlindFrameRow, spec: BlindFrameSpec, format: (cm: number) => string = fmt): BlindScene {
  const W = row.widthCm > 0 ? row.widthCm : 100;
  const H = row.heightCm > 0 ? row.heightCm : 120;
  const b = blindBox(row, spec);
  const bW = b ? b.widthCm || W : 0;
  const bH = b ? b.heightCm || 25 : 0;
  const shapeW = Math.max(W, bW);
  const shapeH = H + bH;
  const k = Math.min(170 / shapeW, 190 / shapeH);
  const L = ((shapeW - W) / 2) * k;
  const R = L + W * k;
  const T = bH * k;
  const B = shapeH * k;
  const BL = ((shapeW - bW) / 2) * k;
  const BR = BL + bW * k;
  const cx = (L + R) / 2;
  const polys: ScenePoly[] = [];
  const lines: SceneLine[] = [];
  const labels: SceneLabel[] = [];
  const rect = (x0: number, y0: number, x1: number, y1: number, fill: string, stroke = fill, width = 0.6) =>
    polys.push({ pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], fill, stroke, width });
  const seg = (x1: number, y1: number, x2: number, y2: number, color = C.ink, width = 2.2, dash = false) => lines.push({ x1, y1, x2, y2, color, width, dash });

  // areas
  rect(L, T, R, B, "#f0f9ff");
  if (b) rect(BL, 0, BR, T, C.box[1]);
  // U channels inside the sides
  const uT = clamp((spec.uWidthMm || 25) * 0.16, 3, 6);
  const sillT = row.sill ? 5 : 0;
  rect(L, T, L + uT, B, C.u[0], "#0369a1");
  rect(R - uT, T, R, B, C.u[0], "#0369a1");
  // bottom sill
  if (row.sill) rect(L - 2, B, R + 2, B + sillT, C.sill[0], C.warn, 0.8);

  // anchors out of both sides: a rod through the frame with a plate, or a short bent strap
  const anchorLen = (a: BlindAnchor) => (a === "through" ? 15 : 10);
  const drawAnchor = (edge: number, side: -1 | 1, y: number, a: BlindAnchor, inset: number) => {
    const o = (d: number) => edge + side * d;
    if (a === "through") {
      seg(o(-inset), y, o(13), y, C.anchor[2], 1.8);
      rect(Math.min(o(13), o(15)), y - 4.5, Math.max(o(13), o(15)), y + 4.5, C.anchor[0], C.anchor[2]);
    } else {
      rect(Math.min(o(0), o(8)), y - 1.7, Math.max(o(0), o(8)), y + 1.7, C.anchor[0], C.anchor[2]);
      rect(Math.min(o(8), o(10)), y - 1.7, Math.max(o(8), o(10)), y + 6, C.anchor[0], C.anchor[2]);
    }
  };
  const aLen = anchorLen(row.anchor);
  for (const f of [0.2, 0.5, 0.8]) for (const side of [-1, 1] as const) drawAnchor(side < 0 ? L : R, side, T + (B - T) * f, row.anchor, uT);
  // the box has anchors of its own, one out of each end, at half its height
  const bALen = b ? anchorLen(row.boxAnchor) : 0;
  if (b) for (const side of [-1, 1] as const) drawAnchor(side < 0 ? BL : BR, side, T / 2, row.boxAnchor, 3);

  // the frame: the box is a piece of its own; loose pieces leave gaps at the corners
  const g = row.connected ? 0 : 3.5;
  if (b) {
    seg(BL, 0, BR, 0);
    seg(BR, 0, BR, T);
    seg(BR, T, BL, T);
    seg(BL, T, BL, 0);
  } else seg(L + g, 0, R - g, 0);
  seg(L, T + g, L, B - (row.sill ? g : 0));
  seg(R, T + g, R, B - (row.sill ? g : 0));
  if (row.sill) seg(L + g, B, R - g, B);
  else {
    seg(L, B, R, B, "#ffffff", 2.4);
    seg(L, B, R, B, C.warn, 1.3, true);
  }

  // names
  const name = (x: number, y: number, he: string, color: string, size: number, bold = false) => labels.push({ x, y, he, align: "center", color, size, bold });
  if (b && T > 14) name((BL + BR) / 2, T / 2 + 4, "ארגז", C.muted, 10);
  if (row.sill) name(cx, (T + B) / 2 + 4, "חלון", C.muted, 10);
  else name(cx, (T + B) / 2 + 4, "דלת", C.warn, 13, true);
  if (!row.connected) name(cx, (T + B) / 2 + 18, "לא מחובר", C.warn, 9.5, true);
  name(cx, B - 6, row.sill ? "סף תחתון" : "ללא סף", C.warn, 9.5, true);
  labels.push({ x: L + uT + 3, y: T + (B - T) * 0.35 + 3, he: "U", align: "left", color: "#0369a1", size: 10, bold: true });

  // sizes, like the order sheet: across above / below, heights on the right, the total on the left
  const dimC = C.dim;
  const show = (cm: number, given: boolean) => (given ? format(cm) : "?");
  const hDim = (x1: number, x2: number, y: number, text: string, above: boolean) => {
    seg(x1, y, x2, y, dimC, 0.9);
    seg(x1, y - 4, x1, y + 4, dimC, 0.9);
    seg(x2, y - 4, x2, y + 4, dimC, 0.9);
    labels.push({ x: (x1 + x2) / 2, y: above ? y - 5 : y + 15, num: text, align: "center", color: C.ink, size: 12, bold: true });
  };
  const vDim = (y1: number, y2: number, x: number, text: string, right: boolean, color = dimC) => {
    seg(x, y1, x, y2, color, 0.9);
    seg(x - 4, y1, x + 4, y1, color, 0.9);
    seg(x - 4, y2, x + 4, y2, color, 0.9);
    labels.push({ x: right ? x + 6 : x - 6, y: (y1 + y2) / 2 + 4, num: text, align: right ? "left" : "right", color: C.ink, size: 12, bold: true });
  };
  const dimR = Math.max(b ? BR + bALen : 0, R + aLen) + 9;
  const dimL = Math.min(b ? BL - bALen : Infinity, L - aLen) - 9;
  hDim(L, R, B + sillT + 9, show(W, row.widthCm > 0), false);
  vDim(T, B, dimR, show(H, row.heightCm > 0), true);
  if (b) {
    hDim(BL, BR, -9, show(bW, b.widthCm > 0), true);
    vDim(0, T, dimR, show(bH, b.heightCm > 0), true);
    vDim(0, B, dimL, row.heightCm > 0 && b.heightCm > 0 ? format(shapeH) : "?", false, C.muted);
  }
  // wall thickness: the depth into the wall, as a slanted line out of the top-right corner
  if (row.wallThicknessCm > 0) {
    const x0 = b ? BR : R;
    seg(x0, 0, x0 + 13, -10, C.ink, 1.1);
    labels.push({ x: x0 + 15, y: -11, num: format(row.wallThicknessCm), he: "עובי קיר", align: "left", color: C.ink, size: 11, bold: true });
  }
  return finishScene(polys, lines, labels, 6);
}

// ------------------------------------------------------------------------------------------------ cross-sections

/** How big a cross-section is drawn: the box it fits in, and the text size (the full views use 12). */
export type SectionFit = { w: number; h: number; font: number };

/** Lines, arrows and labels of a 2D cross-section (mm, y down) at scale k; `fs` scales the text, arrows and offsets. */
function sectionKit(k: number, fs = 1) {
  const polys: ScenePoly[] = [];
  const lines: SceneLine[] = [];
  const labels: SceneLabel[] = [];
  const P = (x: number, y: number): [number, number] => [x * k, y * k];
  const stroke = (pts: [number, number][], color: string, width = 3.2 * Math.max(fs, 0.65)) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = P(...pts[i]);
      const [x2, y2] = P(...pts[i + 1]);
      lines.push({ x1, y1, x2, y2, color, width });
    }
  };
  const thin = (a: [number, number], b: [number, number], color: string, dash = false) => {
    const [x1, y1] = P(...a);
    const [x2, y2] = P(...b);
    lines.push({ x1, y1, x2, y2, color, width: 0.7, dash });
  };
  const arrowHead = (x: number, y: number, dx: number, dy: number, color: string) => {
    const L = 5 * fs;
    const Wd = 2.6 * fs;
    const n = Math.hypot(dx, dy) || 1;
    const ux = dx / n;
    const uy = dy / n;
    polys.push({ pts: [[x, y], [x - ux * L - uy * Wd, y - uy * L + ux * Wd], [x - ux * L + uy * Wd, y - uy * L - ux * Wd]], fill: color, stroke: color, width: 0.4 });
  };
  /** A dimension between two points, offset sideways in display units, with its label. */
  const dim = (a: [number, number], b: [number, number], off0: number, label: Omit<SceneLabel, "x" | "y" | "align" | "size"> & { size?: number }, color: string) => {
    const off = off0 * fs;
    const [ax, ay] = P(...a);
    const [bx, by] = P(...b);
    const horiz = Math.abs(by - ay) < Math.abs(bx - ax);
    const [oxa, oya, oxb, oyb] = horiz ? [ax, ay + off, bx, by + off] : [ax + off, ay, bx + off, by];
    lines.push({ x1: ax, y1: ay, x2: oxa + (horiz ? 0 : Math.sign(off) * 3), y2: oya + (horiz ? Math.sign(off) * 3 : 0), color, width: 0.5 });
    lines.push({ x1: bx, y1: by, x2: oxb + (horiz ? 0 : Math.sign(off) * 3), y2: oyb + (horiz ? Math.sign(off) * 3 : 0), color, width: 0.5 });
    lines.push({ x1: oxa, y1: oya, x2: oxb, y2: oyb, color, width: 0.8 });
    arrowHead(oxa, oya, oxa - oxb, oya - oyb, color);
    arrowHead(oxb, oyb, oxb - oxa, oyb - oya, color);
    const size = (label.size ?? 12) * fs;
    if (horiz) labels.push({ ...label, size, x: (oxa + oxb) / 2, y: off < 0 ? oya - 5 : oya + size + 3, align: "center", color: label.color });
    else labels.push({ ...label, size, x: off > 0 ? oxa + 6 : oxa - 6, y: (oya + oyb) / 2 + size / 3, align: off > 0 ? "left" : "right", color: label.color });
  };
  return { polys, lines, labels, P, stroke, thin, dim, fs };
}

const NAVY = "#12304b";
const TEAL = "#0f766e";
const RUST = "#b45309";

/**
 * Side cross-section of a blind frame side: the frame profile with its lip (משקוף), and the U channel joined to it —
 * like the section guide: the distance from the frame's outer edge to the U, the U's width and depth (the frame is as
 * high as the U), and the lip when given. Sizes in mm; a size that is not given is drawn at a typical size without a number.
 */
export function blindSectionScene(spec: BlindFrameSpec, fit: SectionFit = { w: 230, h: 95, font: 12 }): BlindScene {
  const D = spec.uGapMm || 80; // frame edge → U
  const uw = spec.uWidthMm || 25;
  const ud = spec.uDepthMm || 30;
  const legH = ud; // the frame is as high as the U: its top plate is level with the U's top
  const lip = Math.min(spec.frameWidthMm || 15, D * 0.35); // drawn size (the label keeps the real number)
  const total = D + uw;
  const k = clamp(Math.min(fit.w / total, fit.h / legH), 0.3, 4);
  const g = sectionKit(k, fit.font / 12);
  const base = legH;
  const lipDrop = Math.min(lip, legH * 0.35);
  // wall line
  g.thin([-12, base], [total + 14, base], "#cbd5e1");
  // frame: lip, top plate up to the U, inner leg down to the wall line
  g.stroke([[lip, lipDrop], [0, lipDrop], [0, 0], [D, 0]], NAVY);
  g.stroke([[lip + 2, lipDrop - 2], [lip + 2, base]], NAVY);
  // U channel, its top level with the frame's top plate
  const uTop = 0;
  g.stroke([[D, uTop], [D, base], [D + uw, base], [D + uw, uTop]], TEAL);
  // sizes
  g.dim([0, 0], [D, 0], -16, { he: "מרחק", num: spec.uGapMm ? fmt(spec.uGapMm) : undefined, color: NAVY, bold: true }, NAVY);
  g.dim([D, base], [D + uw, base], 16, { he: "רוחב U", num: spec.uWidthMm ? fmt(spec.uWidthMm) : undefined, color: TEAL, bold: true, size: 11 }, TEAL);
  g.dim([D + uw, uTop], [D + uw, base], 16, { he: "עומק U", num: spec.uDepthMm ? fmt(spec.uDepthMm) : undefined, color: TEAL, bold: true, size: 11 }, TEAL);
  if (spec.frameWidthMm) {
    const [x, y] = g.P(lip / 2, lipDrop);
    g.labels.push({ x, y: y + 13 * g.fs, he: "שפה", num: fmt(spec.frameWidthMm), align: "center", color: NAVY, bold: true, size: 9.5 * g.fs });
  }
  return finishScene(g.polys, g.lines, g.labels, 8 * g.fs);
}

/**
 * Side cross-section of the bottom sill (סף תחתון): the top plate (width) with the lip, the inner leg, and the outer
 * leg with its bent foot (height) — as in the sketch. Sizes in mm.
 */
export function sillSectionScene(spec: BlindFrameSpec, fit: SectionFit = { w: 120, h: 120, font: 12 }): BlindScene {
  const w = spec.sillDepthMm || 55;
  const h = spec.sillHeightMm || 85;
  const k = clamp(Math.min(fit.w / (w + 18), fit.h / h), 0.2, 4);
  const g = sectionKit(k, fit.font / 12);
  const lip = Math.min(w * 0.25, 14);
  const foot = Math.min(h * 0.12, 12);
  g.thin([-26, h], [w + 34, h], "#cbd5e1");
  g.stroke([[lip, lip * 0.85], [0, lip * 0.85], [0, 0], [w, 0], [w, h - foot], [w + foot * 1.6, h]], NAVY);
  g.stroke([[lip + 3, lip * 0.6], [lip + 3, h]], NAVY);
  g.dim([0, 0], [w, 0], -16, { he: "רוחב", num: spec.sillDepthMm ? fmt(spec.sillDepthMm) : undefined, color: NAVY, bold: true }, NAVY);
  g.dim([w + foot * 1.6, 0], [w + foot * 1.6, h], 18, { he: "גובה", num: spec.sillHeightMm ? fmt(spec.sillHeightMm) : undefined, color: RUST, bold: true }, RUST);
  return finishScene(g.polys, g.lines, g.labels, 8 * g.fs);
}

// ------------------------------------------------------------------------------------------------ one frame, complete

/** Moves a drawing by (dx, dy). */
function moved(sc: BlindScene, dx: number, dy: number) {
  return {
    polys: sc.polys.map((p) => ({ ...p, pts: p.pts.map(([x, y]) => [x + dx, y + dy] as [number, number]) })),
    lines: sc.lines.map((l) => ({ ...l, x1: l.x1 + dx, y1: l.y1 + dy, x2: l.x2 + dx, y2: l.y2 + dy })),
    labels: sc.labels.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy })),
  };
}

/**
 * One blind frame as the supplier needs it: the front drawing, with the side view of its frame and U beside it, and
 * the side view of its bottom sill under it (when it has one) — each with this frame's own sizes (the order's, or
 * the frame's where they differ).
 */
export function blindProductScene(row: BlindFrameRow, spec: BlindFrameSpec, format: (cm: number) => string = fmt): BlindScene {
  const sp = effectiveSpec(row, spec);
  const front = blindFrontScene(row, sp, format);
  const sec = blindSectionScene(sp, { w: 105, h: 34, font: 9.5 });
  const own = profileOverrideText(row, spec) !== "";
  const parts = [moved(front, 0, 0)];
  const titles: SceneLabel[] = [];
  const title = (x: number, y: number, he: string) => titles.push({ x, y, he, align: "center", color: own ? "#7c3aed" : C.muted, size: 9, bold: true });
  // the frame and U, beside the drawing
  const sx = front.width + 8;
  const sy = Math.max(20, front.height * 0.42 - sec.height / 2);
  parts.push(moved(sec, sx, sy));
  title(sx + sec.width / 2, sy - 6, "חתך צד — משקוף ו-U");
  // the sill, under the drawing
  if (row.sill) {
    const sill = sillSectionScene(sp, { w: 52, h: 52, font: 9.5 });
    const x = Math.max(0, front.width / 2 - sill.width / 2);
    const y = front.height + 18;
    parts.push(moved(sill, x, y));
    title(front.width / 2, y - 6, "חתך סף תחתון");
  }
  return finishScene(
    parts.flatMap((p) => p.polys),
    parts.flatMap((p) => p.lines),
    [...parts.flatMap((p) => p.labels), ...titles],
    4
  );
}
