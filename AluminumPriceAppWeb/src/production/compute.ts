// Project production & cost engine: quotation lines × templates → profile pieces, glass, hardware,
// cutting plans, and the full expense / profitability breakdown. Pure functions, no UI.
import { needId, type MissingNeed, type NeedData } from "./missingNeeds";
import type { FreeFormAddition, LineItem, Profile, Quote } from "../types";
import type { SupplierLineCost } from "../rfq/types";
import { lineSupplierCost } from "../quote/supplierCost";
import { isWindowProduct, type ProfileSpec } from "../quote/profileSpec";
import { jobItemName, jobItems } from "./jobItems";
import { lineQuantity, lineTotal, parseLooseNumber, type DiscountMode } from "../quote/pricing";
import { finalLines, finalMoney } from "../quote/agreedPrice";
import type { EffectiveCatalog } from "./catalog";
import { isNonAluminum } from "./catalogScan";
import { glassConfigFor, glassConfigText } from "./catalog";
import { barPatterns, optimizeCuts, type CutPiece, type CutPlan } from "./cutting";
import { resolveTemplateCuts } from "./cutShapes";
import { buildFromDrawing, hasDivisions, type DrawingBuild } from "./drawingBuild";
import { divisionRulesFor } from "./divisionRules";
import { computeFormula, normalizeFormula, formulaSubVariables, type FormulaVars } from "./formula";
import {
  layoutVars,
  lineHasScreen,
  lineHasShutter,
  lineKind,
  templateKind,
  lineProductionSeries,
  lineSashCount,
  specKind,
  suggestTemplate,
  hasTiltTurnAddon,
  isTiltTurnAddon,
} from "./matching";
import type { CostingSettings, GlassBuild, GlassType, HardwareRule, OpeningKind, ProjectLine, ProjectRecord, TemplateDef } from "./types";
import { DEFAULT_SHUTTER_MOTORS, pickMotor, sizedMotor, type ShutterMotorSettings } from "../quote/shutterMotors";
import { buildCode, buildFromGlazing, buildText, buildThicknessMm, defaultBuild, glassFromDeduction, glazingIssue, normalizeBuild, priceOfBuild } from "./glassRules";
import { accessoryPrice } from "./priceLists";
import {
  ESTIMATE_RATES,
  estimatedGlassPrice,
  estimatedKgPrice,
  ils0,
  type Confidence,
  type CostCategory,
  type CostEstimate,
} from "./estimates";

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
  agreedPriceText?: string;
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
    agreedPriceText: q.agreedPrice ? String(q.agreedPrice) : "",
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
  /** Share of the whole bars bought for this makat (filled after cutting): bars, kg bought and ₪. */
  barShare?: number;
  boughtKg?: number;
  boughtCost?: number;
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
  /** Glass build-up and its supplier description / total thickness. */
  build?: GlassBuild;
  buildText?: string;
  thicknessMm?: number;
  /** Size comes from the series glass rule (the template has no glass formula). */
  fromSeriesRule?: boolean;
  /** Purchase price per m² of this row's build-up and how it was made up. */
  pricePerM2?: number;
  priceParts?: string[];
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
  /** Photo of the item (catalog accessories). */
  image?: string;
  /** Which windows need it: reference, location and quantity. */
  uses?: { lineId?: string; reference: string; location: string; qty: number }[];
  /** Catalog section (Graziani) or group, for arranging the order. */
  section?: string;
  /** Chosen on the quotation as an add-on (motor, mechanism…), not from the series rules. */
  fromQuote?: boolean;
  /** e.g. the motor size picked for the window. */
  note?: string;
  /** Added by hand on the job's hardware order (ProjectRecord.extraHardware id). */
  extraId?: string;
};

export type LineIssue = { level: "error" | "warn" | "info"; text: string };

export type LineCosting = {
  lineId: string;
  /** Added on site (מדידה בשטח), not in the quotation: costs, but no income. */
  extraWindow?: boolean;
  index: number;
  reference: string;
  location: string;
  description: string;
  series?: string;
  template?: TemplateDef;
  templateSuggested: boolean;
  /** Pieces, glass and beads were built from the drawing's divisions (drawingBuild.ts), not only the template. */
  drawingBuilt?: boolean;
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
  /** Bought (whole bars) share of this line: kg and number of bars, waste included. */
  aluminumBoughtKg: number;
  aluminumBars: number;
  aluminumCost: number;
  glassCost: number;
  hardwareCost: number;
  shutterCost: number;
  screenCost: number;
  laborCost: number;
  /** Ready-made product bought from a supplier (line converted from a supplier request): the supplier's price × units. */
  purchaseCost: number;
  /** This line's share of the supplier's packaging and inland transport. */
  purchaseShippingCost: number;
  /** The supplier's original price of a ready-made line. */
  supplier?: SupplierLineCost;
  totalCost: number;
  /** Part of each cost that is estimated (a price or measurement was missing), ₪. */
  estimated: Partial<Record<CostCategory, number>>;
  /** Estimated values for this line, with what is uncertain. */
  estimates: CostEstimate[];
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
  /** kg price or weight per metre missing from the price list; the cost uses an estimate. */
  kgPriceEstimated?: boolean;
  weightEstimated?: boolean;
  pieces: ProfilePiece[];
  plan: CutPlan;
  purchasedKg: number;
  netKg: number;
  cost: number;
  /** Bar the profile is bought in: length, weight and price of one whole bar. */
  stockMm: number;
  barKg: number;
  barPrice: number | null;
  supplier: string;
};

export type CostBreakdown = {
  aluminum: number;
  glass: number;
  hardware: number;
  shutters: number;
  screens: number;
  labor: number;
  /** Ready-made products bought from suppliers (supplier request prices). */
  purchased: number;
  /** The supplier's packaging and inland transport (from its quotation), shared over the bought lines. */
  purchaseShipping: number;
  extras: number;
  total: number;
  /** How much of the total is estimated, per category. */
  estimatedBy: Partial<Record<CostCategory, number>>;
  estimatedTotal: number;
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
  /** The same gaps, with missing sizes, templates and formulas, as items the user can fill in (missingData.ts). */
  needs: MissingNeed[];
  /** Every estimated value in the costing, with what is uncertain (nothing is counted as ₪0). */
  estimates: CostEstimate[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function lineRef(item: LineItem, index: number): string {
  return jobItemName(item, index);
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
  catalog: EffectiveCatalog,
  spec?: ProfileSpec
): { template?: TemplateDef; suggested: boolean } {
  if (pl?.templateId === "") return { suggested: false };
  if (pl?.templateId) {
    const t = catalog.templateById.get(pl.templateId);
    if (t) return { template: t, suggested: false };
  }
  const s = suggestTemplate(item, catalog, spec);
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

function hardwareQty(rule: HardwareRule, sashes: number, widthMm: number, heightMm: number, glassPerimeterM = 0): number {
  switch (rule.basis) {
    case "glass_perimeter_m":
      return rule.qty * glassPerimeterM;
    case "extra_leaf":
      return rule.qty * Math.max(0, sashes - 1);
    case "frame_width_m":
      return (rule.qty * widthMm) / 1000;
    case "sash_height_m":
      return (rule.qty * sashes * heightMm) / 1000;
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

/** Whether a rule with size limits applies to this window. */
function ruleFits(rule: HardwareRule, sashes: number, widthMm: number, heightMm: number, glassMm: number, screen: boolean, divided: boolean): boolean {
  const inside = (v: number, r?: [number, number]) => !r || (v >= r[0] && v <= r[1]);
  const w = rule.when;
  const sashW = Math.round(widthMm / Math.max(1, sashes));
  if ((w?.screen != null && w.screen !== screen) || (w?.divided != null && w.divided !== divided)) return false;
  return inside(glassMm, rule.glassMm) && inside(sashW, w?.sashW) && inside(Math.round(heightMm), w?.sashH) && inside(Math.round(widthMm), w?.frameW) && inside(sashes, w?.leaves);
}

export function rulesFor(settings: CostingSettings, series: string | undefined, kind: OpeningKind | null): HardwareRule[] {
  return settings.hardwareRules.filter(
    (r) => (r.series === "*" || r.series === series) && (r.opening === "any" || r.opening === kind)
  );
}

/** Price profile of a quotation line: by id, then by the name saved on the line (or its original name). */
export function lineProfile(item: Pick<LineItem, "profileId" | "profileName">, profiles: Profile[] | undefined): Profile | undefined {
  if (!profiles?.length) return undefined;
  return (
    (item.profileId ? profiles.find((p) => p.id === item.profileId) : undefined) ??
    (item.profileName ? profiles.find((p) => p.name === item.profileName || p.originalName === item.profileName) : undefined)
  );
}

export function computeProject(
  quote: QuoteLike,
  project: ProjectRecord,
  settings: CostingSettings,
  catalog: EffectiveCatalog,
  /** Price list; a line's profile spec links it to production templates. */
  profiles?: Profile[],
  /** Shutter motor sizes (motor add-ons are sized to the window). */
  motors: ShutterMotorSettings = DEFAULT_SHUTTER_MOTORS
): ProjectCosting {
  const priceInput = {
    lines: quote.items,
    freeForm: quote.freeFormAdditions,
    taxPercentText: quote.taxPercentText,
    discountPercentText: quote.discountPercentText,
    discountMode: quote.discountMode,
    discountFinalText: quote.discountFinalText,
    agreedPriceText: quote.agreedPriceText,
  };
  // Income: the agreed price when there is one, else the calculated price. Costs never depend on it.
  const money = finalMoney(priceInput);
  const soldLines = finalLines(priceInput);
  const netFactor = money.sub > 0 ? money.net / money.sub : 1;
  const glassTypeById = new Map(settings.glassTypes.map((g) => [g.id, g]));
  const defaultGlass = glassTypeById.get(settings.defaultGlassTypeId) ?? settings.glassTypes[0];
  const missing = new Set<string>();
  const needs = new Map<string, MissingNeed>();
  const need = (n: NeedData, ref?: string) => {
    const id = needId(n);
    const hit = needs.get(id) ?? { ...n, id, refs: [] };
    if (ref && !hit.refs.includes(ref)) hit.refs.push(ref);
    needs.set(id, hit);
  };
  const kgEst = estimatedKgPrice(settings.kgPriceBySeries);
  const glassPriceOf = (gt: GlassType | undefined) => {
    const t = gt ?? defaultGlass;
    if (t && t.pricePerM2 > 0) return { price: t.pricePerM2, known: true, basis: "" };
    const e = estimatedGlassPrice(t ?? { name: "" }, settings.glassTypes);
    return { price: e.price, known: false, basis: e.basis };
  };
  /** Price of a glass row: its build-up from the glass price list / series price, else its glass type. */
  const rowPriceOf = (row: GlassRow) => {
    if (row.build) {
      const p = priceOfBuild(row.build, settings.glassPrices, settings.glassTypes, row.series ? glassConfigFor(settings, row.series) : undefined);
      for (const m of p.missing) missing.add(m);
      for (const thickness of p.missingPanes) need({ kind: "panePrice", thickness }, row.reference);
      if (p.price > 0 && !p.missing.length) return { price: p.price, known: true, basis: "", parts: p.parts };
    }
    return { ...glassPriceOf(glassTypeById.get(row.glassTypeId)), parts: [] as string[] };
  };
  /** Line id → net aluminium cost resting on an estimated price or weight (waste is added later). */
  const aluEstimatedNet = new Map<string, { amount: number; what: Set<string>; basis: Set<string> }>();
  /** Line id → aluminium estimated from the opening area (no cutting template). */
  const aluminumByArea = new Map<string, number>();

  // The windows as measured on site; the income stays the quotation's (a window added on site has none).
  const revenueOf = (index: number) => (index < quote.items.length ? lineTotal(soldLines[index]) * netFactor : 0);
  const lines: LineCosting[] = jobItems(quote.items, project).map((item, index) => {
    const pl = project.lines[item.id];
    const bought = lineSupplierCost(item);
    if (bought) return purchasedLineCosting(item, bought, index, pl, settings, defaultGlass, revenueOf(index));
    const issues: LineIssue[] = [];
    const spec = lineProfile(item, profiles)?.spec;
    const { template: chosenTemplate, suggested } = resolveTemplate(item, pl, catalog, spec);
    const units = Math.max(0, lineQuantity(item));
    const { widthMm, heightMm } = lineDimensionsMm(item);
    const areaM2 = (widthMm * heightMm) / 1e6;
    const series = chosenTemplate?.series ?? lineProductionSeries(item, catalog.series, spec);
    const kind = lineKind(item, chosenTemplate) ?? specKind(spec);
    const glassType = (pl?.glassTypeId && glassTypeById.get(pl.glassTypeId)) || defaultGlass;
    const cfg = series ? glassConfigFor(settings, series) : undefined;
    // The line's own choice, then the glass the price profile names ("בטחון 4+4"), then the series build-up.
    const lineBuild = normalizeBuild(pl?.glassBuild) ?? buildFromGlazing(spec?.glazing, glassType.id) ?? defaultBuild(cfg, glassType.id);

    // A drawing with divisions (mullions, transoms, glazing bars) is built from the drawing itself, so every division
    // is cut, glazed and costed; the template still gives the frame and whatever the drawing does not describe.
    const divRules = divisionRulesFor(series, settings.divisionRules);
    let drawing: DrawingBuild | undefined;
    let drawingSkip: string | undefined;
    if (pl?.fromDrawing !== false && divRules && series && hasDivisions(item) && widthMm && heightMm) {
      const r = buildFromDrawing({ item, series, rules: divRules, template: chosenTemplate, catalog, widthMm, heightMm, glassMm: buildThicknessMm(lineBuild) });
      if (r.ok) drawing = r.build;
      else drawingSkip = r.reason;
    }
    /** What is cut and glazed: the drawing build, or the template. */
    const template = drawing?.template ?? chosenTemplate;
    // No drawing and no template: a sliding window has at least two sashes.
    const sashCount = pl?.sashCount ?? (drawing ? drawing.sashes : !chosenTemplate && !item.configuration && kind === "sliding" ? 2 : lineSashCount(item, chosenTemplate));
    const vars: FormulaVars = { ...layoutVars(item), ...(pl?.vars ?? {}), L: widthMm, H: heightMm };
    const requiredVars = drawing ? [] : templateVars(chosenTemplate);
    const shutter = pl?.shutter ?? (lineHasShutter(item) || (spec ? spec.shutter !== "none" : false));
    const screen = pl?.screen ?? (lineHasScreen(item) || Boolean(spec?.screen));
    const noCutting = Boolean(spec && !isWindowProduct(spec.category));
    const reference = lineRef(item, index);
    const location = item.location?.trim() ?? "";
    const windowLike = spec ? isWindowProduct(spec.category) : Boolean(item.configuration || series || kind || template);
    const estimates: CostEstimate[] = [];
    const estimated: Partial<Record<CostCategory, number>> = {};
    /** `list: false` marks the line's amount as estimated without listing it (listed once at project level). */
    const addEstimate = (category: CostCategory, amount: number, what: string, basis: string, confidence: Confidence = "medium", list = true) => {
      if (!(amount > 0)) return;
      estimated[category] = (estimated[category] ?? 0) + amount;
      if (list) estimates.push({ category, lineId: item.id, reference, amount, what, basis, confidence });
    };

    if (!widthMm || !heightMm) {
      issues.push({ level: "error", text: "חסרים רוחב/גובה — לא ניתן לחשב חיתוך וזכוכית" });
      if (windowLike) need({ kind: "size", lineId: item.id, reference }, reference);
    }
    // "" = the user chose to work without a template.
    if (!template && !noCutting && windowLike && pl?.templateId !== "") need({ kind: "template", lineId: item.id, reference, description: lineDescription(item), series }, reference);
    if (!template && noCutting) issues.push({ level: "info", text: "פריט ללא מידות חיתוך (לפי סוג הפרופיל במחירון)" });
    else if (!template && spec?.series && !spec.production.series)
      issues.push({ level: "warn", text: `אין תבניות חיתוך לסדרה ${spec.series} — יש להוסיף תבנית בהגדרות חיתוך או לקשר סדרה בקטלוג הפרופילים` });
    else if (!template) issues.push({ level: "warn", text: series ? `לא נבחרה תבנית ייצור לסדרה ${series}` : "לא זוהתה סדרה — בחרו תבנית ייצור" });
    if (chosenTemplate && suggested) issues.push({ level: "warn", text: "התבנית נבחרה אוטומטית — יש לאשר" });
    if (drawing) {
      const what = [
        drawing.mullions && `${drawing.mullions} חציצים`,
        drawing.bars && `${drawing.bars} חציצי זיגוג`,
        drawing.fixedLights && `${drawing.fixedLights} קבועים`,
        drawing.sashes && `${drawing.sashes} כנפיים`,
      ].filter(Boolean);
      issues.push({ level: "info", text: `חיתוך, זכוכית ועלות נבנו לפי השרטוט (${what.join(", ")}) — ${divRules!.title}` });
      for (const i of drawing.issues) issues.push(i);
    } else if (drawingSkip) issues.push({ level: "info", text: `השרטוט כולל חלוקות אך החיתוך לפי התבנית: ${drawingSkip}` });
    else if (hasDivisions(item) && pl?.fromDrawing !== false && series && !divRules)
      issues.push({ level: "warn", text: `לשרטוט יש חלוקות, אך לסדרה ${series} עדיין אין כללי חלוקה — החיתוך לפי נוסחאות התבנית בלבד; יש לוודא שהתבנית תואמת את השרטוט` });
    const missingVars = requiredVars.filter((v) => vars[v as keyof FormulaVars] == null);
    for (const v of missingVars) {
      issues.push({ level: "error", text: `התבנית דורשת מידה ${v} (מ״מ)` });
      need({ kind: "lineVar", lineId: item.id, reference, name: v, templateName: chosenTemplate?.name ?? "" }, reference);
    }

    // ----- profiles -----
    const pieces: ProfilePiece[] = [];
    if (template && widthMm && heightMm && units > 0) {
      const cuts = resolveTemplateCuts(template, (id) => catalog.profiles.get(id));
      let unverifiedCuts = 0;
      for (const [partIndex, part] of template.parts.entries()) {
        const { L: onlyL, H: onlyH } = part.when ?? {};
        if ((onlyL && (widthMm < onlyL[0] || widthMm > onlyL[1])) || (onlyH && (heightMm < onlyH[0] || heightMm > onlyH[1]))) continue;
        const profile = catalog.profiles.get(part.profileId);
        if (!profile) {
          issues.push({ level: "error", text: `פרופיל לא קיים בקטלוג (${part.label || part.profileId})` });
          continue;
        }
        const r = computeFormula(part.eq, vars);
        if (r.value == null) {
          const undefinedLength = !normalizeFormula(part.eq).expr;
          if (undefinedLength && !drawing)
            need({ kind: "partFormula", templateId: template.id, templateName: template.name, series: template.series, partIndex, makat: profile.makat, name: part.label || profile.name }, reference);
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
        const cut = cuts[partIndex] ?? undefined;
        if (cut?.status === "unverified") unverifiedCuts++;
        if (cut?.catalogEq)
          issues.push({
            level: "warn",
            text: `${profile.makat} ${part.label || profile.name}: נוסחת החיתוך בתבנית (${part.eq}) שונה מהקטלוג (${cut.catalogEq} · ${cut.source})`,
          });
        pieces.push({
          lengthMm: r.value,
          label: `${reference}${location ? ` · ${location}` : ""} · ${part.label || profile.name}`,
          ref: reference,
          angle: part.angle,
          cut,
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
        if (!profile.weightGm && !isNonAluminum(profile)) {
          missing.add(`משקל למטר חסר לפרופיל ${profile.makat}`);
          need({ kind: "profileWeight", profileId: profile.id, makat: profile.makat, name: profile.name, series: profile.series }, reference);
        }
      }
      if (unverifiedCuts)
        issues.push({ level: "info", text: `${unverifiedCuts} חלקים ללא צורת חיתוך מאומתת מקטלוג קליל — מסומנים "לאימות" ברשימת החיתוך` });
    }
    // Plastic parts (no weight) are cut and ordered with the profiles but weigh nothing in the aluminium cost.
    const nonAlu = (p: ProfilePiece) => !p.weightGm && isNonAluminum({ name: p.profileName, weightGm: p.weightGm });
    const weightOf = (p: ProfilePiece) => p.weightGm || (nonAlu(p) ? 0 : ESTIMATE_RATES.profileWeightGm);
    const aluminumNetKg = pieces.reduce((s, p) => s + (p.lengthMm / 1000) * (weightOf(p) / 1000) * p.count, 0);
    let aluminumNetCost = 0;
    const aluEst = { amount: 0, what: new Set<string>(), basis: new Set<string>() };
    for (const p of pieces) {
      const price = settings.kgPriceBySeries[p.priceSeries];
      if (price == null) {
        missing.add(`מחיר לק״ג לסדרה ${p.priceSeries}`);
        need({ kind: "kgPrice", series: p.priceSeries }, reference);
      }
      const cost = (p.lengthMm / 1000) * (weightOf(p) / 1000) * p.count * (price ?? kgEst.price);
      aluminumNetCost += cost;
      if ((price == null || !p.weightGm) && cost > 0) {
        aluEst.amount += cost;
        if (price == null) {
          aluEst.what.add(`מחיר לק״ג לסדרה ${p.priceSeries}`);
          aluEst.basis.add(kgEst.basis);
        }
        if (!p.weightGm) {
          aluEst.what.add(`משקל למטר של ${p.makat}`);
          aluEst.basis.add(`משקל פרופיל טיפוסי ${ESTIMATE_RATES.profileWeightGm} גרם/מטר`);
        }
      }
    }
    if (aluEst.amount > 0) aluEstimatedNet.set(item.id, aluEst);
    // A window with no cutting template: estimate its aluminium from the opening area instead of ₪0.
    if (!pieces.length && windowLike && !noCutting && areaM2 > 0 && units > 0) {
      const known = series ? settings.kgPriceBySeries[series] : undefined;
      const kgPrice = known ?? kgEst.price;
      const amount = areaM2 * units * ESTIMATE_RATES.aluminumKgPerM2 * kgPrice;
      aluminumByArea.set(item.id, amount);
      addEstimate(
        "aluminum",
        amount,
        "אין תבנית חיתוך — כמות האלומיניום לא חושבה מהפרופילים",
        `לפי שטח: ${ESTIMATE_RATES.aluminumKgPerM2} ק״ג/מ״ר × ${(areaM2 * units).toFixed(2)} מ״ר × ${ils0(kgPrice)}/ק״ג${known == null ? ` (${kgEst.basis})` : ""}`,
        "low"
      );
    }

    // ----- glass -----
    const glass: GlassRow[] = [];
    // The series rule knows one pane per sash at the full window height. A sash next to a fixed light has other sizes
    // and more panes, so the template (or the user) has to give them.
    const sashWithFixed = Boolean(chosenTemplate && /קבוע/.test(chosenTemplate.name) && templateKind(chosenTemplate) !== "fixed");
    const fromRule = !template?.glass.length && !sashWithFixed ? glassFromDeduction(series, kind, sashCount) : null;
    const glassDefs = template?.glass.length
      ? template.glass
      : fromRule
        ? [{ label: "", eqW: fromRule.eqW, eqH: fromRule.eqH, qty: fromRule.qty, note: `לפי כלל הסדרה (${fromRule.rule.source})${fromRule.exact ? "" : " — מספר כנפיים שונה, לאמת"}` }]
        : [];
    const glazing = windowLike ? glazingIssue(series, lineBuild) : null;
    if (glazing) issues.push({ level: "warn", text: glazing });
    const baseRow = {
      lineId: item.id,
      reference,
      location,
      series: series ?? "",
      openingLabel: template?.name ?? (item.configuration ? OPENING_KIND_LABELS[kind ?? "fixed"] : ""),
      manual: false,
    };
    // A window of a known series still needs glass when it has no template or drawing (2600, 7500, S560…):
    // the series rule gives the size, or the row asks for the size by hand.
    if (units > 0 && (template || item.configuration || (windowLike && !noCutting && Boolean(series)))) {
      if (glassDefs.length === 0) {
        glass.push(applyGlassEdit({
          ...baseRow,
          key: `${item.id}:0`,
          build: lineBuild,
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
          build: lineBuild,
          fromSeriesRule: Boolean(fromRule),
          glassTypeId: glassType.id,
          glassTypeName: glassType.name,
          widthMm: widthCut,
          heightMm: heightCut,
          config: glassConfigText(cfg),
          qty: Math.round(g.qty * units),
          areaM2: 0,
          notes: noteParts.join(" · "),
          needsReview: problems.length > 0 || widthCut == null || heightCut == null || Boolean(fromRule && !fromRule.exact),
          edited: false,
        }, project, glassTypeById));
      });
    }
    for (let i = glass.length - 1; i >= 0; i--) if (project.glassEdits[glass[i].key]?.removed) glass.splice(i, 1);
    if (series && !cfg && glass.length) {
      missing.add(`הרכב זכוכית לסדרה ${series}`);
      need({ kind: "glassBuild", series }, reference);
    }
    // Sizes the formulas cannot give. A missing width or height, or a sub-dimension of an existing glass formula, is
    // asked for itself, above.
    if (widthMm && heightMm && !(missingVars.length && chosenTemplate?.glass.length))
      for (const row of glass) {
        if (row.widthMm && row.heightMm) continue;
        const glassIndex = Number(row.key.slice(item.id.length + 1));
        need(
          {
            kind: "glassSize",
            lineId: item.id,
            reference,
            location,
            description: lineDescription(item),
            rowKey: row.key,
            // Pieces built from the drawing have no template of their own to keep a formula on.
            ...(chosenTemplate && !drawing ? { templateId: chosenTemplate.id, ...(chosenTemplate.glass.length ? { glassIndex } : {}) } : {}),
            templateName: chosenTemplate?.name ?? "",
            series: series ?? "",
            vars,
            qty: row.qty,
            units,
            glassTypeId: row.glassTypeId,
            build: row.build,
          },
          reference
        );
      }
    let glassCost = 0;
    const lineGlassArea = areaM2 * units * ESTIMATE_RATES.glassShareOfOpening;
    const knownGlassArea = glass.reduce((s, r) => s + r.areaM2, 0);
    const rowsWithoutSize = glass.filter((r) => !r.areaM2).length;
    const sharePct = Math.round(ESTIMATE_RATES.glassShareOfOpening * 100);
    for (const row of glass) {
      const gt = glassTypeById.get(row.glassTypeId);
      if (gt && !gt.pricePerM2 && !row.build) {
        missing.add(`מחיר למ״ר עבור ${gt.name}`);
        need({ kind: "glassTypePrice", typeId: gt.id, name: gt.name }, reference);
      }
      const p = rowPriceOf(row);
      row.pricePerM2 = p.price;
      row.priceParts = p.parts;
      const area = row.areaM2 || (rowsWithoutSize ? Math.max(0, lineGlassArea - knownGlassArea) / rowsWithoutSize : 0);
      const cost = area * p.price;
      glassCost += cost;
      if (!row.areaM2) {
        addEstimate(
          "glass",
          cost,
          `מידות זכוכית חסרות (${row.glassTypeName})`,
          `שטח משוער ${area.toFixed(2)} מ״ר (${sharePct}% מהפתח) × ${ils0(p.price)}/מ״ר${p.known ? "" : ` — ${p.basis}`}`,
          "low"
        );
      } else if (!p.known) {
        addEstimate("glass", cost, `מחיר למ״ר עבור ${row.glassTypeName}`, p.basis);
      }
    }
    if (!glass.length && windowLike && !noCutting && lineGlassArea > 0) {
      const p = glassPriceOf(glassType);
      glassCost = lineGlassArea * p.price;
      addEstimate(
        "glass",
        glassCost,
        "אין תבנית ייצור — שטח הזכוכית לא חושב",
        `${sharePct}% משטח הפתח (${lineGlassArea.toFixed(2)} מ״ר) × ${ils0(p.price)}/מ״ר (${glassType?.name ?? "זכוכית"})${p.known ? "" : ` — ${p.basis}`}`,
        "low"
      );
    }
    if (glass.some((g) => g.needsReview)) issues.push({ level: "warn", text: "מידות זכוכית דורשות השלמה/אימות" });

    // ----- hardware -----
    const hardware: HardwareNeed[] = [];
    // A hinged window sold with a tilt-turn mechanism add-on takes the tilt-turn hardware of its series; the add-on
    // itself is then that mechanism, not another item to buy.
    const tiltAddon = hasTiltTurnAddon(item);
    const hwKind: OpeningKind | null = tiltAddon && kind === "casement" && rulesFor(settings, series, "tilt_turn").some((r) => r.series === series) ? "tilt_turn" : kind;
    const divided = requiredVars.length > 0 || hasDivisions(item);
    const tiltByRules = tiltAddon && hwKind === "tilt_turn" && rulesFor(settings, series, "tilt_turn").some((r) => r.series === series);
    if (units > 0 && widthMm && heightMm) {
      const glassPerimeterM = glass.reduce((s, g) => s + (g.widthMm && g.heightMm ? (2 * (g.widthMm + g.heightMm) * g.qty) / 1000 : 0), 0) / Math.max(1, units);
      const lineThickness = buildThicknessMm(lineBuild);
      for (const rule of rulesFor(settings, series, hwKind)) {
        if (!ruleFits(rule, sashCount, widthMm, heightMm, lineThickness, screen, divided)) continue;
        const exact = hardwareQty(rule, sashCount, widthMm, heightMm, glassPerimeterM);
        const perUnit = rule.whole ? Math.ceil(exact - 1e-6) : exact;
        if (perUnit <= 0) continue;
        const unitPrice = accessoryPrice(settings, rule.accessoryId) ?? 0;
        // Pieces counted per metre are ordered as pieces.
        const basis = rule.whole ? "item" : rule.basis;
        const key = `${rule.series}|${rule.makat}|${rule.name}`;
        const same = hardware.find((h) => h.key === key);
        // Unpriced item: marked on the line, listed once in the consolidated hardware order.
        if (!unitPrice) addEstimate("hardware", perUnit * units * hardwareEstimatePrice(basis), "", "", "low", false);
        if (same) {
          // Another rule of the same item (frame + sash corners, a second leaf): one row.
          same.qty = round2(same.qty + perUnit * units);
          if (same.uses?.[0]) same.uses[0].qty = same.qty;
          continue;
        }
        hardware.push({
          key,
          ruleId: rule.id,
          accessoryId: rule.accessoryId,
          makat: rule.makat,
          name: rule.name,
          supplier: rule.supplier,
          series: rule.series,
          basis,
          qty: round2(perUnit * units),
          unitPrice,
          verified: rule.verified,
          image: rule.accessoryId ? catalog.accessoryById.get(rule.accessoryId)?.image : undefined,
          section: rule.accessoryId ? catalog.accessoryById.get(rule.accessoryId)?.section : undefined,
          uses: [{ lineId: item.id, reference, location, qty: round2(perUnit * units) }],
        });
      }
      if (series && kind && kind !== "fixed" && !hardware.some((h) => !h.fromQuote)) {
        issues.push({ level: "warn", text: `לא הוגדרו כללי פרזול לסדרה ${series} (${OPENING_KIND_LABELS[kind]})` });
        need({ kind: "hardwareRules", series, opening: kind }, reference);
      }
    }
    const ruleHardware = hardware.length;
    // Add-ons chosen on the quotation (motor, tilt-turn mechanism…) are ordered too. A motor is sized to the
    // window (W × H × kg/m² → smallest capacity that lifts it) and costed at the supplier's price; one heavier than
    // the largest motor has no price and is flagged.
    for (const a of item.addons ?? []) {
      if (!a.checked || !a.name.trim() || units <= 0 || /התקנה|הובלה|פירוק|שירות|עבודה|הנחה/.test(a.name)) continue;
      if (tiltByRules && isTiltTurnAddon(a.name)) continue;
      const motor = sizedMotor(a.name, widthMm / 10, heightMm / 10, motors);
      if (motor?.overLimit) issues.push({ level: "warn", text: `${reference}: תריס ~${motor.weightKg} ק״ג — מעל המנוע הגדול (${motor.cap.maxKg} ק״ג), לתמחור ידני` });
      hardware.push({
        key: motor ? `addon|motor|${motor.overLimit ? "over" : motor.cap.maxKg}` : `addon|${a.name.trim()}`,
        ruleId: "",
        makat: motor ? motor.cap.model || `${motor.cap.maxKg} ק״ג` : "",
        name: motor ? `מנוע לתריס עד ${motor.cap.maxKg} ק״ג${motor.overLimit ? " (חריגה)" : ""}` : a.name.trim(),
        supplier: motor ? motors.supplier : "",
        series: series ?? "",
        basis: "item",
        qty: units,
        unitPrice: motor?.cost ?? 0,
        verified: !motor?.overLimit,
        section: motor ? "מנועים לתריסים" : "תוספות שנבחרו בהצעה",
        fromQuote: true,
        note: motor ? `תריס ~${motor.weightKg} ק״ג${motor.overLimit ? " · מעל טווח המנועים — לתמחור ידני" : ""}` : undefined,
        uses: [{ lineId: item.id, reference, location, qty: units }],
      });
    }
    // Quotation add-ons without a purchase price are not estimated (their sale price is already on the quote).
    let hardwareCost = hardware.reduce((s, h) => s + h.qty * (h.unitPrice || (h.fromQuote ? 0 : hardwareEstimatePrice(h.basis))), 0);
    if (!ruleHardware && units > 0 && kind && kind !== "fixed" && windowLike) {
      const perSash = ESTIMATE_RATES.hardwarePerSash[kind];
      const sashes = Math.max(1, sashCount);
      hardwareCost = perSash * sashes * units;
      addEstimate(
        "hardware",
        hardwareCost,
        `אין כללי פרזול ל${series ? `סדרה ${series}` : "פריט"} (${OPENING_KIND_LABELS[kind]})`,
        `${ils0(perSash)} לכנף × ${sashes} כנפיים × ${units} יח׳ (פרזול טיפוסי ל${OPENING_KIND_LABELS[kind]})`,
        "low"
      );
    }

    // ----- shutters, screens, labour -----
    const shutterMeasure =
      settings.shutter.unit === "m2" ? areaM2 : settings.shutter.unit === "width_m" ? widthMm / 1000 : settings.shutter.unit === "height_m" ? heightMm / 1000 : 1;
    const shutterRate = settings.shutter.price || ESTIMATE_RATES.shutter[settings.shutter.unit] || ESTIMATE_RATES.shutter.unit;
    const shutterCost = shutter ? shutterRate * shutterMeasure * units : 0;
    if (shutter && !settings.shutter.price) {
      missing.add("מחיר תריס");
      need({ kind: "shutterPrice" }, reference);
      addEstimate("shutters", shutterCost, "מחיר תריס חסר במחירון", `מחיר שוק משוער לתריס גלילה ${ils0(shutterRate)} ל${UNIT_WORD[settings.shutter.unit] ?? "יח׳"}`);
    }
    const screenRate = settings.screen.price || ESTIMATE_RATES.screen[settings.screen.unit] || ESTIMATE_RATES.screen.unit;
    const screenCost = screen ? screenRate * (settings.screen.unit === "m2" ? areaM2 : 1) * units : 0;
    if (screen && !settings.screen.price) {
      missing.add("מחיר רשת יתושים");
      need({ kind: "screenPrice" }, reference);
      addEstimate("screens", screenCost, "מחיר רשת חסר במחירון", `מחיר שוק משוער לרשת ${ils0(screenRate)} ל${UNIT_WORD[settings.screen.unit] ?? "יח׳"}`);
    }
    const l = settings.labor;
    let laborCost =
      pl?.laborOverride ??
      (l.manufacturingPerUnit + l.installationPerUnit) * units + (l.manufacturingPerM2 + l.installationPerM2) * areaM2 * units;
    if (pl?.laborOverride == null && !laborCost && units > 0 && windowLike) {
      const perUnit = Math.max(ESTIMATE_RATES.laborMinPerUnit, ESTIMATE_RATES.laborPerM2 * areaM2);
      laborCost = perUnit * units;
      need({ kind: "labor" }, reference);
      addEstimate(
        "labor",
        laborCost,
        "עלויות ייצור והתקנה לא הוגדרו במחירון",
        `${ils0(ESTIMATE_RATES.laborPerM2)}/מ״ר (מינימום ${ils0(ESTIMATE_RATES.laborMinPerUnit)} ליח׳) × ${units} יח׳`
      );
    }

    const revenue = revenueOf(index);
    return {
      lineId: item.id,
      ...(item.jobExtra ? { extraWindow: true } : {}),
      index,
      reference,
      location,
      description: lineDescription(item),
      series,
      template: chosenTemplate,
      drawingBuilt: Boolean(drawing),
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
      aluminumBoughtKg: 0,
      aluminumBars: 0,
      glassCost,
      hardwareCost,
      shutterCost,
      screenCost,
      laborCost,
      purchaseCost: 0,
      purchaseShippingCost: 0,
      totalCost: 0,
      estimated,
      estimates,
      revenue,
      issues,
    };
  });

  const l = settings.labor;
  if (!l.manufacturingPerUnit && !l.manufacturingPerM2 && !l.installationPerUnit && !l.installationPerM2 && lines.some((x) => x.laborCost === 0))
    missing.add("עלויות ייצור והתקנה (הגדרות)");

  // ----- cutting per profile -----
  const byProfile = new Map<string, ProfilePiece[]>();
  for (const line of lines)
    for (const p of line.pieces) {
      const key = `${p.makat}|${p.weightGm}`;
      const list = byProfile.get(key) ?? [];
      list.push(p);
      byProfile.set(key, list);
    }
  // Pieces added by hand on the cutting page are cut from the same bars; they belong to no window.
  for (const x of project.extraCuts ?? []) {
    if (!(x.lengthMm > 0) || !(x.count > 0)) continue;
    const key = `${x.makat}|${x.weightGm}`;
    const label = x.note || "נוסף ידנית";
    byProfile.set(key, [
      ...(byProfile.get(key) ?? []),
      { lengthMm: x.lengthMm, label, partLabel: label, profileId: x.profileId ?? "", makat: x.makat, series: x.series, priceSeries: x.series, profileName: x.name, weightGm: x.weightGm, lineId: `extra:${x.id}`, count: Math.round(x.count) },
    ]);
  }
  const groups: ProfileGroup[] = [...byProfile.entries()].map(([key, pieces]) => {
    const first = pieces[0];
    const profile = catalog.profiles.get(first.profileId);
    const stockMm = profile?.stockLengthMm || settings.cutting.stockLengthMm;
    const expanded: CutPiece[] = pieces.flatMap((p) => Array.from({ length: p.count }, () => ({ lengthMm: p.lengthMm, label: p.label, ref: p.ref, angle: p.angle, cut: p.cut })));
    const plan = optimizeCuts(expanded, { ...settings.cutting, stockMm });
    const weightEstimated = !first.weightGm;
    const kgPerMm = (first.weightGm || (isNonAluminum({ name: first.profileName, weightGm: first.weightGm }) ? 0 : ESTIMATE_RATES.profileWeightGm)) / 1e6;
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
    // Pieces without a price take the estimated kg price (listed as estimates), never ₪0.
    const totalLen = pieces.reduce((s, p) => s + p.lengthMm * p.count, 0);
    const kgPriceEstimated = priced < totalLen;
    const kgPrice = totalLen > 0 ? (weighted + kgEst.price * (totalLen - priced)) / totalLen : priced > 0 ? weighted / priced : null;
    const purchasedKg = plan.purchasedMm * kgPerMm + plan.oversize.reduce((s, p) => s + p.lengthMm * kgPerMm, 0);
    const netKg = (plan.netMm + plan.oversize.reduce((s, p) => s + p.lengthMm, 0)) * kgPerMm;
    return {
      key,
      makat: first.makat,
      series: first.series,
      name: first.profileName,
      weightGm: first.weightGm,
      kgPrice,
      kgPriceEstimated,
      weightEstimated,
      pieces,
      plan,
      purchasedKg,
      netKg,
      cost: purchasedKg * (kgPrice ?? 0),
      stockMm,
      barKg: stockMm * kgPerMm,
      barPrice: kgPrice != null ? stockMm * kgPerMm * kgPrice : null,
      supplier: profile?.supplier || "קליל",
    };
  });
  groups.sort((a, b) => a.series.localeCompare(b.series) || a.makat.localeCompare(b.makat, undefined, { numeric: true }));

  // Profiles are bought as whole bars: each makat's bars (cost, kg, count) are shared among the lines that use
  // it in proportion to the length they cut from it, so every line carries its own part of that makat's waste.
  const purchasedCost = groups.reduce((s, g) => s + g.cost, 0);
  const groupRate = new Map<string, { cost: number; kg: number; bars: number }>();
  for (const g of groups) {
    const len = g.pieces.reduce((s, p) => s + p.lengthMm * p.count, 0);
    groupRate.set(g.key, len > 0 ? { cost: g.cost / len, kg: g.purchasedKg / len, bars: (g.plan.bars.length + g.plan.oversize.length) / len } : { cost: 0, kg: 0, bars: 0 });
  }
  for (const line of lines) {
    let bought = 0;
    for (const p of line.pieces) {
      const r = groupRate.get(`${p.makat}|${p.weightGm}`);
      if (!r) continue;
      const len = p.lengthMm * p.count;
      p.boughtCost = len * r.cost;
      p.boughtKg = len * r.kg;
      p.barShare = len * r.bars;
      bought += p.boughtCost;
      line.aluminumBoughtKg += p.boughtKg;
      line.aluminumBars += p.barShare;
    }
    const wasteFactor = line.aluminumNetCost > 0 ? bought / line.aluminumNetCost : 1;
    line.aluminumCost = bought + (aluminumByArea.get(line.lineId) ?? 0);
    const est = aluEstimatedNet.get(line.lineId);
    if (est) {
      const amount = est.amount * wasteFactor;
      line.estimated.aluminum = (line.estimated.aluminum ?? 0) + amount;
      line.estimates.unshift({
        category: "aluminum",
        lineId: line.lineId,
        reference: line.reference,
        amount,
        what: [...est.what].join(", "),
        basis: [...est.basis].join("; "),
        confidence: "medium",
      });
    }
    line.totalCost = line.aluminumCost + line.glassCost + line.hardwareCost + line.shutterCost + line.screenCost + line.laborCost + line.purchaseCost + line.purchaseShippingCost;
  }

  // ----- consolidated glass order (computed + manual rows) -----
  const glassRows = [
    ...lines.flatMap((x) => x.glass),
    ...project.manualGlass.map((m): GlassRow => {
      const gt = glassTypeById.get(m.glassTypeId) ?? defaultGlass;
      return {
        key: `manual:${m.id}`,
        lineId: m.lineId,
        reference: m.reference,
        location: m.location,
        series: "",
        openingLabel: "",
        glassTypeId: gt.id,
        glassTypeName: gt.name,
        widthMm: m.widthMm || null,
        heightMm: m.heightMm || null,
        config: m.config,
        build: normalizeBuild(m.build),
        qty: m.qty,
        areaM2: ((m.widthMm || 0) * (m.heightMm || 0) * m.qty) / 1e6,
        notes: m.notes,
        needsReview: !m.widthMm || !m.heightMm,
        edited: true,
        manual: true,
      };
    }),
  ]
    .filter((g) => !project.glassEdits[g.key]?.removed)
    .map((g) => withBuildText(g, glassTypeById));
  const manualEstimates: CostEstimate[] = [];
  for (const x of project.extraCuts ?? []) {
    const amount = settings.kgPriceBySeries[x.series] == null ? (groupRate.get(`${x.makat}|${x.weightGm}`)?.cost ?? 0) * x.lengthMm * Math.round(x.count) : 0;
    if (amount > 0) manualEstimates.push({ category: "aluminum", amount, what: `מחיר לק״ג עבור ${x.makat} (חלק שנוסף ידנית)`, basis: kgEst.basis, confidence: "medium" });
  }
  let manualGlassCost = 0;
  for (const g of glassRows.filter((r) => r.manual)) {
    const p = rowPriceOf(g);
    g.pricePerM2 = p.price;
    g.priceParts = p.parts;
    const cost = g.areaM2 * p.price;
    manualGlassCost += cost;
    if (!p.known && cost > 0) {
      manualEstimates.push({ category: "glass", reference: g.reference, amount: cost, what: `מחיר למ״ר עבור ${g.glassTypeName}`, basis: p.basis, confidence: "medium" });
    }
  }

  // ----- consolidated hardware order -----
  const hwMap = new Map<string, HardwareNeed>();
  for (const line of lines)
    for (const h of line.hardware) {
      const hit = hwMap.get(h.key);
      if (hit) {
        hit.qty = round2(hit.qty + h.qty);
        hit.uses = [...(hit.uses ?? []), ...(h.uses ?? [])];
      } else hwMap.set(h.key, { ...h, uses: [...(h.uses ?? [])] });
    }
  // Motors added by hand on the motor order cost and are ordered like the ones chosen on the quotation.
  for (const x of project.extraMotors ?? []) {
    const pick = pickMotor(x.widthCm, x.heightCm, motors);
    if (!pick || !(x.qty > 0)) continue;
    const key = `addon|motor|${pick.overLimit ? "over" : pick.cap.maxKg}`;
    const use = { reference: x.reference, location: x.location, qty: x.qty };
    const hit = hwMap.get(key);
    if (hit) {
      hit.qty = round2(hit.qty + x.qty);
      hit.uses = [...(hit.uses ?? []), use];
    } else
      hwMap.set(key, {
        key,
        ruleId: "",
        makat: pick.cap.model || `${pick.cap.maxKg} ק״ג`,
        name: `מנוע לתריס עד ${pick.cap.maxKg} ק״ג${pick.overLimit ? " (חריגה)" : ""}`,
        supplier: motors.supplier,
        series: "",
        basis: "item",
        qty: x.qty,
        unitPrice: pick.overLimit ? 0 : pick.cap.price,
        verified: !pick.overLimit,
        section: "מנועים לתריסים",
        fromQuote: true,
        uses: [use],
      });
  }
  const hardware = [...hwMap.values()]
    .map((h) => {
      const edit = project.hardwareEdits[h.key];
      const ordered = Math.ceil(h.qty - 1e-9);
      return { ...h, qty: edit?.qty ?? ordered, unitPrice: edit?.price ?? h.unitPrice, removed: edit?.removed };
    })
    .filter((h) => !h.removed)
    .sort((a, b) => a.series.localeCompare(b.series) || a.makat.localeCompare(b.makat, undefined, { numeric: true }));
  for (const x of project.extraHardware ?? [])
    hardware.push({
      key: `extra|${x.id}`,
      extraId: x.id,
      ruleId: "",
      accessoryId: x.accessoryId,
      makat: x.makat,
      name: x.name,
      supplier: x.supplier,
      series: x.series,
      basis: "item",
      qty: x.qty,
      unitPrice: x.unitPrice,
      verified: true,
      image: x.accessoryId ? catalog.accessoryById.get(x.accessoryId)?.image : undefined,
      section: x.accessoryId ? catalog.accessoryById.get(x.accessoryId)?.section : undefined,
      removed: false,
    });
  for (const h of hardware) {
    if (h.unitPrice) continue;
    if (!h.fromQuote) missing.add(`מחיר פרזול ${h.makat} ${h.name}`);
    for (const u of h.uses ?? []) need({ kind: "hardwarePrice", key: h.key, accessoryId: h.accessoryId, makat: h.makat, name: h.name, series: h.series }, u.reference);
  }
  const hardwareEstimates: CostEstimate[] = hardware
    .filter((h) => !h.unitPrice && !h.fromQuote && h.qty > 0)
    .map((h) => {
      const price = hardwareEstimatePrice(h.basis);
      const perMetre = h.basis.endsWith("_m");
      return {
        category: "hardware" as const,
        amount: h.qty * price,
        what: `מחיר פרזול ${h.makat} ${h.name}`.trim(),
        basis: `${h.qty} × ${ils0(price)} ${perMetre ? "למטר (אטם/מברשת טיפוסי)" : "ליח׳ (מחיר טיפוסי לפריט פרזול)"}`,
        confidence: "low" as const,
      };
    });
  // Lines with no hardware rules at all were estimated per sash (not part of the consolidated order).
  const hardwareWithoutRules = lines.reduce((s, x) => s + x.estimates.filter((e) => e.category === "hardware").reduce((a, e) => a + e.amount, 0), 0);

  const extras = project.extraCosts.reduce((s, c) => s + (isFinite(c.amount) ? c.amount : 0), 0);
  const costs: CostBreakdown = {
    aluminum: purchasedCost + [...aluminumByArea.values()].reduce((a, b) => a + b, 0),
    glass: lines.reduce((s, x) => s + x.glassCost, 0) + manualGlassCost,
    hardware: hardware.reduce((s, h) => s + h.qty * (h.unitPrice || (h.fromQuote ? 0 : hardwareEstimatePrice(h.basis))), 0) + hardwareWithoutRules,
    shutters: lines.reduce((s, x) => s + x.shutterCost, 0),
    screens: lines.reduce((s, x) => s + x.screenCost, 0),
    labor: lines.reduce((s, x) => s + x.laborCost, 0),
    purchased: lines.reduce((s, x) => s + x.purchaseCost, 0),
    purchaseShipping: lines.reduce((s, x) => s + x.purchaseShippingCost, 0),
    extras,
    total: 0,
    estimatedBy: {},
    estimatedTotal: 0,
  };
  const estimates = [...lines.flatMap((x) => x.estimates), ...manualEstimates, ...hardwareEstimates];
  for (const e of estimates) costs.estimatedBy[e.category] = (costs.estimatedBy[e.category] ?? 0) + e.amount;
  costs.estimatedTotal = estimates.reduce((s, e) => s + e.amount, 0);
  costs.total = costs.aluminum + costs.glass + costs.hardware + costs.shutters + costs.screens + costs.labor + costs.purchased + costs.purchaseShipping + costs.extras;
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
    needs: [...needs.values()],
    estimates,
  };
}

/**
 * A ready-made product bought from a supplier (converted from a supplier request): its cost is the supplier's price,
 * nothing is cut, glazed or fitted here. Installation from the price list still applies.
 */
function purchasedLineCosting(
  item: LineItem,
  supplier: SupplierLineCost,
  index: number,
  pl: ProjectLine | undefined,
  settings: CostingSettings,
  glassType: GlassType | undefined,
  revenue: number
): LineCosting {
  const units = Math.max(0, lineQuantity(item));
  const { widthMm, heightMm } = lineDimensionsMm(item);
  const areaM2 = (widthMm * heightMm) / 1e6;
  const issues: LineIssue[] = [
    {
      level: "info",
      text:
        supplier.source === "price_list"
          ? `מוצר מוכן מ-EKLIEN — העלות לפי המחירון לפני התוספת (${supplier.profileSeries ?? ""})`
          : `מוצר מוכן מ-${supplier.supplierName || "הספק"} — העלות לפי הצעת הספק (${supplier.reference})`,
    },
  ];
  const changed = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) > 0.5;
  if (changed(widthMm / 10, supplier.widthCm) || changed(heightMm / 10, supplier.heightCm)) {
    issues.push({
      level: "warn",
      text: `המידה בעבודה (${Math.round(widthMm / 10)}×${Math.round(heightMm / 10)}) שונה מהמידה שהספק תמחר (${supplier.widthCm}×${supplier.heightCm}) — יש לבקש מחיר מעודכן`,
    });
  }
  const l = settings.labor;
  const laborCost = pl?.laborOverride ?? (l.installationPerUnit + l.installationPerM2 * areaM2) * units;
  return {
    lineId: item.id,
    ...(item.jobExtra ? { extraWindow: true } : {}),
    index,
    reference: lineRef(item, index),
    location: item.location?.trim() ?? "",
    description: lineDescription(item),
    series: supplier.profileSeries,
    template: undefined,
    templateSuggested: false,
    kind: lineKind(item, undefined),
    sashCount: lineSashCount(item, undefined),
    units,
    widthMm,
    heightMm,
    areaM2,
    vars: { L: widthMm, H: heightMm },
    requiredVars: [],
    glassType,
    shutter: false,
    screen: supplier.screenPriceOriginal > 0,
    pieces: [],
    glass: [],
    hardware: [],
    aluminumNetKg: 0,
    aluminumNetCost: 0,
    aluminumCost: 0,
    aluminumBoughtKg: 0,
    aluminumBars: 0,
    glassCost: 0,
    hardwareCost: 0,
    shutterCost: 0,
    screenCost: 0,
    laborCost,
    purchaseCost: supplier.unitCostIls * units,
    purchaseShippingCost: (supplier.shippingShareIls ?? 0) * units,
    supplier,
    totalCost: 0,
    estimated: {},
    estimates: [],
    revenue,
    issues,
  };
}

const UNIT_WORD: Record<string, string> = { m2: "מ״ר", width_m: "מטר רוחב", height_m: "מטר גובה", unit: "יח׳" };

/** Price used for a hardware item that has no price in the price list. */
function hardwareEstimatePrice(basis: HardwareRule["basis"]): number {
  return basis.endsWith("_m") ? ESTIMATE_RATES.hardwarePerMetre : ESTIMATE_RATES.hardwareItem;
}

/** Supplier description, code and thickness of a row's build-up (the outer pane follows the row's glass type when not set). */
function withBuildText(row: GlassRow, types: Map<string, GlassType>): GlassRow {
  if (!row.build) return row;
  return { ...row, buildText: buildText(row.build, types), config: buildCode(row.build), thicknessMm: buildThicknessMm(row.build) };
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
    const b = normalizeBuild(e.build);
    if (b) out.build = b;
    out.edited = true;
    if (out.widthMm && out.heightMm) out.needsReview = false;
  }
  out.areaM2 = out.widthMm && out.heightMm ? (out.widthMm * out.heightMm * out.qty) / 1e6 : 0;
  return out;
}

export { barPatterns };
