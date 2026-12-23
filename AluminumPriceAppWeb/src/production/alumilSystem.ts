// Alumil data from Alumil Connect (technical catalogues + the Profiles list), built by scripts/alumil/build.py.
// A layer over the Alumin-Packer catalog like klilSystem.ts: the profiles of the catalogued Alumil series with their
// catalogue weights and bar lengths, and the typologies of the catalogue's "Profile cuttings" tables as templates —
// every piece carries its cut (90° / 45°) and the catalogue page it comes from (TemplatePart.cut.source).
import data from "./data/alumilSystem.json";
import type { KlilCatalog, ProfileDef, TemplateDef } from "./types";

export type AlumilInfo = {
  series: string;
  /** Use in Alumil Connect (TRACK PROFILE, SASH PROFILE…). */
  use: string;
  /** Makat as Alumil Connect lists it (some carry an "M" suffix). */
  connectMakat: string | null;
  weightGm: number;
  ixCm4: number;
  iyCm4: number;
  /** Page of the catalogue's profile index. */
  page: number;
  barMm: number | null;
};

type AlumilSystemData = {
  source: string;
  catalogs: Record<string, string>;
  info: Record<string, AlumilInfo>;
  newProfiles: ProfileDef[];
  templates: TemplateDef[];
};

export const ALUMIL_SYSTEM = data as unknown as AlumilSystemData;

/** Catalogue data of an Alumil makat ("s384" / "S384"). */
export const alumilInfo = (makat: string | undefined | null): AlumilInfo | undefined =>
  ALUMIL_SYSTEM.info[String(makat ?? "").replace(/\s+/g, "").toUpperCase()];

/** Adds the catalogued Alumil series (profiles and typology templates) to the catalog. */
export function withAlumilSystem(seed: KlilCatalog): KlilCatalog {
  const have = new Set(seed.profiles.map((p) => p.id));
  const profiles = ALUMIL_SYSTEM.newProfiles.filter((p) => !have.has(p.id));
  return {
    ...seed,
    series: [...new Set([...seed.series, ...profiles.map((p) => p.series)])],
    profiles: [...seed.profiles, ...profiles],
    templates: [...seed.templates, ...ALUMIL_SYSTEM.templates],
  };
}
