// Project production & cost engine: quotation lines × templates → profile pieces, glass, hardware,
// cutting plans, and the full expense / profitability breakdown. Pure functions, no UI.
import type { FreeFormAddition, LineItem, Quote } from "../types";
import { lineQuantity, lineTotal, parseLooseNumber, quoteMoney, type DiscountMode } from "../quote/pricing";
import type { EffectiveCatalog } from "./catalog";
import { glassConfigFor, glassConfigText } from "./catalog";
import { barPatterns, optimizeCuts, type CutPiece, type CutPlan } from "./cutting";
import { computeFormula, normalizeFormula, formulaSubVariables, type FormulaVars } from "./formula";
import {
  layoutVars,
  lineHasScreen,
  lineHasShutter,
  lineKind,
  lineSashCount,
  lineSeries,
  suggestTemplate,
} from "./matching";
import type { CostingSettings, GlassType, HardwareRule, OpeningKind, ProjectLine, ProjectRecord, TemplateDef } from "./types";

export const OPENING_KIND_LABELS: Record<OpeningKind, string> = {
  sliding: "הזזה",
  casement: "פתיחה (ציר)",
  tilt_turn: "דריי-קיפ",
  top_hung: "קיפ",
  door: "דלת",
  fixed: "קבוע",
};

export type QuoteLike = {
  items: LineItem[];
  freeFormAdditions?: FreeFormAddition[];
  taxPercentText: string;
  discountPercentText?: string;
  discountMode?: DiscountMode;
  discountFinalText?: string;
};

/** A saved quotation in the shape the cost engine reads. */
export function quoteLike(q: Quote): QuoteLike {
  return {
    items: q.items,
    freeFormAdditions: q.freeFormAdditions,
    taxPercentText: String(q.taxPercent ?? 18),
    discountPercentText: q.discountPercent != null ? String(q.discountPercent) : "",
    discountMode: q.discountMode,
    discountFinalText: q.discountFinalPrice ? String(q.discountFinalPrice) : "",
  };
}

export type ProfilePiece = CutPiece & {
  profileId: string;
  makat: string;
  series: string;
  /** Series whose kg price applies (the window's system when it has a price). */
  priceSeries: string;
  profileName: string;
  weightGm: number;
  lineId: string;
  partLabel: string;
  /** Pieces of this length for this line (already multiplied by the line quantity). */
  count: number;
};

export type GlassRow = {
  key: string;
  lineId?: string;
  reference: string;
  location: string;
  series: string;
  openingLabel: string;
  glassTypeId: string;
  glassTypeName: string;
  widthMm: number | null;
  heightMm: number | null;
  config: string;
  qty: number;
  areaM2: number;
  notes: string;
  needsReview: boolean;
  edited: boolean;
  manual: boolean;
};

export type HardwareNeed = {
  key: string;
  ruleId: string;
  accessoryId?: string;
  makat: string;
  name: string;
  supplier: string;
  series: string;
  basis: HardwareRule["basis"];
  qty: number;
  unitPrice: number;
  verified: boolean;
};

export type LineIssue = { level: "error" | "warn"; text: string };

export type LineCosting = {
  lineId: string;
  index: number;
  reference: string;
  location: string;
  description: string;
  series?: string;
  template?: TemplateDef;
  templateSuggested: boolean;
  kind: OpeningKind | null;
  sashCount: number;
  units: number;
  widthMm: number;
  heightMm: number;
  /** Area of one unit, m². */
  areaM2: number;
  vars: FormulaVars;
  /** Sub-dimensions the template formulas need. */
  requiredVars: string[];
  glassType?: GlassType;
  shutter: boolean;
  screen: boolean;
  pieces: ProfilePiece[];
  glass: GlassRow[];
  hardware: HardwareNeed[];
  aluminumNetKg: number;
  /** Net aluminium cost (cut length only); waste is added at project level. */
  aluminumNetCost: number;
  aluminumCost: number;
  glassCost: number;
  hardwareCost: number;
  shutterCost: number;
  screenCost: number;
  laborCost: number;
  totalCost: number;
  /** Line revenue before VAT, after the quotation's discount share. */
  revenue: number;
  issues: LineIssue[];
};

export type ProfileGroup = {
  key: string;
  makat: string;
  series: string;
  name: string;
  weightGm: number;
  kgPrice: number | null;
  pieces: ProfilePiece[];
  plan: CutPlan;
  purchasedKg: number;
  netKg: number;
  cost: number;
};

export type CostBreakdown = {
  aluminum: number;
  glass: number;
  hardware: number;
  shutters: number;
  screens: number;
  labor: number;
  extras: number;
  total: number;
};

export type ProjectCosting = {
  lines: LineCosting[];
  groups: ProfileGroup[];
  glassRows: GlassRow[];
  hardware: HardwareNeed[];
  costs: CostBreakdown;
  revenue: number;
  revenueGross: number;
  profit: number;
  margin: number | null;
  missing: string[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function lineRef(item: LineItem, index: number): string {
  return item.configuration?.reference?.trim() || `פריט ${index + 1}`;
}

function lineDescription(item: LineItem): string {
  return (item.customerDescription || item.profileName || item.details || "").trim();
}

export function lineDimensionsMm(item: LineItem): { widthMm: number; heightMm: number } {
  return {
    widthMm: Math.round(parseLooseNumber(item.widthCm) * 10),
    heightMm: Math.round(parseLooseNumber(item.heightCm) * 10),
  };
}

export function resolveTemplate(
  item: LineItem,
  pl: ProjectLine | undefined,
  catalog: EffectiveCatalog
): { template?: TemplateDef; suggested: boolean } {
  if (pl?.templateId === "") return { suggested: false };
  if (pl?.templateId) {
    const t = catalog.templateById.get(pl.templateId);
    if (t) return { template: t, suggested: false };
  }
  const s = suggestTemplate(item, catalog);
  return s ? { template: s.template, suggested: true } : { suggested: false };
}

function templateVars(t: TemplateDef | undefined): string[] {
  if (!t) return [];
  const all = new Set<string>();
  for (const p of t.parts) for (const v of formulaSubVariables(normalizeFormula(p.eq).expr)) all.add(v);
  for (const g of t.glass) {
    for (const v of formulaSubVariables(normalizeFormula(g.eqW).expr)) all.add(v);
    for (const v of formulaSubVariables(normalizeFormula(g.eqH).expr)) all.add(v);
  }
  return [...all].sort();
}

function hardwareQty(rule: HardwareRule, sashes: number, widthMm: number, heightMm: number): number {
  switch (rule.basis) {
    case "item":
      return rule.qty;
    case "sash":
      return rule.qty * sashes;
    case "sash_perimeter_m":
      // Each sash ≈ (width / sashes + height) × 2.
      return sashes > 0 ? rule.qty * ((2 * widthMm + 2 * heightMm * sashes) / 1000) : 0;
    case "frame_perimeter_m":
      return rule.qty * ((2 * (widthMm + heightMm)) / 1000);
  }
}

export function rulesFor(settings: CostingSettings, series: string | undefined, kind: OpeningKind | null): HardwareRule[] {
  return settings.hardwareRules.filter(
    (r) => (r.series === "*" || r.series === series) && (r.opening === "any" || r.opening === kind)
  );
}

export function computeProject(
  quote: QuoteLike,
  project: ProjectRecord,
  settings: CostingSettings,
  catalog: EffectiveCatalog
): ProjectCosting {
  const money = quoteMoney({
    lines: quote.items,
    freeForm: quote.freeFormAdditions,
    taxPercentText: quote.taxPercentText,
    discountPercentText: quote.discountPercentText,
    discountMode: quote.discountMode,
    discountFinalText: quote.discountFinalText,
  });
  const netFactor = money.sub > 0 ? money.net / money.sub : 1;
  const glassTypeById = new Map(settings.glassTypes.map((g) => [g.id, g]));
  const defaultGlass = glassTypeById.get(settings.defaultGlassTypeId) ?? settings.glassTypes[0];
  const missing = new Set<string>();

  const lines: LineCosting[] = quote.items.map((item, index) => {
    const pl = project.lines[item.id];
    const issues: LineIssue[] = [];
    const { template, suggested } = resolveTemplate(item, pl, catalog);
    const units = Math.max(0, lineQuantity(item));
    const { widthMm, heightMm } = lineDimensionsMm(item);
    const areaM2 = (widthMm * heightMm) / 1e6;
    const series = template?.series ?? lineSeries(item, catalog.series);
    const kind = lineKind(item, template);
    const sashCount = pl?.sashCount ?? lineSashCount(item, template);
    const vars: FormulaVars = { ...layoutVars(item), ...(pl?.vars ?? {}), L: widthMm, H: heightMm };
    const requiredVars = templateVars(template);
    const glassType = (pl?.glassTypeId && glassTypeById.get(pl.glassTypeId)) || defaultGlass;
    const shutter = pl?.shutter ?? lineHasShutter(item);
    const screen = pl?.screen ?? lineHasScreen(item);
    const reference = lineRef(item, index);
    const location = item.location?.trim() ?? "";

    if (!widthMm || !heightMm) issues.push({ level: "error", text: "חסרים רוחב/גובה — לא ניתן לחשב חיתוך וזכוכית" });
    if (!template) issues.push({ level: "warn", text: series ? `לא נבחרה תבנית ייצור לסדרה ${series}` : "לא זוהתה סדרה — בחרו תבנית ייצור" });
    if (template && suggested) issues.push({ level: "warn", text: "התבנית נבחרה אוטומטית — יש לאשר" });
    for (const v of requiredVars) if (vars[v as keyof FormulaVars] == null) issues.push({ level: "error", text: `התבנית דורשת מידה ${v} (מ״מ)` });

    // ----- profiles -----
    const pieces: ProfilePiece[] = [];
    if (template && widthMm && heightMm && units > 0) {
      for (const part of template.parts) {
        const profile = catalog.profiles.get(part.profileId);
        if (!profile) {
          issues.push({ level: "error", text: `פרופיל לא קיים בקטלוג (${part.label || part.profileId})` });
          continue;
        }
        const r = computeFormula(part.eq, vars);
        if (r.value == null) {
          const undefinedLength = !normalizeFormula(part.eq).expr;
          issues.push({
            level: undefinedLength ? "warn" : "error",
            text: undefinedLength
              ? `${profile.makat} ${part.label || profile.name}: אורך חיתוך לא מוגדר בתבנית ("${part.eq}") — לא נכלל בחיתוך, יש להשלים בתבנית`
              : `${profile.makat} ${part.label || profile.name}: ${r.error}`,
          });
          continue;
        }
        for (const f of r.fixes) issues.push({ level: "warn", text: `${profile.makat}: ${f}` });
        if (r.value <= 0) {
          issues.push({ level: "error", text: `${profile.makat}: אורך חיתוך לא חיובי (${r.value})` });
          continue;
        }
        const count = Math.round(part.qty * units);
        if (count <= 0) continue;
        pieces.push({
          lengthMm: r.value,
          label: `${reference}${location ? ` · ${location}` : ""} · ${part.label || profile.name}`,
          ref: reference,
          angle: part.angle,
          profileId: profile.id,
          makat: profile.makat,
          series: profile.series,
          // Bought as part of the window's system: shared profiles take the system's kg price.
          priceSeries: settings.kgPriceBySeries[template.series] != null ? template.series : profile.series,
          profileName: profile.name,
          weightGm: profile.weightGm,
          lineId: item.id,
          partLabel: part.label || profile.name,
          count,
        });
        if (!profile.weightGm) missing.add(`משקל למטר חסר לפרופיל ${profile.makat}`);
      }
    }
    const aluminumNetKg = pieces.reduce((s, p) => s + (p.lengthMm / 1000) * (p.weightGm / 1000) * p.count, 0);
    let aluminumNetCost = 0;
    for (const p of pieces) {
      const price = settings.kgPriceBySeries[p.priceSeries];
      if (price == null) missing.add(`מחיר לק״ג לסדרה ${p.priceSeries}`);
      aluminumNetCost += (p.lengthMm / 1000) * (p.weightGm / 1000) * p.count * (price ?? 0);
    }

    // ----- glass -----
    const cfg = series ? glassConfigFor(settings, series) : undefined;
    const glass: GlassRow[] = [];
    const glassDefs = template?.glass ?? [];
    const baseRow = {
      lineId: item.id,
      reference,
      location,
      series: series ?? "",
      openingLabel: template?.name ?? (item.configuration ? OPENING_KIND_LABELS[kind ?? "fixed"] : ""),
      manual: false,
    };
    if (units > 0 && (template || item.configuration)) {
      if (glassDefs.length === 0) {
        glass.push(applyGlassEdit({
          ...baseRow,
          key: `${item.id}:0`,
          glassTypeId: glassType.id,
          glassTypeName: glassType.name,
          widthMm: null,
          heightMm: null,
          config: glassConfigText(cfg),
          qty: Math.max(1, sashCount) * units,
          areaM2: 0,
          notes: template ? "לתבנית אין נוסחת זכוכית — יש להזין מידות חיתוך" : "אין תבנית ייצור — יש להזין מידות חיתוך",
          needsReview: true,
          edited: false,
        }, project, glassTypeById));
      }
      glassDefs.forEach((g, gi) => {
        const w = computeFormula(g.eqW, vars);
        const h = computeFormula(g.eqH, vars);
        const problems = [w.error && `רוחב: ${w.error}`, h.error && `גובה: ${h.error}`].filter(Boolean) as string[];
        for (const f of [...w.fixes, ...h.fixes]) issues.push({ level: "warn", text: `זכוכית: ${f}` });
        const widthCut = w.value != null ? Math.floor(w.value) : null;
        const heightCut = h.value != null ? Math.floor(h.value) : null;
        const noteParts = [g.label, g.note, cfg?.note, ...problems].filter(Boolean);
        glass.push(applyGlassEdit({
          ...baseRow,
          key: `${item.id}:${gi}`,
          glassTypeId: glassType.id,
          glassTypeName: glassType.name,
          widthMm: widthCut,
          heightMm: heightCut,
          config: glassConfigText(cfg),
          qty: Math.round(g.qty * units),
          areaM2: 0,
          notes: noteParts.join(" · "),
          needsReview: problems.length > 0 || widthCut == null || heightCut == null,
          edited: false,
        }, project, glassTypeById));
      });
    }
    for (let i = glass.length - 1; i >= 0; i--) if (project.glassEdits[glass[i].key]?.removed) glass.splice(i, 1);
    if (series && !cfg && glass.length) missing.add(`הרכב זכוכית לסדרה ${series}`);
    let glassCost = 0;
    for (const row of glass) {
      const gt = glassTypeById.get(row.glassTypeId);
      if (gt && !gt.pricePerM2) missing.add(`מחיר למ״ר עבור ${gt.name}`);
      glassCost += row.areaM2 * (gt?.pricePerM2 ?? 0);
    }
    if (glass.some((g) => g.needsReview)) issues.push({ level: "warn", text: "מידות זכוכית דורשות השלמה/אימות" });

    // ----- hardware -----
    const hardware: HardwareNeed[] = [];
    if (units > 0 && widthMm && heightMm) {
      for (const rule of rulesFor(settings, series, kind)) {
        const perUnit = hardwareQty(rule, sashCount, widthMm, heightMm);
        if (perUnit <= 0) continue;
        const unitPrice = rule.accessoryId ? settings.accessoryPrices[rule.accessoryId] ?? 0 : 0;
        hardware.push({
          key: `${rule.series}|${rule.makat}|${rule.name}`,
          ruleId: rule.id,
          accessoryId: rule.accessoryId,
          makat: rule.makat,
          name: rule.name,
          supplier: rule.supplier,
          series: rule.series,
          basis: rule.basis,
          qty: round2(perUnit * units),
          unitPrice,
          verified: rule.verified,
        });
      }
      if (series && kind && kind !== "fixed" && !hardware.length) issues.push({ level: "warn", text: `לא הוגדרו כללי פרזול לסדרה ${series} (${OPENING_KIND_LABELS[kind]})` });
    }
    const hardwareCost = hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0);

    // ----- shutters, screens, labour -----
    const shutterMeasure =
      settings.shutter.unit === "m2" ? areaM2 : settings.shutter.unit === "width_m" ? widthMm / 1000 : settings.shutter.unit === "height_m" ? heightMm / 1000 : 1;
    const shutterCost = shutter ? settings.shutter.price * shutterMeasure * units : 0;
    if (shutter && !settings.shutter.price) missing.add("מחיר תריס");
    const screenCost = screen ? settings.screen.price * (settings.screen.unit === "m2" ? areaM2 : 1) * units : 0;
    if (screen && !settings.screen.price) missing.add("מחיר רשת יתושים");
    const l = settings.labor;
    const laborCost =
      pl?.laborOverride ??
      (l.manufacturingPerUnit + l.installationPerUnit) * units + (l.manufacturingPerM2 + l.installationPerM2) * areaM2 * units;

    const revenue = lineTotal(item) * netFactor;
    return {
      lineId: item.id,
      index,
      reference,
      location,
      description: lineDescription(item),
      series,
      template,
      templateSuggested: suggested,
      kind,
      sashCount,
      units,
      widthMm,
      heightMm,
      areaM2,
      vars,
      requiredVars,
      glassType,
      shutter,
      screen,
      pieces,
      glass,
      hardware,
      aluminumNetKg,
      aluminumNetCost,
      aluminumCost: aluminumNetCost,
      glassCost,
      hardwareCost,
      shutterCost,
      screenCost,
      laborCost,
      totalCost: 0,
      revenue,
      issues,
    };
  });

  const l = settings.labor;
  if (!l.manufacturingPerUnit && !l.manufacturingPerM2 && !l.installationPerUnit && !l.installationPerM2 && lines.some((x) => x.laborCost === 0))
    missing.add("עלויות ייצור והתקנה (מחירון ייצור)");

  // ----- cutting per profile -----
  const byProfile = new Map<string, ProfilePiece[]>();
  for (const line of lines)
    for (const p of line.pieces) {
      const key = `${p.makat}|${p.weightGm}`;
      const list = byProfile.get(key) ?? [];
      list.push(p);
      byProfile.set(key, list);
    }
  const groups: ProfileGroup[] = [...byProfile.entries()].map(([key, pieces]) => {
    const first = pieces[0];
    const profile = catalog.profiles.get(first.profileId);
    const stockMm = profile?.stockLengthMm || settings.cutting.stockLengthMm;
    const expanded: CutPiece[] = pieces.flatMap((p) => Array.from({ length: p.count }, () => ({ lengthMm: p.lengthMm, label: p.label, ref: p.ref, angle: p.angle })));
    const plan = optimizeCuts(expanded, { ...settings.cutting, stockMm });
    const kgPerMm = first.weightGm / 1e6;
    // A profile shared by several systems takes the length-weighted kg price of the windows using it.
    let priced = 0;
    let weighted = 0;
    for (const p of pieces) {
      const price = settings.kgPriceBySeries[p.priceSeries];
      if (price != null) {
        weighted += price * p.lengthMm * p.count;
        priced += p.lengthMm * p.count;
      }
    }
    // Pieces without a price are already listed as missing data.
    const kgPrice = priced > 0 ? weighted / priced : null;
    const purchasedKg = plan.purchasedMm * kgPerMm + plan.oversize.reduce((s, p) => s + p.lengthMm * kgPerMm, 0);
    const netKg = (plan.netMm + plan.oversize.reduce((s, p) => s + p.lengthMm, 0)) * kgPerMm;
    return {
      key,
      makat: first.makat,
      series: first.series,
      name: first.profileName,
      weightGm: first.weightGm,
      kgPrice,
      pieces,
      plan,
      purchasedKg,
      netKg,
      cost: purchasedKg * (kgPrice ?? 0),
    };
  });
  groups.sort((a, b) => a.series.localeCompare(b.series) || a.makat.localeCompare(b.makat, undefined, { numeric: true }));

  // Spread bar waste over the lines in proportion to their net aluminium cost.
  const purchasedCost = groups.reduce((s, g) => s + g.cost, 0);
  const netCost = lines.reduce((s, x) => s + x.aluminumNetCost, 0);
  const wasteFactor = netCost > 0 ? purchasedCost / netCost : 1;
  for (const line of lines) {
    line.aluminumCost = line.aluminumNetCost * wasteFactor;
    line.totalCost = line.aluminumCost + line.glassCost + line.hardwareCost + line.shutterCost + line.screenCost + line.laborCost;
  }

  // ----- consolidated glass order (computed + manual rows) -----
  const glassRows = [
    ...lines.flatMap((x) => x.glass),
    ...project.manualGlass.map((m): GlassRow => {
      const gt = glassTypeById.get(m.glassTypeId) ?? defaultGlass;
      return {
        key: `manual:${m.id}`,
        reference: m.reference,
        location: m.location,
        series: "",
        openingLabel: "",
        glassTypeId: gt.id,
        glassTypeName: gt.name,
        widthMm: m.widthMm || null,
        heightMm: m.heightMm || null,
        config: m.config,
        qty: m.qty,
        areaM2: ((m.widthMm || 0) * (m.heightMm || 0) * m.qty) / 1e6,
        notes: m.notes,
        needsReview: !m.widthMm || !m.heightMm,
        edited: true,
        manual: true,
      };
    }),
  ].filter((g) => !project.glassEdits[g.key]?.removed);
  const manualGlassCost = glassRows.filter((g) => g.manual).reduce((s, g) => s + g.areaM2 * (glassTypeById.get(g.glassTypeId)?.pricePerM2 ?? 0), 0);

  // ----- consolidated hardware order -----
  const hwMap = new Map<string, HardwareNeed>();
  for (const line of lines)
    for (const h of line.hardware) {
      const hit = hwMap.get(h.key);
      if (hit) hit.qty = round2(hit.qty + h.qty);
      else hwMap.set(h.key, { ...h });
    }
  const hardware = [...hwMap.values()]
    .map((h) => {
      const edit = project.hardwareEdits[h.key];
      const ordered = h.basis === "sash_perimeter_m" || h.basis === "frame_perimeter_m" ? Math.ceil(h.qty) : Math.ceil(h.qty - 1e-9);
      return { ...h, qty: edit?.qty ?? ordered, unitPrice: edit?.price ?? h.unitPrice, removed: edit?.removed };
    })
    .filter((h) => !h.removed)
    .sort((a, b) => a.series.localeCompare(b.series) || a.makat.localeCompare(b.makat, undefined, { numeric: true }));
  for (const h of hardware) if (!h.unitPrice) missing.add(`מחיר פרזול ${h.makat} ${h.name}`);

  const extras = project.extraCosts.reduce((s, c) => s + (isFinite(c.amount) ? c.amount : 0), 0);
  const costs: CostBreakdown = {
    aluminum: purchasedCost,
    glass: lines.reduce((s, x) => s + x.glassCost, 0) + manualGlassCost,
    hardware: hardware.reduce((s, h) => s + h.qty * h.unitPrice, 0),
    shutters: lines.reduce((s, x) => s + x.shutterCost, 0),
    screens: lines.reduce((s, x) => s + x.screenCost, 0),
    labor: lines.reduce((s, x) => s + x.laborCost, 0),
    extras,
    total: 0,
  };
  costs.total = costs.aluminum + costs.glass + costs.hardware + costs.shutters + costs.screens + costs.labor + costs.extras;
  const revenue = money.net;
  const profit = revenue - costs.total;
  return {
    lines,
    groups,
    glassRows,
    hardware,
    costs,
    revenue,
    revenueGross: money.grand,
    profit,
    margin: revenue > 0 ? profit / revenue : null,
    missing: [...missing],
  };
}

function applyGlassEdit(row: GlassRow, project: ProjectRecord, types: Map<string, GlassType>): GlassRow {
  const e = project.glassEdits[row.key];
  const out = { ...row };
  if (e) {
    if (e.widthMm != null) out.widthMm = e.widthMm;
    if (e.heightMm != null) out.heightMm = e.heightMm;
    if (e.qty != null) out.qty = e.qty;
    if (e.glassTypeId && types.has(e.glassTypeId)) {
      out.glassTypeId = e.glassTypeId;
      out.glassTypeName = types.get(e.glassTypeId)!.name;
    }
    if (e.config != null) out.config = e.config;
    if (e.notes != null) out.notes = e.notes;
    out.edited = true;
    if (out.widthMm && out.heightMm) out.needsReview = false;
  }
  out.areaM2 = out.widthMm && out.heightMm ? (out.widthMm * out.heightMm * out.qty) / 1e6 : 0;
  return out;
}

export { barPatterns };
