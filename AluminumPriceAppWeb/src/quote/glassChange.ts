// One glass choice for many windows of a quotation: written in the window's own specification (drawing, item, PDF,
// production), in the details text and, when asked, in the price. EKLIEN windows take glass from the EKLIEN list.
import type { LineItem, Profile } from "../types";
import type { GlassAppearance, GlassCoating, GlassPane as SpecPane, GlassSpec, RfqItem } from "../rfq/types";
import type { CostingSettings, GlassBuild, GlassType } from "../production/types";
import { emptyGlassSpec, setConstruction } from "../rfq/glass";
import { numberedGlass, setGlassOverride } from "../rfq/layout";
import { buildCode, buildFromGlazing, defaultBuild, findGlassConfig, glassTypeShort } from "../production/glassRules";
import { lineProductionSeries } from "../production/matching";
import { applyEklienToLine, EKLIEN_GLASS, findEklienSeries, type EklienGlassOptionId } from "./eklienPricing";
import { blindsPrice } from "./blinds";
import { analyzeProfileName } from "./profileSpec";
import { parseLooseNumber } from "./pricing";
import { withSubtotal } from "./windowLine";

export type GlassChoice = {
  typeId: string;
  /** Unset = every window keeps the build-up of its own series. */
  build?: { outer: string; gapMm: number; inner: string };
  tempered: boolean;
  argon: boolean;
  /** ₪ per m² of the window added to the price, before VAT; 0 = the price stays. */
  addPerM2: number;
};
/** Glass of the EKLIEN windows; "standard" = the series' own. */
export type EklienGlassChoice = { glassId: string; options: EklienGlassOptionId[] };
export type GlassContext = { profiles: Profile[]; settings: Pick<CostingSettings, "glassTypes" | "glassConfigs">; newId: () => string };

const profileOf = (line: LineItem, profiles: Profile[]) =>
  profiles.find((p) => p.id === line.profileId) ?? (line.profileName ? profiles.find((p) => p.name === line.profileName) : undefined);

/** Windows and doors only: pergolas, railings and services keep what they have. */
export function hasGlass(line: LineItem, profiles: Profile[]): boolean {
  if (line.eklien) return true;
  const spec = profileOf(line, profiles)?.spec ?? (line.profileName ? analyzeProfileName(line.profileName) : undefined);
  if (line.configuration && line.configuration.openingType !== "custom") return true;
  return spec?.category === "window" || spec?.category === "door" || spec?.category === "fixed";
}

/** The build-up the choice gives this window; undefined when its series has none on file. */
export function buildForLine(line: LineItem, choice: GlassChoice, ctx: GlassContext): GlassBuild | undefined {
  let build: GlassBuild | undefined;
  if (choice.build) {
    const { outer, gapMm, inner } = choice.build;
    build = gapMm > 0 ? { outer: { thickness: outer, typeId: choice.typeId }, gapMm, inner: { thickness: inner, typeId: "clear" }, spacer: "aluminum" } : { outer: { thickness: outer, typeId: choice.typeId } };
  } else {
    const spec = profileOf(line, ctx.profiles)?.spec;
    const cfg = findGlassConfig(ctx.settings.glassConfigs, lineProductionSeries(line, ctx.settings.glassConfigs.map((g) => g.series), spec));
    build = buildFromGlazing(spec?.glazing, choice.typeId) ?? (cfg ? defaultBuild(cfg, choice.typeId) : undefined);
  }
  if (!build) return undefined;
  return {
    ...build,
    outer: { ...build.outer, ...(choice.tempered ? { tempered: true } : {}) },
    ...(build.inner ? { inner: { ...build.inner, ...(choice.tempered ? { tempered: true } : {}) }, ...(choice.argon ? { argon: true } : {}) } : {}),
  };
}

const TYPE_LOOK: Record<string, { appearance: GlassAppearance; tint?: string; coatings?: GlassCoating[] }> = {
  clear: { appearance: "clear" },
  low_e: { appearance: "clear", coatings: ["low_e"] },
  anti_sun: { appearance: "clear", coatings: ["solar_control"] },
  frosted: { appearance: "frosted" },
  grey: { appearance: "tinted", tint: "אפור" },
  bronze: { appearance: "tinted", tint: "ברונזה" },
  reflective: { appearance: "reflective" },
};

const pane = (thickness: string): SpecPane => (/^\d+(\.\d+)?$/.test(thickness) ? { thicknessMm: Number(thickness), note: "" } : { thicknessMm: null, note: thickness });
const paneThickness = (p: SpecPane | undefined) => (p?.thicknessMm != null ? String(p.thicknessMm) : p?.note.trim() ?? "");

export function specOfGlass(typeId: string, build: GlassBuild | undefined, types: GlassType[], opts: { tempered?: boolean; argon?: boolean } = {}): GlassSpec {
  const look = TYPE_LOOK[typeId];
  const tempered = build?.outer.tempered ?? opts.tempered;
  const laminated = [build?.outer, build?.inner].some((p) => p?.thickness.includes("+"));
  const base: GlassSpec = {
    ...emptyGlassSpec(),
    treatment: laminated ? (tempered ? "tempered_laminated" : "laminated") : tempered ? "tempered" : "unspecified",
    appearance: look?.appearance ?? "custom",
    appearanceNote: look ? "" : types.find((t) => t.id === typeId)?.name ?? typeId,
    tintColor: look?.tint ?? "",
    coatings: look?.coatings ?? [],
  };
  if (!build) return base;
  const spec = setConstruction(base, build.inner ? "double" : "single");
  return {
    ...spec,
    panes: [build.outer, ...(build.inner ? [build.inner] : [])].map((p) => pane(p.thickness)),
    cavities: build.inner ? [{ widthMm: build.gapMm ?? null, fill: build.argon ? "argon" : "air", fillNote: "" }] : [],
  };
}

/** Production's build-up of a specification whose panes are all known; undefined leaves production's own defaults. */
export function buildFromSpec(s: GlassSpec | undefined, types: GlassType[]): GlassBuild | undefined {
  if (!s || (s.construction !== "single" && s.construction !== "double") || s.panes.length !== (s.construction === "double" ? 2 : 1)) return undefined;
  const thick = s.panes.map(paneThickness);
  if (thick.some((t) => !/^\d+(\.\d+)?(\+\d+(\.\d+)?)?$/.test(t))) return undefined;
  if (s.construction === "double" && !s.cavities[0]?.widthMm) return undefined;
  const has = (id: string) => types.some((t) => t.id === id);
  const id = s.coatings.includes("low_e")
    ? "low_e"
    : s.coatings.includes("solar_control")
      ? "anti_sun"
      : s.appearance === "custom"
        ? types.find((t) => t.name === s.appearanceNote.trim())?.id ?? "clear"
        : Object.keys(TYPE_LOOK).find((k) => !TYPE_LOOK[k].coatings && TYPE_LOOK[k].appearance === s.appearance && (TYPE_LOOK[k].tint ?? "") === s.tintColor.trim()) ?? "clear";
  const typeId = has(id) ? id : "clear";
  const tempered = s.treatment === "tempered" || s.treatment === "tempered_laminated" ? { tempered: true } : {};
  const outer = { thickness: thick[0], typeId, ...tempered };
  if (s.construction === "single") return { outer };
  return { outer, gapMm: s.cavities[0].widthMm!, inner: { thickness: thick[1], typeId: "clear", ...tempered }, spacer: "aluminum", ...(s.cavities[0].fill === "argon" ? { argon: true } : {}) };
}

/** "6-12-6 מ״מ · גז ארגון": the known build-up without slashes, which a right-to-left PDF line shows out of order. */
export function makeupText(s: GlassSpec): string {
  const thick = s.panes.map(paneThickness);
  if (!thick.length || thick.some((t) => !t) || s.cavities.some((c) => c.widthMm == null)) return "";
  return `${thick.map((t, i) => (i ? `${s.cavities[i - 1].widthMm}-${t}` : t)).join("-")} מ״מ${s.cavities.some((c) => c.fill === "argon") ? " · גז ארגון" : ""}`;
}

/** Short customer wording: "זכוכית: בידודית 6-12-6 מ״מ · Low-E · מחוסמת". */
export function glassText(typeId: string, build: GlassBuild | undefined, types: GlassType[], opts: { tempered?: boolean } = {}): string {
  const name = glassTypeShort(typeId, new Map(types.map((t) => [t.id, t]))) || "שקופה";
  const plain = build && buildCode({ ...build, outer: { ...build.outer, tempered: false }, ...(build.inner ? { inner: { ...build.inner, tempered: false } } : {}) });
  return `${GLASS_LINE} ${[plain ? `${build!.inner ? "בידודית " : ""}${plain} מ״מ` : "", name, build?.outer.tempered ?? opts.tempered ? "מחוסמת" : "", build?.argon ? "גז ארגון" : ""].filter(Boolean).join(" · ")}`;
}
export const GLASS_LINE = "זכוכית:";
export const withoutGlassLine = (details: string | undefined) =>
  (details ?? "")
    .split("\n")
    .filter((l) => !l.trim().startsWith(GLASS_LINE))
    .join("\n");

/** The whole window in this glass: glass chosen earlier for single sections is replaced too. */
function withSpec(cfg: RfqItem, glassSpec: GlassSpec, glass = ""): RfqItem {
  let layout = cfg.layout;
  for (const g of numberedGlass(layout)) if (g.glass.override) layout = setGlassOverride(layout, g.glass.id, undefined);
  return { ...cfg, layout, glassSpec, glass };
}

export function withGlass(line: LineItem, choice: GlassChoice, ctx: GlassContext): LineItem {
  const types = ctx.settings.glassTypes;
  const build = buildForLine(line, choice, ctx);
  const text = glassText(choice.typeId, build, types, choice);
  const addons = line.addons.filter((a) => !a.glassUpgrade);
  if (choice.addPerM2 > 0)
    addons.push({ id: ctx.newId(), name: "תוספת לזכוכית שנבחרה", price: String(blindsPrice(choice.addPerM2, line.widthCm, line.heightCm)), checked: true, glassUpgrade: true, ratePerM2: choice.addPerM2 });
  return withSubtotal({
    ...line,
    addons,
    details: [text, withoutGlassLine(line.details).trim()].filter(Boolean).join("\n"),
    ...(line.configuration ? { configuration: withSpec(line.configuration, specOfGlass(choice.typeId, build, types, choice)) } : {}),
  });
}

/** The specification of an EKLIEN glass, so the drawing and the PDF card say the same as the calculator. */
function eklienSpec(choice: EklienGlassChoice, standard: string): { spec: GlassSpec; text: string } {
  const glass = EKLIEN_GLASS.find((g) => g.id === choice.glassId);
  const name = glass?.name ?? standard;
  const m = /^(\d+)\+(\d+)A\+(\d+)(?:\+(\d+)A\+(\d+))?$/.exec(name);
  const laminated = /^lam-/.test(choice.glassId);
  const fill = choice.options.includes("argon") ? ("argon" as const) : ("air" as const);
  let spec: GlassSpec = {
    ...emptyGlassSpec(),
    appearance: choice.options.includes("frosted") ? "frosted" : "clear",
    coatings: choice.options.includes("lowE") ? ["low_e"] : [],
    treatment: laminated ? "laminated" : "unspecified",
  };
  spec = setConstruction(spec, laminated ? "single" : m?.[4] || choice.glassId === "triple" ? "triple" : "double");
  if (m) {
    const n = m.slice(1).filter(Boolean).map(Number);
    spec = { ...spec, panes: n.filter((_, i) => i % 2 === 0).map((t) => ({ thicknessMm: t, note: "" })), cavities: n.filter((_, i) => i % 2 === 1).map((w) => ({ widthMm: w, fill, fillNote: "" })) };
  } else if (!laminated && fill === "argon") spec = { ...spec, cavities: spec.cavities.map((c) => ({ ...c, fill })) };
  return { spec, text: m ? "" : name };
}

export function withEklienGlass(line: LineItem, choice: EklienGlassChoice): LineItem {
  const series = line.eklien && findEklienSeries(line.eklien.seriesId);
  if (!line.eklien || !series) return line;
  const { spec, text } = eklienSpec(choice, series.standardGlass);
  const cfg = { ...line.eklien, glassId: choice.glassId, glassOptions: choice.options, blindsGlass: undefined };
  const configuration = line.configuration && withSpec(line.configuration, line.eklien.uv ? { ...spec, coatings: [...spec.coatings, "uv"] } : spec, text);
  return withSubtotal(applyEklienToLine({ ...line, configuration }, cfg, parseLooseNumber));
}

export function changeGlass(items: LineItem[], ids: ReadonlySet<string>, choice: { glass?: GlassChoice; eklien?: EklienGlassChoice }, ctx: GlassContext): LineItem[] {
  return items.map((it) => {
    if (!ids.has(it.id)) return it;
    if (it.eklien) return choice.eklien ? withEklienGlass(it, choice.eklien) : it;
    return choice.glass ? withGlass(it, choice.glass, ctx) : it;
  });
}

/** The glass was edited in the window's own specification: a details line written for the glass before it goes. */
export function afterGlassEdit(before: RfqItem | undefined, line: LineItem): LineItem {
  if (!line.details?.includes(GLASS_LINE) || JSON.stringify([before?.glassSpec, before?.glass]) === JSON.stringify([line.configuration?.glassSpec, line.configuration?.glass])) return line;
  return { ...line, details: withoutGlassLine(line.details) };
}
