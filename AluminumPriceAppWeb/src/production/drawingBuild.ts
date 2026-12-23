// Builds a window's profile pieces, glass units and glazing beads from its drawing (בנייה לפי השרטוט).
//
// The drawing of a quotation line (LineItem.configuration.layout) divides the frame into panels with mullions and
// transoms (frame splits), every panel is a fixed light or an opening sash, and a panel's glass can be divided again
// with glazing bars (glass splits). This module walks that layout with the series' construction rules
// (divisionRules.ts) and returns a TemplateDef whose lengths are already worked out in mm. The cost engine uses it in
// place of the catalog template, so the cutting list, the glass order, the hardware (glass perimeter, sashes) and the
// cost all follow the drawing — every division the user draws is cut, glazed and priced.
//
// Parts of the line's template that the drawing does not describe (frame, trims, shutter box…) are kept as they are.

import type { LineItem } from "../types";
import { layoutGeometry, type CmRect } from "../rfq/layout";
import type { PanelOperation } from "../rfq/types";
import type { ShapeCode } from "./data/klilCutSheets";
import type { EffectiveCatalog } from "./catalog";
import { computeFormula } from "./formula";
import { axisOf, endCode, normMakat, resolveTemplateCuts } from "./cutShapes";
import type { DivisionRules, EdgeKind } from "./divisionRules";
import type { ProfileDef, TemplateDef, TemplateGlass, TemplatePart } from "./types";

export type BuildIssue = { level: "error" | "warn" | "info"; text: string };

export type DrawingBuild = {
  template: TemplateDef;
  issues: BuildIssue[];
  /** Mullions / transoms between panels. */
  mullions: number;
  /** Glazing bars inside panels. */
  bars: number;
  fixedLights: number;
  sashes: number;
};

export type DrawingBuildResult = { ok: true; build: DrawingBuild } | { ok: false; reason: string };

const SASH_OPS: PanelOperation[] = ["casement", "tilt_turn", "top_hung"];
const EPS = 0.05; // cm
const r1 = (n: number) => Math.round(n * 10) / 10;
const fmt = (n: number) => String(r1(n));

/** Parts the drawing rebuilds (everything else of the template is kept). */
const REBUILT = /כנף|חציץ|עמוד|קורה|סרגל|אף\s*מים|הגבהת\s*מים|זיגוג|מפגש|נושק/;

type Side = "left" | "right" | "top" | "bottom";
type Edges = Record<Side, EdgeKind>;
type MmRect = { x: number; y: number; w: number; h: number };

const toMm = (r: CmRect): MmRect => ({ x: r.x * 10, y: r.y * 10, w: r.w * 10, h: r.h * 10 });

function splitShape(shape: ShapeCode): { left: string; right: string } {
  const [left, right] = shape.split("|");
  return { left, right };
}

export function hasDivisions(item: Pick<LineItem, "configuration">): boolean {
  const root = item.configuration?.layout;
  if (!root) return false;
  if (root.kind === "frameSplit") return true;
  return root.kind === "panel" && root.glazing.kind === "glassSplit";
}

export function buildFromDrawing(args: {
  item: Pick<LineItem, "id" | "configuration">;
  series: string;
  rules: DivisionRules;
  template?: TemplateDef;
  catalog: EffectiveCatalog;
  widthMm: number;
  heightMm: number;
  /** Total glass thickness of the line (chooses the glazing beads). */
  glassMm: number;
}): DrawingBuildResult {
  const { item, series, rules, template, catalog, widthMm, heightMm, glassMm } = args;
  const cfg = item.configuration;
  if (!cfg) return { ok: false, reason: "לפריט אין שרטוט" };
  if (!(widthMm > 0 && heightMm > 0)) return { ok: false, reason: "חסרים רוחב/גובה" };

  const geo = layoutGeometry(cfg.layout, widthMm / 10, heightMm / 10);
  const ops = new Set(geo.panels.map((p) => p.node.operation));
  for (const op of ops) {
    if (op === "sliding") return { ok: false, reason: "כנף הזזה — נבנית לפי התבנית (חלוקות בתוך כנף הזזה עדיין לא נבנות מהשרטוט)" };
    if (op === "hinged") return { ok: false, reason: "דלת — נבנית לפי התבנית" };
  }
  if (geo.panels.some((p) => SASH_OPS.includes(p.node.operation)) && !rules.sash) return { ok: false, reason: `אין כללי כנף לסדרה ${series}` };
  if (geo.panels.some((p) => p.node.operation === "fixed") && !(rules.fixedGlass && rules.fixedBead))
    return { ok: false, reason: `אין כללי קבוע (זכוכית וסרגלים) לסדרה ${series}` };
  if (geo.dividers.some((d) => d.level === "frame") && !rules.mullion) return { ok: false, reason: `אין כללי חציץ לסדרה ${series}` };
  if (geo.dividers.some((d) => d.level === "glass") && !(rules.bar && rules.barGlass)) return { ok: false, reason: `אין כללי חציץ זיגוג לסדרה ${series}` };

  // Two sashes side by side with nothing between them meet on a meeting profile (נושק), not on a mullion: the
  // template of that window says which. Without a mullion in the template the drawing is left to the template.
  if (rules.mullion) {
    const sashPanels = geo.panels.filter((p) => SASH_OPS.includes(p.node.operation));
    const meets = geo.dividers.some((d) => {
      if (d.level !== "frame") return false;
      const v = d.orientation === "vertical";
      const touching = geo.panels.filter((p) => {
        const r = p.rect;
        const lo = v ? r.y : r.x;
        const hi = v ? r.y + r.h : r.x + r.w;
        const edgeA = v ? r.x : r.y;
        const edgeB = v ? r.x + r.w : r.y + r.h;
        return (Math.abs(edgeA - d.pos) < EPS || Math.abs(edgeB - d.pos) < EPS) && hi > d.start + EPS && lo < d.end - EPS;
      });
      return touching.length >= 2 && touching.every((p) => sashPanels.includes(p));
    });
    const templateHasMullion = template?.parts.some((p) => normMakat(catalog.profiles.get(p.profileId)?.makat ?? "") === normMakat(rules.mullion!.makat));
    if (meets && !templateHasMullion)
      return { ok: false, reason: "כנפיים צמודות ללא חציץ ביניהן (נושק) — נבנה לפי התבנית; אם יש חציץ בין הכנפיים יש לבחור תבנית עם חציץ" };
  }

  const issues: BuildIssue[] = [];
  const parts: TemplatePart[] = [];
  const glass: TemplateGlass[] = [];
  const unverified = new Set<string>();
  const use = (v: { verified: boolean; source: string }, what: string) => {
    if (!v.verified) unverified.add(`${what} (${v.source})`);
  };

  const profileByMakat = (makat: string): ProfileDef | undefined => {
    const key = normMakat(makat);
    let fallback: ProfileDef | undefined;
    for (const p of catalog.profiles.values()) {
      if (normMakat(p.makat) !== key) continue;
      if (p.series === series) return p;
      fallback ??= p;
    }
    return fallback;
  };
  const addPart = (makat: string, label: string, lengthMm: number, qty: number, axis: "L" | "H" | "", shape: ShapeCode, why: string, source: string) => {
    const profile = profileByMakat(makat);
    if (!profile) {
      issues.push({ level: "error", text: `פרופיל ${makat} (${label}) לא נמצא בקטלוג — לא נכלל` });
      return;
    }
    if (!(lengthMm > 0)) {
      issues.push({ level: "error", text: `${makat} ${label}: אורך לא חיובי (${fmt(lengthMm)}) — בדקו את מידות השרטוט` });
      return;
    }
    const { left, right } = splitShape(shape);
    parts.push({
      profileId: profile.id,
      label,
      eq: fmt(lengthMm),
      qty,
      cut: { left, right, axis, note: why, source },
    });
  };

  // ----- template parts the drawing does not describe (frame, trims, shutter box…) -----
  const vars = { L: widthMm, H: heightMm };
  let frameMakat: string | undefined;
  // Profiles the drawing cuts itself: the rule's mullion, bar, sash, beads and sash extras, and anything named so.
  const rebuiltMakats = new Set(
    [
      rules.mullion?.makat,
      rules.bar?.makat,
      rules.sash?.makat,
      rules.sash?.bead?.makat,
      ...(rules.sash?.bead?.byThickness?.map((b) => b.makat) ?? []),
      ...(rules.sash?.extras.map((x) => x.makat) ?? []),
      ...(rules.fixedBead?.byThickness.flatMap((b) => b.makats) ?? []),
    ]
      .filter((m): m is string => Boolean(m))
      .map(normMakat),
  );
  const replaced = new Set<string>();
  if (template) {
    // The kept parts keep the cut shape the template resolves to on its own catalog page.
    const templateCuts = resolveTemplateCuts(template, (id) => catalog.profiles.get(id));
    for (const [pi, part] of template.parts.entries()) {
      const profile = catalog.profiles.get(part.profileId);
      const text = `${part.label} ${profile?.name ?? ""}`;
      // A profile that is both frame and sash ("משקוף/כנף", 4400): a full-length piece (L or H and more) is the frame.
      const full = computeFormula(part.eq, vars).value;
      const isFrame = /משקוף/.test(text) && (!/כנף/.test(text) || (full != null && full >= Math.min(widthMm, heightMm) - 1 && (full >= (axisOf(part.eq) === "H" ? heightMm : widthMm) - 1)));
      if (/רשת/.test(text) && !rebuiltMakats.has(normMakat(profile?.makat ?? ""))) {
        // Screen sashes follow the opening sashes; the drawing does not size them yet.
        issues.push({ level: "warn", text: `${profile?.makat ?? ""} ${part.label || profile?.name || ""}: רשת אינה נבנית מהשרטוט — לא נכללה, יש להוסיף לפי מידות הכנף` });
        continue;
      }
      if ((rebuiltMakats.has(normMakat(profile?.makat ?? "")) || REBUILT.test(text)) && !isFrame) {
        replaced.add(`${profile?.makat ?? "?"} ${part.label || profile?.name || ""}`.trim());
        continue;
      }
      if (isFrame) frameMakat ??= profile?.makat;
      const v = computeFormula(part.eq, vars);
      if (v.value == null) {
        // "+" parts (lock rods…) stay as they are; parts that need sub-sizes of a different layout are left out.
        if (/^\s*[+*]\s*$/.test(part.eq)) parts.push(part);
        else issues.push({ level: "warn", text: `${profile?.makat ?? ""} ${part.label || profile?.name || ""}: הנוסחה ${part.eq} שייכת לחלוקה של התבנית — הושמט, נבנה לפי השרטוט` });
        continue;
      }
      const c = templateCuts[pi];
      const fromCatalog = !part.cut && c?.shape && (c.status === "catalog" || c.status === "catalog_profile") && c.source;
      parts.push({
        ...part,
        eq: fmt(v.value),
        cut: fromCatalog
          ? { left: endCode(c.shape!.left), right: endCode(c.shape!.right), axis: c.axis, note: `${part.eq} = ${fmt(v.value)}`, source: c.source!.replace(/^קליל\s+/, "") }
          : part.cut ?? (c?.axis ? { axis: c.axis } : undefined),
      });
    }
  } else if (rules.frame) {
    use(rules.frame, "משקוף");
    frameMakat = rules.frame.makat;
    addPart(rules.frame.makat, "משקוף – רוחב", widthMm, 2, "L", rules.frame.shape, `L = ${widthMm}`, rules.frame.source);
    addPart(rules.frame.makat, "משקוף – גובה", heightMm, 2, "H", rules.frame.shape, `H = ${heightMm}`, rules.frame.source);
  } else {
    return { ok: false, reason: "אין תבנית ואין משקוף בכללי הסדרה" };
  }
  if (replaced.size) issues.push({ level: "info", text: `נחתכים לפי השרטוט במקום נוסחאות התבנית: ${[...replaced].join(" · ")}` });
  if (frameMakat && !rules.frameMakats.some((m) => normMakat(m) === normMakat(frameMakat!)))
    issues.push({
      level: "warn",
      text: `המשקוף בתבנית (${frameMakat}) שונה מהמשקוף שבו נמדדו כללי החלוקה (${rules.frameMakats.join(", ")}) — יש לאמת את הניכויים`,
    });

  const W = widthMm;
  const Hh = heightMm;
  const atFrame = (r: MmRect): Edges => ({
    left: r.x < EPS * 10 ? "frame" : "mullion",
    right: Math.abs(r.x + r.w - W) < EPS * 10 ? "frame" : "mullion",
    top: r.y < EPS * 10 ? "frame" : "mullion",
    bottom: Math.abs(r.y + r.h - Hh) < EPS * 10 ? "frame" : "mullion",
  });
  const sideWord: Record<EdgeKind, string> = { frame: "משקוף", mullion: "חציץ", bar: "חציץ זיגוג" };

  // ----- mullions and transoms -----
  let mullions = 0;
  if (rules.mullion) {
    const m = rules.mullion;
    for (const d of geo.dividers.filter((x) => x.level === "frame")) {
      const vertical = d.orientation === "vertical";
      const start = d.start * 10;
      const end = d.end * 10;
      const total = vertical ? Hh : W;
      const k0: "frame" | "mullion" = start < EPS * 10 ? "frame" : "mullion";
      const k1: "frame" | "mullion" = Math.abs(end - total) < EPS * 10 ? "frame" : "mullion";
      const len = end - start - m.end[k0] - m.end[k1];
      mullions++;
      use(m, "חציץ");
      addPart(
        m.makat,
        `${m.name} ${vertical ? "אנכי" : "אופקי"} ${mullions}`,
        len,
        1,
        vertical ? "H" : "L",
        m.shape,
        `${fmt(end - start)} − ${m.end[k0]} (${sideWord[k0]}) − ${m.end[k1]} (${sideWord[k1]})`,
        m.source,
      );
      if (k0 === "mullion" || k1 === "mullion") if (m.joint) issues.push({ level: "info", text: `${m.makat}: ${m.joint}` });
    }
  }

  // ----- panels -----
  let sashes = 0;
  let fixedLights = 0;
  let bars = 0;
  let lightNo = 0;
  const beadMakats = rules.fixedBead
    ? (rules.fixedBead.byThickness.find((b) => glassMm >= b.minMm && glassMm <= b.maxMm) ?? null)
    : null;
  if (rules.fixedBead && !beadMakats && geo.panels.some((p) => p.node.operation === "fixed"))
    issues.push({ level: "warn", text: `אין סרגל זיגוג לעובי ${glassMm} מ״מ בטבלת הזיגוג של ${series} — הסרגל לפי העובי הקרוב, לאמת` });
  const beadPair = beadMakats?.makats ?? rules.fixedBead?.byThickness.reduce((a, b) => (Math.abs((a.minMm + a.maxMm) / 2 - glassMm) <= Math.abs((b.minMm + b.maxMm) / 2 - glassMm) ? a : b)).makats ?? [];
  const beadFor = (kind: EdgeKind) => (kind === "frame" ? beadPair[0] : beadPair[beadPair.length - 1]);
  const sashMakat =
    (template &&
      (() => {
        for (const part of template.parts) {
          const profile = catalog.profiles.get(part.profileId);
          if (profile && /כנף/.test(`${part.label} ${profile.name}`) && !/שני|רשת|דלת/.test(`${part.label} ${profile.name}`)) return profile.makat;
        }
        return undefined;
      })()) ||
    rules.sash?.makat;

  for (const panel of geo.panels) {
    const rect = toMm(panel.rect);
    const edges = atFrame(rect);
    const isSash = SASH_OPS.includes(panel.node.operation);
    const leaves = geo.glass.filter((g) => g.panelId === panel.node.id);
    const panelBars = geo.dividers.filter((d) => d.level === "glass" && d.panelId === panel.node.id);
    // Area the glass units fill, and how much each side of a unit loses at the panel's edge.
    let glassArea: MmRect;
    let edgeGlass: (side: Side) => number;
    let barEnd: number;

    if (isSash) {
      const s = rules.sash!;
      use(s, "כנף");
      sashes++;
      const dl = s.side[edges.left === "frame" ? "frame" : "mullion"];
      const dr = s.side[edges.right === "frame" ? "frame" : "mullion"];
      const dt = s.side[edges.top === "frame" ? "frame" : "mullion"];
      const db = s.side[edges.bottom === "frame" ? "frame" : "mullion"];
      const sw = rect.w - dl - dr;
      const sh = rect.h - dt - db;
      const label = `כנף ${sashes}`;
      if (!sashMakat) issues.push({ level: "error", text: `לא נמצא פרופיל כנף (${label})` });
      else {
        addPart(sashMakat, `${label} – רוחב`, sw, 2, "L", s.shape, `${fmt(rect.w)} − ${dl} − ${dr}`, s.source);
        addPart(sashMakat, `${label} – גובה`, sh, 2, "H", s.shape, `${fmt(rect.h)} − ${dt} − ${db}`, s.source);
      }
      for (const x of s.extras) addPart(x.makat, `${x.name} – ${label}`, sw - x.minus, x.qty, "L", "90|90", `${fmt(sw)} − ${x.minus}`, s.source);
      if (s.bead) {
        if (panelBars.length) issues.push({ level: "warn", text: `${label}: סרגלי זיגוג בכנף עם חציץ זיגוג — הסרגלים לפי הכנף כולה, לאמת` });
        const bm = s.bead.byThickness?.find((b) => glassMm >= b.minMm && glassMm <= b.maxMm)?.makat ?? s.bead.makat;
        if (s.bead.byThickness && !s.bead.byThickness.some((b) => glassMm >= b.minMm && glassMm <= b.maxMm))
          issues.push({ level: "warn", text: `אין סרגל זיגוג לכנף בעובי ${glassMm} מ״מ בטבלת ${series} — ${bm}, לאמת` });
        addPart(bm, `סרגל זיגוג – ${label} – רוחב`, sw - s.bead.w, 2, "L", "90|90", `${fmt(sw)} − ${s.bead.w}`, s.source);
        addPart(bm, `סרגל זיגוג – ${label} – גובה`, sh - s.bead.h, 2, "H", "90|90", `${fmt(sh)} − ${s.bead.h}`, s.source);
      }
      glassArea = { x: rect.x + dl + s.glassPerSide, y: rect.y + dt + s.glassPerSide, w: sw - 2 * s.glassPerSide, h: sh - 2 * s.glassPerSide };
      edgeGlass = () => 0;
      barEnd = rules.bar?.overGlass.sash ?? 0;
    } else {
      fixedLights++;
      const fg = rules.fixedGlass!;
      use(fg, "זכוכית בקבוע");
      glassArea = rect;
      edgeGlass = (side) => (side === "left" || side === "right" ? fg.w[edges[side]] : fg.h[edges[side]]);
      barEnd = rules.bar?.overGlass.fixed ?? 0;
    }

    // Glazing bars inside this panel: the glass length they cross, plus the catalog overlap at each end.
    for (const d of panelBars) {
      const b = rules.bar!;
      use(b, "חציץ זיגוג");
      use(rules.barGlass!, "זכוכית בחציץ זיגוג");
      bars++;
      const vertical = d.orientation === "vertical";
      let a = d.start * 10;
      let z = d.end * 10;
      const lo = vertical ? glassArea.y : glassArea.x;
      const hi = vertical ? glassArea.y + glassArea.h : glassArea.x + glassArea.w;
      const panelLo = vertical ? rect.y : rect.x;
      const panelHi = vertical ? rect.y + rect.h : rect.x + rect.w;
      const startAtEdge = Math.abs(a - panelLo) < EPS * 10;
      const endAtEdge = Math.abs(z - panelHi) < EPS * 10;
      // At the panel edge the bar starts where the glass starts; against another bar, at that bar's glass edge.
      a = startAtEdge ? (isSash ? lo : a + edgeGlass(vertical ? "top" : "left")) : a + rules.barGlass!.perSide;
      z = endAtEdge ? (isSash ? hi : z - edgeGlass(vertical ? "bottom" : "right")) : z - rules.barGlass!.perSide;
      const len = z - a + 2 * barEnd;
      if (!startAtEdge || !endAtEdge)
        issues.push({ level: "warn", text: `${b.makat}: חציץ זיגוג הנפגש בחציץ זיגוג אחר — אורך לפי הזכוכית, לאמת את החיבור` });
      addPart(
        b.makat,
        `${b.name} ${vertical ? "אנכי" : "אופקי"} ${bars} (${isSash ? `כנף ${sashes}` : `קבוע ${fixedLights}`})`,
        len,
        1,
        vertical ? "H" : "L",
        b.shape,
        `זכוכית ${fmt(z - a)} + ${barEnd} × 2`,
        b.source,
      );
    }

    // Glass units and (fixed lights) glazing beads.
    for (const leaf of leaves) {
      const lr = toMm(leaf.rect);
      const le: Edges = {
        left: Math.abs(lr.x - rect.x) < EPS * 10 ? edges.left : "bar",
        right: Math.abs(lr.x + lr.w - (rect.x + rect.w)) < EPS * 10 ? edges.right : "bar",
        top: Math.abs(lr.y - rect.y) < EPS * 10 ? edges.top : "bar",
        bottom: Math.abs(lr.y + lr.h - (rect.y + rect.h)) < EPS * 10 ? edges.bottom : "bar",
      };
      const barSide = rules.barGlass?.perSide ?? 0;
      const cut = (side: Side) => (le[side] === "bar" ? barSide : edgeGlass(side));
      // In a sash the unit is clipped to the sash glass area first.
      const x0 = Math.max(lr.x, glassArea.x);
      const x1 = Math.min(lr.x + lr.w, glassArea.x + glassArea.w);
      const y0 = Math.max(lr.y, glassArea.y);
      const y1 = Math.min(lr.y + lr.h, glassArea.y + glassArea.h);
      const gw = x1 - x0 - cut("left") - cut("right");
      const gh = y1 - y0 - cut("top") - cut("bottom");
      lightNo++;
      const where = isSash ? `כנף ${sashes}` : `קבוע ${fixedLights}`;
      const many = leaves.length > 1 ? ` · זכוכית ${leaves.indexOf(leaf) + 1}/${leaves.length}` : "";
      glass.push({
        label: `${where}${many}`,
        eqW: String(Math.floor(gw)),
        eqH: String(Math.floor(gh)),
        qty: 1,
        note: isSash ? `כנף ${fmt(glassArea.w + 2 * rules.sash!.glassPerSide)} − ${rules.sash!.glassPerSide}×2` : `לפי ${rules.fixedGlass!.source}`,
      });
      if (leaf.node.decorativeBars && (leaf.node.decorativeBars.columns > 0 || leaf.node.decorativeBars.rows > 0))
        issues.push({ level: "info", text: `${where}: סורג דקורטיבי על הזכוכית — אינו חיתוך פרופיל, לא נכלל` });

      if (!isSash && rules.fixedBead) {
        const fb = rules.fixedBead;
        use(fb, "סרגל זיגוג");
        const bw = lr.w - fb.w[le.left] - fb.w[le.right];
        const bh = lr.h - fb.h[le.top] - fb.h[le.bottom];
        const why = (a: EdgeKind, b: EdgeKind, size: number, t: Record<EdgeKind, number>) => `${fmt(size)} − ${t[a]} (${sideWord[a]}) − ${t[b]} (${sideWord[b]})`;
        addPart(beadFor(le.top), `סרגל זיגוג – ${where}${many} – עליון`, bw, 1, "L", fb.shape, why(le.left, le.right, lr.w, fb.w), fb.source);
        addPart(beadFor(le.bottom), `סרגל זיגוג – ${where}${many} – תחתון`, bw, 1, "L", fb.shape, why(le.left, le.right, lr.w, fb.w), fb.source);
        addPart(beadFor(le.left), `סרגל זיגוג – ${where}${many} – צד`, bh, 1, "H", fb.shape, why(le.top, le.bottom, lr.h, fb.h), fb.source);
        addPart(beadFor(le.right), `סרגל זיגוג – ${where}${many} – צד`, bh, 1, "H", fb.shape, why(le.top, le.bottom, lr.h, fb.h), fb.source);
      }
    }
  }
  void lightNo;

  if (unverified.size) issues.push({ level: "warn", text: `ערכי חלוקה שטרם אומתו: ${[...unverified].join(" · ")}` });
  for (const n of rules.notes ?? []) issues.push({ level: "info", text: n });

  return {
    ok: true,
    build: {
      template: {
        id: `drawing:${item.id}`,
        series,
        name: `לפי השרטוט${template ? ` (על בסיס ${template.name})` : ""}`,
        notes: `נבנה מהשרטוט לפי ${rules.title}`,
        parts,
        glass,
        custom: true,
      },
      issues,
      mullions,
      bars,
      fixedLights,
      sashes,
    },
  };
}
