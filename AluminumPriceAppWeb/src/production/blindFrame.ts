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
  /** The frame's lip (שפה). */
  frameWidthMm: number;
  /** The frame's height, from its top plate to the wall line. */
  frameDepthMm: number;
  uWidthMm: number;
  uDepthMm: number;
  /** Distance from the frame's outer edge to the U channel (as in the section guide). */
  uGapMm: number;
  /** Bottom sill: height of the outer leg (with the bent foot). */
  sillHeightMm: number;
  /** Bottom sill: width of the top plate. */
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
 * One blind frame in 3D, as it is built: on each side the frame profile (משקוף) and the U channel in front of it,
 * joined by short spacers with the anchors; the top bar; the bottom sill (or an open bottom) and the shutter box.
 * Axes: x to the right along the width, y up, z into the wall. Painted back to front. Only the width and the height
 * are written here — the profile sizes are in the two cross-sections (blindSectionScene / sillSectionScene).
 */
export function blindFrameScene(row: BlindFrameRow, spec: BlindFrameSpec): BlindScene {
  const W = row.widthCm > 0 ? row.widthCm : 100;
  const H = row.heightCm > 0 ? row.heightCm : 120;
  const s = Math.min(150 / W, 165 / H);
  const Wd = Math.max(70, W * s);
  const Hd = Math.max(70, H * s);
  const prof = (mm: number, fallback: number) => clamp((mm || fallback) * 0.16, 5, 14);
  const a = prof(spec.frameWidthMm, 40); // frame face
  const fd = prof(spec.frameDepthMm, 40); // frame depth
  const uw = prof(spec.uWidthMm, 25);
  const ud = prof(spec.uDepthMm, 30);
  const gap = clamp((spec.uGapMm || 80) * 0.12, 5, 14);
  const sh = row.sill ? prof(spec.sillHeightMm, 85) * 0.7 : 0;
  const zf0 = ud + gap; // frame from here…
  const zt = zf0 + fd; // …to here (back)
  const sd = Math.max(zt, prof(spec.sillDepthMm, 55) * 1.6);
  const bh = row.box ? clamp((row.boxHeightCm || spec.boxHeightCm || 20) * s, 16, 42) : 0;
  const loose = row.connected ? 0 : 7; // the gap between loose pieces

  const CX = 0.82;
  const CY = 0.57;
  const raw = (x: number, y: number, z: number): [number, number] => [x + z * CX, -(y + z * CY)];
  const polys: ScenePoly[] = [];
  const lines: SceneLine[] = [];
  const labels: SceneLabel[] = [];

  const face = (pts: [number, number, number][], fill: string) => polys.push({ pts: pts.map(([x, y, z]) => raw(x, y, z)), fill, stroke: C.stroke, width: 0.7 });
  const cuboid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: string[]) => {
    if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
    face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], col[2]); // right
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col[1]); // top
    face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], col[0]); // front
  };
  const line = (p: [number, number, number], q: [number, number, number], color: string, width = 0.7, dash = false) => {
    const [x1, y1] = raw(...p);
    const [x2, y2] = raw(...q);
    lines.push({ x1, y1, x2, y2, color, width, dash });
  };
  const text = (p: [number, number, number], l: Omit<SceneLabel, "x" | "y">, dy = 0) => {
    const [x, y] = raw(...p);
    labels.push({ ...l, x, y: y + dy });
  };

  const base = sh; // the sides stand on the sill
  const vTop = Hd - a - loose; // sides end under the top bar
  const spacerYs = [0.2, 0.5, 0.8].map((f) => base + (Hd - base) * f);

  // bottom sill (or the open bottom of a 3-sided frame)
  if (row.sill) cuboid(0, Wd, 0, sh, 0, sd, C.sill);

  // anchors: flat straps out of the side into the wall (regular), or a rod through the side (through)
  const anchor = (side: "left" | "right", y: number) => {
    const out = side === "left" ? -1 : 1;
    const edge = side === "left" ? 0 : Wd;
    const inner = side === "left" ? a : Wd - a;
    if (row.anchor === "through") {
      const [x0, x1] = out < 0 ? [edge - 15, inner + 1.5] : [inner - 1.5, edge + 15];
      cuboid(x0, x1, y - 1, y + 1, zf0 + fd * 0.4, zf0 + fd * 0.6, C.anchor);
      const px = edge + out * 15;
      cuboid(Math.min(px, px + out * 2), Math.max(px, px + out * 2), y - 4, y + 4, zf0 + fd * 0.2, zf0 + fd * 0.8, C.anchor);
    } else {
      const [x0, x1] = out < 0 ? [edge - 12, edge] : [edge, edge + 12];
      cuboid(x0, x1, y - 2.2, y + 2.2, zf0 + fd * 0.45, zf0 + fd * 0.55, C.anchor);
    }
  };
  spacerYs.forEach((y) => anchor("left", y));

  // the frame: sides, then the top bar over them
  cuboid(0, a, base + loose, vTop, zf0, zt, C.frame);
  cuboid(Wd - a, Wd, base + loose, vTop, zf0, zt, C.frame);
  cuboid(0, Wd, Hd - a, Hd, zf0, zt, C.frame);
  if (!row.sill) line([a, 0, zf0], [Wd - a, 0, zf0], C.warn, 1.2, true);

  // spacers joining each U to the frame behind it
  for (const y of spacerYs) {
    cuboid(uw * 0.25, uw * 0.75, y - 1.5, y + 1.5, ud, zf0, C.frame);
    cuboid(Wd - uw * 0.75, Wd - uw * 0.25, y - 1.5, y + 1.5, ud, zf0, C.frame);
  }
  spacerYs.forEach((y) => anchor("right", y));

  // the U channels at the front, open towards the opening
  const uTop = row.box ? Hd : Hd - loose;
  const t = Math.max(1.2, uw * 0.18);
  const uChannel = (x0: number, x1: number, openRight: boolean) => {
    const y0 = base + loose;
    face([[x1, y0, 0], [x1, y0, ud], [x1, uTop, ud], [x1, uTop, 0]], C.u[2]);
    if (openRight) face([[x1, y0, t], [x1, y0, ud - t], [x1, uTop, ud - t], [x1, uTop, t]], "#0369a1"); // the groove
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

  // names of the parts (the sizes are in the cross-sections)
  text([-3, base + (Hd - base) * 0.66, 0], { he: "U", align: "right", color: "#0369a1", bold: true, size: 11 }, 4);
  text([Wd + (row.anchor === "through" ? 20 : 14), base + (Hd - base) * 0.65, zt], { he: "משקוף", align: "left", color: C.stroke, bold: true, size: 10 }, 4);
  if (row.box) text([Wd / 2, Hd + bh / 2, -2], { he: "ארגז", num: row.boxHeightCm > 0 ? fmt(row.boxHeightCm) : undefined, align: "center", color: "#047857", bold: true, size: 11 }, 4);
  if (row.sill) text([Wd, sh / 2, sd], { he: "סף", align: "left", color: C.warn, bold: true, size: 10 }, 4);
  else text([Wd / 2 - zf0 * CX * 0.5, 0, zf0], { he: "ללא סף", align: "center", color: C.warn, bold: true, size: 10.5 }, -5);
  if (!row.connected) text([Wd / 2, Hd, zt], { he: "לא מחובר — חלקים נפרדים", align: "center", color: C.warn, bold: true, size: 9.5 }, row.box ? -bh - 6 : -6);

  // width (front, below) and height (left)
  const yDim = -9;
  line([0, yDim, 0], [Wd, yDim, 0], C.dim, 0.8);
  line([0, yDim - 3, 0], [0, yDim + 3, 0], C.dim, 0.8);
  line([Wd, yDim - 3, 0], [Wd, yDim + 3, 0], C.dim, 0.8);
  text([Wd / 2, yDim, 0], { num: fmt(W), align: "center", color: C.ink, bold: true, size: 12 }, 13);
  const xDim = row.anchor === "through" ? -24 : -18;
  line([xDim, 0, 0], [xDim, Hd, 0], C.dim, 0.8);
  line([xDim - 3, 0, 0], [xDim + 3, 0, 0], C.dim, 0.8);
  line([xDim - 3, Hd, 0], [xDim + 3, Hd, 0], C.dim, 0.8);
  text([xDim, Hd / 2, 0], { num: fmt(H), align: "right", color: C.ink, bold: true, size: 12 }, 4);

  return finishScene(polys, lines, labels);
}

// ------------------------------------------------------------------------------------------------ cross-sections

/** Lines, arrows and labels of a 2D cross-section (mm, y down) at scale k. */
function sectionKit(k: number) {
  const polys: ScenePoly[] = [];
  const lines: SceneLine[] = [];
  const labels: SceneLabel[] = [];
  const P = (x: number, y: number): [number, number] => [x * k, y * k];
  const stroke = (pts: [number, number][], color: string, width = 3.2) => {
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
    const L = 5;
    const Wd = 2.6;
    const n = Math.hypot(dx, dy) || 1;
    const ux = dx / n;
    const uy = dy / n;
    polys.push({ pts: [[x, y], [x - ux * L - uy * Wd, y - uy * L + ux * Wd], [x - ux * L + uy * Wd, y - uy * L - ux * Wd]], fill: color, stroke: color, width: 0.4 });
  };
  /** A dimension between two points, offset sideways in display units, with its label. */
  const dim = (a: [number, number], b: [number, number], off: number, label: Omit<SceneLabel, "x" | "y" | "align" | "size"> & { size?: number }, color: string) => {
    const [ax, ay] = P(...a);
    const [bx, by] = P(...b);
    const horiz = Math.abs(by - ay) < Math.abs(bx - ax);
    const [oxa, oya, oxb, oyb] = horiz ? [ax, ay + off, bx, by + off] : [ax + off, ay, bx + off, by];
    lines.push({ x1: ax, y1: ay, x2: oxa + (horiz ? 0 : Math.sign(off) * 3), y2: oya + (horiz ? Math.sign(off) * 3 : 0), color, width: 0.5 });
    lines.push({ x1: bx, y1: by, x2: oxb + (horiz ? 0 : Math.sign(off) * 3), y2: oyb + (horiz ? Math.sign(off) * 3 : 0), color, width: 0.5 });
    lines.push({ x1: oxa, y1: oya, x2: oxb, y2: oyb, color, width: 0.8 });
    arrowHead(oxa, oya, oxa - oxb, oya - oyb, color);
    arrowHead(oxb, oyb, oxb - oxa, oyb - oya, color);
    const size = label.size ?? 12;
    if (horiz) labels.push({ ...label, size, x: (oxa + oxb) / 2, y: off < 0 ? oya - 5 : oya + size + 3, align: "center", color: label.color });
    else labels.push({ ...label, size, x: off > 0 ? oxa + 6 : oxa - 6, y: (oya + oyb) / 2 + size / 3, align: off > 0 ? "left" : "right", color: label.color });
  };
  return { polys, lines, labels, P, stroke, thin, dim };
}

const NAVY = "#12304b";
const TEAL = "#0f766e";
const RUST = "#b45309";

/**
 * Side cross-section of a blind frame side: the frame profile with its lip (משקוף), and the U channel joined to it —
 * like the section guide: the distance from the frame's outer edge to the U, the U's width and depth, and (when given)
 * the frame's height and lip. Sizes in mm; a size that is not given is drawn at a typical size without a number.
 */
export function blindSectionScene(spec: BlindFrameSpec): BlindScene {
  const D = spec.uGapMm || 80; // frame edge → U
  const uw = spec.uWidthMm || 25;
  const ud = spec.uDepthMm || 30;
  const legH = Math.max(ud + 4, spec.frameDepthMm || ud + 8); // top plate → wall line
  const lip = Math.min(spec.frameWidthMm || 15, D * 0.35); // drawn size (the label keeps the real number)
  const total = D + uw;
  const k = clamp(Math.min(230 / total, 95 / legH), 0.8, 4);
  const g = sectionKit(k);
  const base = legH;
  const lipDrop = Math.min(lip, legH * 0.35);
  // wall line
  g.thin([-12, base], [total + 14, base], "#cbd5e1");
  // frame: lip, top plate up to the U, inner leg down to the wall line
  g.stroke([[lip, lipDrop], [0, lipDrop], [0, 0], [D, 0]], NAVY);
  g.stroke([[lip + 2, lipDrop - 2], [lip + 2, base]], NAVY);
  // U channel
  const uTop = base - ud;
  g.stroke([[D, 0], [D, uTop]], NAVY);
  g.stroke([[D, uTop], [D, base], [D + uw, base], [D + uw, uTop]], TEAL);
  // sizes
  g.dim([0, 0], [D, 0], -16, { he: "מרחק", num: spec.uGapMm ? fmt(spec.uGapMm) : undefined, color: NAVY, bold: true }, NAVY);
  g.dim([D, base], [D + uw, base], 16, { he: "רוחב U", num: spec.uWidthMm ? fmt(spec.uWidthMm) : undefined, color: TEAL, bold: true, size: 11 }, TEAL);
  g.dim([D + uw, uTop], [D + uw, base], 16, { he: "עומק U", num: spec.uDepthMm ? fmt(spec.uDepthMm) : undefined, color: TEAL, bold: true, size: 11 }, TEAL);
  if (spec.frameDepthMm) g.dim([0, 0], [0, base], -18, { he: "גובה", num: fmt(spec.frameDepthMm), color: NAVY, bold: true, size: 11 }, NAVY);
  if (spec.frameWidthMm) {
    const [x, y] = g.P(lip / 2, lipDrop);
    g.labels.push({ x, y: y + 13, he: "שפה", num: fmt(spec.frameWidthMm), align: "center", color: NAVY, bold: true, size: 9.5 });
  }
  return finishScene(g.polys, g.lines, g.labels, 8);
}

/**
 * Side cross-section of the bottom sill (סף תחתון): the top plate (width) with the lip, the inner leg, and the outer
 * leg with its bent foot (height) — as in the sketch. Sizes in mm.
 */
export function sillSectionScene(spec: BlindFrameSpec): BlindScene {
  const w = spec.sillDepthMm || 55;
  const h = spec.sillHeightMm || 85;
  const k = clamp(Math.min(120 / (w + 18), 120 / h), 0.6, 4);
  const g = sectionKit(k);
  const lip = Math.min(w * 0.25, 14);
  const foot = Math.min(h * 0.12, 12);
  g.thin([-26, h], [w + 34, h], "#cbd5e1");
  g.stroke([[lip, lip * 0.85], [0, lip * 0.85], [0, 0], [w, 0], [w, h - foot], [w + foot * 1.6, h]], NAVY);
  g.stroke([[lip + 3, lip * 0.6], [lip + 3, h]], NAVY);
  g.dim([0, 0], [w, 0], -16, { he: "רוחב", num: spec.sillDepthMm ? fmt(spec.sillDepthMm) : undefined, color: NAVY, bold: true }, NAVY);
  g.dim([w + foot * 1.6, 0], [w + foot * 1.6, h], 18, { he: "גובה", num: spec.sillHeightMm ? fmt(spec.sillHeightMm) : undefined, color: RUST, bold: true }, RUST);
  return finishScene(g.polys, g.lines, g.labels, 8);
}
