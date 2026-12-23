// השלמת נתונים — what a page is missing (sizes, templates, formulas, weights, prices, contacts) and the pure function
// that stores the answers of the pop-up (MissingDataDialog.tsx) where each value belongs: the job, the production
// template or the price list. The items themselves are collected by compute.ts (see missingNeeds.ts).
import type { AppState, Profile, Quote } from "../types";
import { effectiveCatalog, newProject } from "./catalog";
import { computeProject, quoteLike, type GlassRow, type ProjectCosting } from "./compute";
import { computeFormula, formulaSubVariables, normalizeFormula, type FormulaVars } from "./formula";
import { lineAreaM2, linesFromRows } from "./glassOrders";
import { findGlassConfig, priceOfBuild } from "./glassRules";
import { makeNeed, type MissingNeed, type NeedData } from "./missingNeeds";
import { findSupplier, newOrderSupplier } from "./supplierContacts";
import type {
  CostingSettings,
  GlassOrder,
  GlassOrderLine,
  HardwareBasis,
  HardwareRule,
  ProductionState,
  ProjectLine,
  ProjectRecord,
  SupplierKind,
  TemplateDef,
  TemplateGlass,
} from "./types";

/** The page the pop-up opens on: each one asks only for what it shows or uses. */
export type MissingArea = "production" | "glass" | "profiles" | "hardware" | "motors" | "preframes" | "cutting" | "unitCost";

const SHARED_PRICES: NeedData["kind"][] = [
  "partFormula", "profileWeight", "kgPrice", "glassBuild", "panePrice", "glassTypePrice", "hardwareRules", "hardwarePrice", "shutterPrice", "screenPrice", "labor",
];

const AREA_KINDS: Record<MissingArea, NeedData["kind"][]> = {
  production: ["size", "template", "lineVar", "glassSize", ...SHARED_PRICES],
  glass: ["size", "template", "lineVar", "glassSize", "glassBuild", "panePrice", "glassTypePrice"],
  profiles: ["size", "template", "lineVar", "partFormula", "profileWeight", "kgPrice"],
  cutting: ["size", "template", "lineVar", "partFormula", "profileWeight"],
  hardware: ["size", "hardwareRules", "hardwarePrice"],
  motors: ["size"],
  preframes: [],
  // A sample window on the price list: only what is shared by all jobs.
  unitCost: SHARED_PRICES,
};

/** Questions whose answers the others depend on come first. */
const KIND_ORDER: NeedData["kind"][] = [
  "size", "template", "lineVar", "partFormula", "glassSize", "orderLine", "glassBuild", "panePrice", "glassTypePrice", "kgPrice", "profileWeight",
  "hardwareRules", "hardwarePrice", "motorCapacity", "shutterPrice", "screenPrice", "labor", "supplier",
];

export function sortNeeds(needs: MissingNeed[]): MissingNeed[] {
  return [...needs].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}

export function needsFor(area: MissingArea, needs: MissingNeed[]): MissingNeed[] {
  const kinds = new Set(AREA_KINDS[area]);
  return sortNeeds(needs.filter((n) => kinds.has(n.kind) && !(area === "unitCost" && n.kind === "hardwarePrice" && !n.accessoryId)));
}

/** Missing name or WhatsApp phone of the supplier an order goes to. Never opens the pop-up by itself. */
export function supplierNeed(
  production: Pick<ProductionState, "orderSuppliers" | "glassSuppliers">,
  kind: SupplierKind | "glass",
  name: string,
  orderId?: string
): MissingNeed | null {
  const found =
    kind === "glass" ? production.glassSuppliers.find((s) => s.name.trim() && s.name.trim() === name.trim()) : findSupplier(production.orderSuppliers, kind, name);
  if (found?.phone.trim()) return null;
  return { ...makeNeed({ kind: "supplier", supplierKind: kind, name: name.trim() || found?.name || "", ...(orderId ? { orderId } : {}) }), optional: true };
}

/** The job's computed rows an order line stands for: its own row and the item's panes that are not on the order. */
function rowsOfLine(line: GlassOrderLine, order: GlassOrder, rows: GlassRow[]): GlassRow[] {
  const own = line.rowKey ? rows.find((r) => r.key === line.rowKey) : undefined;
  if (own) {
    const elsewhere = new Set(order.lines.filter((l) => l !== line && l.rowKey).map((l) => l.rowKey));
    return rows.filter((r) => r === own || (own.lineId && r.lineId === own.lineId && !elsewhere.has(r.key)));
  }
  // Orders made before rows had keys: by the item's reference, when it is on the order once.
  if (order.lines.some((l) => l !== line && l.reference === line.reference)) return [];
  return rows.filter((r) => r.reference === line.reference);
}

/** What one glass order is missing: its own unsized rows (asked with the job's question when there is one) and prices. */
export function glassOrderNeeds(order: GlassOrder, costing: ProjectCosting | undefined, settings: CostingSettings): MissingNeed[] {
  const all = costing ? needsFor("glass", costing.needs) : [];
  // With no glass formula the size is asked for directly; the sub-dimensions are only needed for cutting.
  const direct = new Set(all.flatMap((n) => (n.kind === "glassSize" ? [n.lineId] : [])));
  const jobNeeds = all.filter((n) => !(n.kind === "lineVar" && direct.has(n.lineId)));
  const out = new Map<string, MissingNeed>();
  const add = (n: MissingNeed) => out.set(n.id, n);
  for (const l of order.lines) {
    if (lineAreaM2(l) > 0) continue;
    const rows = costing ? rowsOfLine(l, order, costing.glassRows) : [];
    const lineIds = new Set(rows.map((r) => r.lineId).filter(Boolean));
    const asked = jobNeeds.filter((n) => "lineId" in n && lineIds.has(n.lineId));
    if (asked.length) asked.forEach(add);
    else {
      // Sized in the job since the order was made (offered), or a row typed by hand.
      const sized = rows.filter((r) => r.areaM2 > 0);
      const only = sized.length === 1 ? sized[0] : undefined;
      add(
        makeNeed(
          { kind: "orderLine", orderId: order.id, lineId: l.id, reference: l.reference, widthMm: l.widthMm || only?.widthMm || null, heightMm: l.heightMm || only?.heightMm || null },
          [l.reference]
        )
      );
    }
  }
  for (const l of order.lines) {
    if (l.pricePerM2) continue;
    const { missingPanes } = priceOfBuild(l.build, settings.glassPrices, settings.glassTypes, findGlassConfig(settings.glassConfigs, l.series));
    for (const thickness of missingPanes) {
      const n = makeNeed({ kind: "panePrice", thickness });
      const hit = out.get(n.id) ?? n;
      add({ ...hit, refs: [...new Set([...hit.refs, l.reference])] });
    }
  }
  for (const n of jobNeeds) if (n.kind === "glassBuild") add(n);
  return sortNeeds([...out.values()]);
}

// ---------------------------------------------------------------- Answers

export type PaneAnswer = { w: string; h: string; qty: number | null };
export type GlassAnswer = {
  /** "job" = sizes in mm for this job; "template" = formulas kept on the template, for every job. */
  scope: "job" | "template";
  panes: PaneAnswer[];
};
export type RuleAnswer = { accessoryId: string; makat: string; name: string; basis: HardwareBasis; qty: number | null; price: number | null };

export type MissingAnswers = {
  /** Simple values, by `valueKey(need id, field)`. */
  values: Record<string, number | string | null | undefined>;
  glass: Record<string, GlassAnswer>;
  rules: Record<string, RuleAnswer[]>;
};

export const emptyAnswers = (): MissingAnswers => ({ values: {}, glass: {}, rules: {} });
export const valueKey = (id: string, field = "v") => `${id}#${field}`;
/** A sub-dimension asked twice (by the template and by a new glass formula) is one answer. */
export const varKey = (lineId: string, name: string) => valueKey(`lineVar:${lineId}:${name}`);

export const positive = (v: unknown): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v.replace(",", ".")) : NaN;
  return isFinite(n) && n > 0 ? n : undefined;
};
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const filled = (p: PaneAnswer) => Boolean(p.w.trim() && p.h.trim());

/** Sub-dimensions (H1, L2…) the typed formulas use that the window does not have. */
export function paneVars(panes: PaneAnswer[], vars: FormulaVars): string[] {
  const all = new Set<string>();
  for (const p of panes) for (const eq of [p.w, p.h]) for (const v of formulaSubVariables(normalizeFormula(eq).expr)) all.add(v);
  return [...all].filter((v) => vars[v as keyof FormulaVars] == null).sort();
}

/** What is wrong with the typed glass, or null. An empty answer is fine: it simply stays missing. */
export function glassAnswerError(a: GlassAnswer | undefined, vars: FormulaVars): string | null {
  for (const p of a?.panes ?? []) {
    if (!p.w.trim() && !p.h.trim()) continue;
    if (!filled(p)) return "חסר רוחב או גובה לזכוכית";
    if (!positive(p.qty)) return "כמות הזכוכית חייבת להיות גדולה מ-0";
    if (a!.scope === "job") {
      if (!positive(p.w) || !positive(p.h)) return "מידת הזכוכית חייבת להיות מספר במ״מ";
      continue;
    }
    for (const eq of [p.w, p.h]) {
      const r = computeFormula(eq, vars);
      if (r.value == null) return `${eq}: ${r.error}`;
      if (r.value <= 0) return `${eq}: מידה לא חיובית (${r.value})`;
    }
  }
  return null;
}

/** The window's sub-dimensions together with the ones typed in the pop-up. */
export function varsWithAnswers(lineId: string, vars: FormulaVars, answers: MissingAnswers): FormulaVars {
  const out: FormulaVars = { ...vars };
  const prefix = `lineVar:${lineId}:`;
  for (const [k, v] of Object.entries(answers.values)) {
    const n = positive(v);
    if (k.startsWith(prefix) && n) out[k.slice(prefix.length).split("#")[0] as keyof FormulaVars] = n;
  }
  return out;
}

export type MissingContext = {
  /** The job the answers belong to; unset = only shared data (price list). */
  quote?: Quote;
  profiles?: Profile[];
  shutterMotors?: AppState["shutterMotors"];
  /** Glass order the pop-up was opened on: updated whatever its status. Other orders only while a draft. */
  orderId?: string;
};

const templateOf = (s: CostingSettings, id: string) => effectiveCatalog(s).templateById.get(id);

/** Stores the answers. Anything left empty stays missing. */
export function applyMissing(production: ProductionState, needs: MissingNeed[], answers: MissingAnswers, ctx: MissingContext = {}): ProductionState {
  const val = (n: MissingNeed, field?: string) => answers.values[valueKey(n.id, field)];
  let s = production.settings;
  const projectBefore = ctx.quote ? production.projects[ctx.quote.id] ?? newProject(ctx.quote.id, s) : undefined;
  let project = projectBefore;
  let { glassOrders, glassSuppliers, orderSuppliers } = production;

  const setLine = (lineId: string, patch: Partial<ProjectLine>) => {
    if (project) project = { ...project, lines: { ...project.lines, [lineId]: { ...project.lines[lineId], ...patch } } };
  };
  const setVar = (lineId: string, name: string, v: number) => setLine(lineId, { vars: { ...project?.lines[lineId]?.vars, [name]: v } });
  const editTemplate = (id: string, fn: (t: TemplateDef) => TemplateDef) => {
    const t = templateOf(s, id);
    if (t) s = { ...s, customTemplates: [...s.customTemplates.filter((c) => c.id !== id), { ...fn(t), custom: true }] };
  };
  const formulasWritten = new Set<string>();

  for (const n of needs) {
    const v = positive(val(n));
    switch (n.kind) {
      case "size":
        break;
      case "template": {
        const id = text(val(n));
        if (id === "none") setLine(n.lineId, { templateId: "" });
        else if (id && templateOf(s, id)) setLine(n.lineId, { templateId: id });
        break;
      }
      case "lineVar":
        if (v) setVar(n.lineId, n.name, v);
        break;
      case "partFormula": {
        const eq = text(val(n));
        if (normalizeFormula(eq).expr) editTemplate(n.templateId, (t) => ({ ...t, parts: t.parts.map((p, i) => (i === n.partIndex ? { ...p, eq } : p)) }));
        break;
      }
      case "glassSize": {
        const a = answers.glass[n.id];
        const panes = (a?.panes ?? []).filter((p) => filled(p) && positive(p.qty));
        if (!a || !panes.length) break;
        if (a.scope === "template") {
          if (!n.templateId) break;
          // Sub-dimensions belong to the window, also when another window already gave the template its formula.
          for (const name of paneVars(panes, {})) {
            const x = positive(answers.values[varKey(n.lineId, name)]);
            if (x) setVar(n.lineId, name, x);
          }
          const target = `${n.templateId}:${n.glassIndex ?? ""}`;
          if (formulasWritten.has(target)) break;
          formulasWritten.add(target);
          const glass = panes.map((p): TemplateGlass => ({ label: "זיגוג", eqW: p.w.trim(), eqH: p.h.trim(), qty: positive(p.qty)!, note: "" }));
          editTemplate(n.templateId, (t) => ({
            ...t,
            glass: n.glassIndex == null ? [...t.glass, ...glass] : t.glass.flatMap((g, i) => (i === n.glassIndex ? glass.map((x) => ({ ...x, label: g.label || x.label, note: g.note })) : [g])),
          }));
        } else if (project) {
          const [first, ...rest] = panes;
          project = {
            ...project,
            glassEdits: {
              ...project.glassEdits,
              [n.rowKey]: { ...project.glassEdits[n.rowKey], widthMm: positive(first.w), heightMm: positive(first.h), qty: positive(first.qty), notes: "" },
            },
            manualGlass: [
              ...project.manualGlass,
              ...rest.map((p) => ({
                id: crypto.randomUUID(),
                lineId: n.lineId,
                reference: n.reference,
                location: n.location,
                widthMm: positive(p.w)!,
                heightMm: positive(p.h)!,
                qty: positive(p.qty)!,
                glassTypeId: n.glassTypeId,
                config: "",
                notes: "",
                ...(n.build ? { build: n.build } : {}),
              })),
            ],
          };
        }
        break;
      }
      case "orderLine": {
        const w = positive(val(n, "w"));
        const h = positive(val(n, "h"));
        if (w && h)
          glassOrders = glassOrders.map((o) =>
            o.id === n.orderId ? { ...o, updatedAt: Date.now(), lines: o.lines.map((l) => (l.id === n.lineId ? { ...l, widthMm: w, heightMm: h, needsReview: false } : l)) } : o
          );
        break;
      }
      case "glassBuild": {
        const outer = text(val(n, "outer"));
        const inner = text(val(n, "inner"));
        if (!outer) break;
        const mm = (t: string) => t.split("+").reduce((sum, x) => sum + (Number(x) || 0), 0);
        s = {
          ...s,
          glassConfigs: [
            ...s.glassConfigs.filter((g) => g.series !== n.series),
            {
              series: n.series,
              outerMm: mm(outer),
              gapMm: inner ? positive(val(n, "gap")) ?? 12 : 0,
              innerMm: inner ? mm(inner) : 0,
              ...(outer.includes("+") ? { outerThk: outer } : {}),
              ...(inner.includes("+") ? { innerThk: inner } : {}),
              verified: true,
            },
          ],
        };
        break;
      }
      case "panePrice":
        if (v) s = { ...s, glassPrices: { ...s.glassPrices, panes: { ...s.glassPrices.panes, [n.thickness]: v } } };
        break;
      case "glassTypePrice":
        if (v) s = { ...s, glassTypes: s.glassTypes.map((g) => (g.id === n.typeId ? { ...g, pricePerM2: v } : g)) };
        break;
      case "kgPrice":
        if (v) s = { ...s, kgPriceBySeries: { ...s.kgPriceBySeries, [n.series]: v } };
        break;
      case "profileWeight":
        if (!v) break;
        s = s.customProfiles.some((p) => p.id === n.profileId)
          ? { ...s, customProfiles: s.customProfiles.map((p) => (p.id === n.profileId ? { ...p, weightGm: v } : p)) }
          : { ...s, profileOverrides: { ...s.profileOverrides, [n.profileId]: { ...s.profileOverrides[n.profileId], weightGm: v } } };
        break;
      case "hardwareRules":
        for (const r of answers.rules[n.id] ?? []) {
          const qty = positive(r.qty);
          if (!qty) continue;
          let acc = r.accessoryId ? effectiveCatalog(s).accessoryById.get(r.accessoryId) : undefined;
          if (!acc) {
            if (!r.name.trim()) continue;
            acc = { id: `ca-${crypto.randomUUID()}`, series: n.series, makat: r.makat.trim(), name: r.name.trim(), supplier: "" };
            s = { ...s, customAccessories: [...s.customAccessories, acc] };
          }
          const rule: HardwareRule = {
            id: crypto.randomUUID(),
            series: n.series,
            opening: n.opening,
            accessoryId: acc.id,
            makat: acc.makat,
            name: acc.name,
            supplier: acc.supplier,
            basis: r.basis,
            qty,
            verified: true,
          };
          const price = positive(r.price);
          s = { ...s, hardwareRules: [...s.hardwareRules, rule], ...(price ? { accessoryPrices: { ...s.accessoryPrices, [acc.id]: price } } : {}) };
        }
        break;
      case "hardwarePrice": {
        if (!v) break;
        const edit = project?.hardwareEdits[n.key];
        if (n.accessoryId) {
          s = { ...s, accessoryPrices: { ...s.accessoryPrices, [n.accessoryId]: v } };
          // A zero typed on the job's order would hide the new price.
          if (project && edit?.price != null) project = { ...project, hardwareEdits: { ...project.hardwareEdits, [n.key]: { ...edit, price: undefined } } };
        } else if (project) project = { ...project, hardwareEdits: { ...project.hardwareEdits, [n.key]: { ...edit, price: v } } };
        break;
      }
      case "motorCapacity":
        if (v && project) project = { ...project, motorEdits: { ...project.motorEdits, [n.rowKey]: { ...project.motorEdits[n.rowKey], maxKg: v } } };
        break;
      case "shutterPrice":
        if (v) s = { ...s, shutter: { ...s.shutter, price: v } };
        break;
      case "screenPrice":
        if (v) s = { ...s, screen: { ...s.screen, price: v } };
        break;
      case "labor": {
        const labor = { ...s.labor };
        let any = false;
        for (const k of Object.keys(labor) as (keyof typeof labor)[]) {
          const x = positive(val(n, k));
          if (x) {
            labor[k] = x;
            any = true;
          }
        }
        if (any) s = { ...s, labor };
        break;
      }
      case "supplier": {
        const name = text(val(n, "name")) || n.name;
        const phone = text(val(n, "phone"));
        if (!name || (!phone && name === n.name)) break;
        const upsert = <T extends { name: string; phone: string }>(list: T[], fresh: T, mine: (x: T) => boolean = () => true) => {
          const match = (x: T) => mine(x) && x.name.trim() === name;
          return list.some(match) ? list.map((x) => (match(x) ? { ...x, phone: phone || x.phone } : x)) : [...list, { ...fresh, phone }];
        };
        if (n.supplierKind === "glass") {
          glassSuppliers = upsert(glassSuppliers, { id: crypto.randomUUID(), name, contact: "", phone: "", email: "", address: "", notes: "" });
          const id = glassSuppliers.find((x) => x.name.trim() === name)?.id;
          glassOrders = glassOrders.map((o) => (o.id === n.orderId ? { ...o, supplierId: id, supplierName: name, updatedAt: Date.now() } : o));
        } else {
          const kind = n.supplierKind;
          orderSuppliers = upsert(orderSuppliers, newOrderSupplier(kind, name), (x) => x.kind === kind);
          if (project && kind === "hardware") project = { ...project, hardwareSupplier: name };
          if (project && kind === "preframes") project = { ...project, preframes: { ...project.preframes, supplier: name } };
        }
        break;
      }
    }
  }

  const next: ProductionState = {
    ...production,
    settings: s,
    glassSuppliers,
    orderSuppliers,
    glassOrders,
    projects: project && ctx.quote && project !== projectBefore ? { ...production.projects, [ctx.quote.id]: { ...project, updatedAt: Date.now() } } : production.projects,
  };
  return ctx.quote ? fillOrderSizes(next, ctx.quote, ctx) : next;
}

/**
 * The job's glass orders keep their own copy of the rows. Rows still without a size take the sizes the job has now
 * (several panes when the window has several); rows that already have a size are never touched.
 */
export function fillOrderSizes(production: ProductionState, quote: Quote, ctx: MissingContext): ProductionState {
  const open = (o: GlassOrder) => o.quoteId === quote.id && (o.status === "draft" || o.id === ctx.orderId) && o.lines.some((l) => !lineAreaM2(l));
  if (!production.glassOrders.some(open)) return production;
  const settings = production.settings;
  const project = production.projects[quote.id] ?? newProject(quote.id, settings);
  const rows = computeProject(quoteLike(quote), project, settings, effectiveCatalog(settings), ctx.profiles, ctx.shutterMotors).glassRows;
  return {
    ...production,
    glassOrders: production.glassOrders.map((o) => {
      if (!open(o)) return o;
      const used = new Set<string>();
      const lines = o.lines.flatMap((l) => {
        if (lineAreaM2(l) > 0) return [l];
        const sized = rowsOfLine(l, o, rows).filter((r) => r.areaM2 > 0 && !used.has(r.key));
        if (!sized.length) return [l];
        sized.forEach((r) => used.add(r.key));
        return linesFromRows(sized, settings.defaultGlassTypeId).map((x, i) => ({
          ...x,
          ...(i === 0 ? { id: l.id } : {}),
          build: l.build,
          series: x.series || l.series,
          openingLabel: x.openingLabel || l.openingLabel,
          ...(l.pricePerM2 ? { pricePerM2: l.pricePerM2 } : {}),
        }));
      });
      return used.size ? { ...o, lines, updatedAt: Date.now() } : o;
    }),
  };
}

/** Forgets the glass sizes typed for one item, so they are calculated (or asked for) again. */
export function clearGlassSizes(p: ProjectRecord, lineId: string): ProjectRecord {
  return {
    ...p,
    glassEdits: Object.fromEntries(Object.entries(p.glassEdits).filter(([k]) => !k.startsWith(`${lineId}:`))),
    manualGlass: p.manualGlass.filter((m) => m.lineId !== lineId),
  };
}

export function hasTypedGlass(p: ProjectRecord, lineId: string): boolean {
  return p.manualGlass.some((m) => m.lineId === lineId) || Object.entries(p.glassEdits).some(([k, e]) => k.startsWith(`${lineId}:`) && (e.widthMm != null || e.heightMm != null));
}
