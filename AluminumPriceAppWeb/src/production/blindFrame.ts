// משקופי עיוור — the blind frames ordered with the pre-frames (same page, same supplier, same PDF). Each blind frame
// is an opening width × height with four choices: assembled at the corners or loose pieces (מחובר / לא מחובר), with or
// without a bottom sill (סף תחתון), with or without a shutter box (ארגז), and through anchors or regular anchors.
// The profile sizes are the same along an order, so they are typed once (BlindFrameSpec): the frame profile
// (משקוף), the U channel on the sides, the distance between the two, and the bottom sill.
//
// blindFrameScene() draws one blind frame in 3D (an oblique projection, y down) as plain polygons and labels, so the
// page (SVG) and the PDF draw exactly the same picture. The drawing is schematic: the opening keeps its proportions
// and the profiles are enlarged so the U, the distance and the sill can be seen; every label shows the real size.

export type BlindAnchor = "through" | "regular";

export type BlindFrameRow = {
  id: string;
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
  /** Shutter box height in cm (when `box`). */
  boxHeightCm: number;
  anchor: BlindAnchor;
  note: string;
};

/** Sizes that are the same for the whole order (typed once). Profile sizes in mm; 0 = not given. */
export type BlindFrameSpec = {
  frameWidthMm: number;
  frameDepthMm: number;
  uWidthMm: number;
  uDepthMm: number;
  /** Distance between the frame and the U channel. */
  uGapMm: number;
  sillHeightMm: number;
  sillDepthMm: number;
  /** Shutter box height for new blind frames, in cm. */
  boxHeightCm: number;
};

export const ANCHOR_LABELS: Record<BlindAnchor, string> = { through: "עוגן עובר", regular: "עוגן רגיל" };

export function emptyBlindSpec(): BlindFrameSpec {
  return { frameWidthMm: 0, frameDepthMm: 0, uWidthMm: 0, uDepthMm: 0, uGapMm: 0, sillHeightMm: 0, sillDepthMm: 0, boxHeightCm: 0 };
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
    boxHeightCm: 0,
    anchor: "regular",
    note: "",
    ...patch,
  };
}

/** The four choices in words, for chips, tables and the message. */
export function blindOptionLabels(r: Pick<BlindFrameRow, "connected" | "sill" | "box" | "boxHeightCm" | "anchor">): string[] {
  return [
    r.connected ? "מחובר" : "לא מחובר",
    r.sill ? "עם סף תחתון" : "בלי סף תחתון",
    r.box ? `עם ארגז${r.boxHeightCm > 0 ? ` ${fmt(r.boxHeightCm)}` : ""}` : "בלי ארגז",
    ANCHOR_LABELS[r.anchor],
  ];
}

const fmt = (v: number) => (Math.round(v * 10) / 10).toString();

/** Running metres of one row: the frame (two sides, the top, and the sill when there is one). */
export function blindFrameMeters(r: BlindFrameRow): number {
  return ((2 * r.heightCm + r.widthCm + (r.sill ? r.widthCm : 0)) / 100) * r.qty;
}

/** Running metres of the U channels (one on each side). */
export function blindUMeters(r: BlindFrameRow): number {
  return ((2 * r.heightCm) / 100) * r.qty;
}

export const isBlindRowComplete = (r: BlindFrameRow) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0;

export function blindTotals(rows: BlindFrameRow[], pricePerM: number): { pieces: number; meters: number; uMeters: number; cost: number } {
  const valid = rows.filter(isBlindRowComplete);
  const meters = valid.reduce((s, r) => s + blindFrameMeters(r), 0);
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
    frameDepthMm: n(r.frameDepthMm),
    uWidthMm: n(r.uWidthMm),
    uDepthMm: n(r.uDepthMm),
    uGapMm: n(r.uGapMm),
    sillHeightMm: n(r.sillHeightMm),
    sillDepthMm: n(r.sillDepthMm),
    boxHeightCm: n(r.boxHeightCm),
  };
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
            reference: s(x.reference),
            location: s(x.location),
            widthCm: n(x.widthCm),
            heightCm: n(x.heightCm),
            qty: n(x.qty, 1),
            connected: x.connected !== false,
            sill: x.sill !== false,
            box: x.box === true,
            boxHeightCm: n(x.boxHeightCm),
            anchor: (x.anchor === "through" ? "through" : "regular") as BlindAnchor,
            note: s(x.note),
          },
        ]
      : []
  );
}

// ------------------------------------------------------------------------------------------------ 3D drawing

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

/**
 * One blind frame in 3D. Axes: x to the right along the width, y up, z into the wall (the U channels at the front,
 * the frame behind them). Painted back to front.
 */
export function blindFrameScene(row: BlindFrameRow, spec: BlindFrameSpec): BlindScene {
  const W = row.widthCm > 0 ? row.widthCm : 100;
  const H = row.heightCm > 0 ? row.heightCm : 120;
  const s = Math.min(150 / W, 165 / H);
  const Wd = Math.max(70, W * s);
  const Hd = Math.max(70, H * s);
  const prof = (mm: number, fallback: number) => clamp((mm || fallback) * 0.16, 5, 14);
  const a = prof(spec.frameWidthMm, 50); // frame face
  const fd = prof(spec.frameDepthMm, 40); // frame depth
  const uw = prof(spec.uWidthMm, 30);
  const ud = prof(spec.uDepthMm, 30);
  const gap = clamp((spec.uGapMm || 20) * 0.16, 3, 14);
  const sh = row.sill ? prof(spec.sillHeightMm, 30) : 0;
  const zf0 = ud + gap; // frame from here…
  const zt = zf0 + fd; // …to here (back)
  const sd = Math.max(zt, prof(spec.sillDepthMm, 60) * 1.4);
  const bh = row.box ? clamp((row.boxHeightCm || spec.boxHeightCm || 20) * s, 16, 42) : 0;
  const loose = row.connected ? 0 : 7; // the gap between loose pieces

  const CX = 0.82;
  const CY = 0.57;
  const raw = (x: number, y: number, z: number): [number, number] => [x + z * CX, -(y + z * CY)];

  type Item = { kind: "poly"; p: ScenePoly } | { kind: "line"; l: SceneLine };
  const items: Item[] = [];
  const lbl: (SceneLabel & { raw: true })[] = [];
  const leaders: { to: [number, number]; he: string; num?: string; color: string }[] = [];

  const face = (pts: [number, number, number][], fill: string, dash = false) =>
    items.push({ kind: "poly", p: { pts: pts.map(([x, y, z]) => raw(x, y, z)), fill, stroke: C.stroke, width: 0.7, dash } });
  const cuboid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: string[]) => {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], col[2]); // right
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col[1]); // top
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], col[0]); // front
  };
  const line = (p: [number, number, number], q: [number, number, number], color: string, width = 0.7, dash = false) => {
    const [x1, y1] = raw(...p);
    const [x2, y2] = raw(...q);
    items.push({ kind: "line", l: { x1, y1, x2, y2, color, width, dash } });
  };

  const base = sh; // the frame sides stand on the sill
  const vTop = Hd - a - loose; // sides end under the top bar
  const anchorYs = [0.22, 0.5, 0.78].map((f) => base + (Hd - base) * f);

  // bottom sill (or the open bottom of a 3-sided frame)
  if (row.sill) cuboid(0, Wd, 0, sh, 0, sd, C.sill);

  // anchors on the left: behind the left side
  const anchor = (side: "left" | "right", y: number) => {
    if (row.anchor === "through") {
      // a rod through the frame side, out into the wall, with a plate at its end
      if (side === "left") {
        cuboid(-15, a + 1.5, y - 1, y + 1, zf0 + fd * 0.4, zf0 + fd * 0.6, C.anchor);
        cuboid(-17, -15, y - 4, y + 4, zf0 + fd * 0.2, zf0 + fd * 0.8, C.anchor);
      } else {
        cuboid(Wd - a - 1.5, Wd + 15, y - 1, y + 1, zf0 + fd * 0.4, zf0 + fd * 0.6, C.anchor);
        cuboid(Wd + 15, Wd + 17, y - 4, y + 4, zf0 + fd * 0.2, zf0 + fd * 0.8, C.anchor);
      }
    } else {
      // a short strap fixed on the outside of the side, bent into the wall
      if (side === "left") {
        cuboid(-7, 0, y - 1.5, y + 1.5, zf0 + fd * 0.3, zf0 + fd * 0.7, C.anchor);
        cuboid(-8.5, -7, y - 1.5, y + 1.5, zf0 + fd * 0.3, zt + 5, C.anchor);
      } else {
        cuboid(Wd, Wd + 7, y - 1.5, y + 1.5, zf0 + fd * 0.3, zf0 + fd * 0.7, C.anchor);
        cuboid(Wd + 7, Wd + 8.5, y - 1.5, y + 1.5, zf0 + fd * 0.3, zt + 5, C.anchor);
      }
    }
  };
  anchorYs.forEach((y) => anchor("left", y));

  // the frame: sides, then the top bar over them
  cuboid(0, a, base + loose, vTop, zf0, zt, C.frame);
  cuboid(Wd - a, Wd, base + loose, vTop, zf0, zt, C.frame);
  cuboid(0, Wd, Hd - a, Hd, zf0, zt, C.frame);
  if (!row.sill) line([a, 0, zf0], [Wd - a, 0, zf0], C.warn, 1.2, true);

  anchorYs.forEach((y) => anchor("right", y));

  // the U channels at the front, open towards the opening
  const uTop = row.box ? Hd : Hd - loose;
  const t = Math.max(1.2, uw * 0.18);
  const uChannel = (x0: number, x1: number, openRight: boolean) => {
    const y0 = base + loose;
    face([[x1, y0, 0], [x1, y0, ud], [x1, uTop, ud], [x1, uTop, 0]], C.u[2]);
    if (openRight) face([[x1, y0, t], [x1, y0, ud - t], [x1, uTop, ud - t], [x1, uTop, t]], "#0369a1"); // the groove
    // top end: the U cross-section
    const cap: [number, number][] = openRight
      ? [[x0, 0], [x1, 0], [x1, t], [x0 + t, t], [x0 + t, ud - t], [x1, ud - t], [x1, ud], [x0, ud]]
      : [[x0, 0], [x1, 0], [x1, ud], [x0, ud], [x0, ud - t], [x1 - t, ud - t], [x1 - t, t], [x0, t]];
    face(cap.map(([x, z]) => [x, uTop, z] as [number, number, number]), C.u[1]);
    face([[x0, y0, 0], [x1, y0, 0], [x1, uTop, 0], [x0, uTop, 0]], C.u[0]);
  };
  uChannel(0, uw, true);
  uChannel(Wd - uw, Wd, false);

  // shutter box on top, over the whole depth
  if (row.box) cuboid(-2, Wd + 2, Hd, Hd + bh, -2, zt + 3, C.box);

  // ---------------------------------------------------------------- sizes and names
  // width (front, below) and height (left)
  const yDim = -9;
  line([0, yDim, 0], [Wd, yDim, 0], C.dim, 0.7);
  line([0, yDim - 3, 0], [0, yDim + 3, 0], C.dim, 0.7);
  line([Wd, yDim - 3, 0], [Wd, yDim + 3, 0], C.dim, 0.7);
  {
    const [x, y] = raw(Wd / 2, yDim, 0);
    lbl.push({ raw: true, x, y: y + 11, num: fmt(W), align: "center", color: C.ink, bold: true, size: 12 });
  }
  const xDim = row.anchor === "through" ? -24 : -15;
  line([xDim, 0, 0], [xDim, Hd, 0], C.dim, 0.7);
  line([xDim - 3, 0, 0], [xDim + 3, 0, 0], C.dim, 0.7);
  line([xDim - 3, Hd, 0], [xDim + 3, Hd, 0], C.dim, 0.7);
  {
    const [x, y] = raw(xDim, Hd / 2, 0);
    lbl.push({ raw: true, x: x - 4, y: y + 3, num: fmt(H), align: "right", color: C.ink, bold: true, size: 12 });
  }
  if (row.box) {
    const [x, y] = raw(Wd / 2, Hd + bh / 2, -2);
    lbl.push({ raw: true, x, y: y + 4, he: "ארגז", num: row.boxHeightCm > 0 ? fmt(row.boxHeightCm) : undefined, align: "center", color: "#047857", bold: true, size: 11 });
  }
  if (!row.sill) {
    const [x, y] = raw(Wd / 2, 0, zf0);
    lbl.push({ raw: true, x, y: y - 4, he: "ללא סף", align: "center", color: C.warn, bold: true, size: 10.5 });
  }

  // leaders to a label column on the right
  const mm = (a1: number, b1: number) => (a1 > 0 || b1 > 0 ? mmPair(a1, b1) : undefined);
  leaders.push({ to: raw(Wd - uw / 2, uTop, ud / 2), he: "U", num: mm(spec.uWidthMm, spec.uDepthMm), color: "#0369a1" });
  leaders.push({ to: raw(Wd, Hd * 0.62, ud + gap / 2), he: "מרחק", num: spec.uGapMm > 0 ? fmt(spec.uGapMm) : undefined, color: C.dim });
  leaders.push({ to: raw(Wd, Hd * 0.4, zf0 + fd / 2), he: "משקוף", num: mm(spec.frameWidthMm, spec.frameDepthMm), color: C.stroke });
  if (row.sill) leaders.push({ to: raw(Wd, sh / 2, sd * 0.7), he: "סף תחתון", num: mm(spec.sillHeightMm, spec.sillDepthMm), color: C.warn });
  leaders.push({ to: raw(Wd + (row.anchor === "through" ? 16 : 8), anchorYs[0], zf0 + fd / 2), he: ANCHOR_LABELS[row.anchor], color: "#c2410c" });
  if (!row.connected) leaders.push({ to: raw(Wd - a / 2, Hd - a - loose / 2, zf0), he: "לא מחובר", color: C.warn });

  // bounding box of the drawing
  const xs: number[] = [];
  const ys: number[] = [];
  for (const it of items) {
    if (it.kind === "poly") it.p.pts.forEach(([x, y]) => (xs.push(x), ys.push(y)));
    else xs.push(it.l.x1, it.l.x2), ys.push(it.l.y1, it.l.y2);
  }
  for (const l of lbl) xs.push(l.x - (l.align === "right" ? 30 : 0)), ys.push(l.y);
  const minX = Math.min(...xs) - 6;
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys) - 8;
  const maxY = Math.max(...ys) + 6;
  const colX = maxX + 26; // label column
  const LABEL_W = 112;

  // labels in the column, in the order of their targets, never overlapping
  const sorted = [...leaders].sort((p, q) => p.to[1] - q.to[1]);
  const step = 17;
  const total = (sorted.length - 1) * step;
  const mid = (minY + maxY) / 2;
  let y = Math.max(minY + 8, Math.min(sorted[0]?.to[1] ?? mid, mid - total / 2));
  const placed = sorted.map((l) => {
    const ly = Math.max(y, l.to[1] - 30);
    y = ly + step;
    return { ...l, ly };
  });
  const overflow = placed.length ? placed[placed.length - 1].ly - (maxY - 4) : 0;
  if (overflow > 0) placed.forEach((p) => (p.ly -= overflow));

  const ox = -minX;
  const oy = -Math.min(minY, (placed[0]?.ly ?? minY) - 10);
  const sx = (x: number) => x + ox;
  const sy = (yy: number) => yy + oy;

  const polys: ScenePoly[] = [];
  const lines: SceneLine[] = [];
  for (const it of items) {
    if (it.kind === "poly") polys.push({ ...it.p, pts: it.p.pts.map(([x, yy]) => [sx(x), sy(yy)]) });
    else lines.push({ ...it.l, x1: sx(it.l.x1), y1: sy(it.l.y1), x2: sx(it.l.x2), y2: sy(it.l.y2) });
  }
  const labels: SceneLabel[] = lbl.map(({ raw: _r, ...l }) => ({ ...l, x: sx(l.x), y: sy(l.y) }));
  for (const p of placed) {
    lines.push({ x1: sx(p.to[0]), y1: sy(p.to[1]), x2: sx(colX - 4), y2: sy(p.ly - 3), color: "#94a3b8", width: 0.6 });
    polys.push({ pts: [[sx(p.to[0]) - 1.6, sy(p.to[1]) - 1.6], [sx(p.to[0]) + 1.6, sy(p.to[1]) - 1.6], [sx(p.to[0]) + 1.6, sy(p.to[1]) + 1.6], [sx(p.to[0]) - 1.6, sy(p.to[1]) + 1.6]], fill: p.color, stroke: p.color, width: 0.5 });
    labels.push({ x: sx(colX), y: sy(p.ly), he: p.he, num: p.num, align: "left", color: p.color, bold: true, size: 11 });
  }
  const height = Math.max(maxY, (placed[placed.length - 1]?.ly ?? 0) + 6) + oy;
  return { width: colX + LABEL_W + ox, height, polys, lines, labels };
}
