// Turns the JSON exported by export-sto.ps1 into the bundled production catalog
// (src/production/data/klilCatalog.json). Raw formulas are kept exactly as written in Alumin-Packer;
// typos are repaired at runtime by src/production/formula.ts so every fix is visible and tested.
//
// Usage: node scripts/alumin-packer/build-catalog.mjs packer.json [out.json]
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const [, , input, outArg] = process.argv;
if (!input) {
  console.error("usage: node build-catalog.mjs <packer.json> [out.json]");
  process.exit(1);
}
const here = dirname(fileURLToPath(import.meta.url));
const out = outArg ?? resolve(here, "../../src/production/data/klilCatalog.json");

const raw = JSON.parse(readFileSync(input, "utf8").replace(/^﻿/, ""));
const live = (rows) => (Array.isArray(rows) ? rows : rows ? [rows] : []).filter((r) => r.GCRecord == null);
const text = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
const supplier = (v) => (/alumil/i.test(String(v ?? "")) ? "Alumil" : text(v) ? "קליל" : "");

const seriesById = new Map(live(raw.sedra).map((s) => [s.OID, text(s.Name)]));

const profiles = live(raw.makat)
  .filter((m) => seriesById.has(m.sedra))
  .map((m) => ({
    id: `p${m.OID}`,
    series: seriesById.get(m.sedra),
    makat: text(m.Name).replace(/^0+(?=\d{4})/, ""),
    name: text(m.Profile),
    weightGm: Number(m.WeightPerMeter) || 0,
    supplier: supplier(m.Manufacturer),
  }));
const profileIds = new Set(profiles.map((p) => p.id));

const parts = live(raw.part);
const glass = live(raw.glass);
const templates = live(raw.window)
  .filter((w) => seriesById.has(w.sedra))
  .map((w) => ({
    id: `t${w.OID}`,
    series: seriesById.get(w.sedra),
    name: text(w.Name).replace(/^\*+|\*+$/g, "").trim(),
    notes: text(w.Notes),
    parts: parts
      .filter((p) => p.window === w.OID && profileIds.has(`p${p.makat}`))
      .sort((a, b) => a.OID - b.OID)
      .map((p) => ({ profileId: `p${p.makat}`, label: text(p.Name), eq: text(p.Equation), qty: Number(p.Quantity) || 0 })),
    glass: glass
      .filter((g) => g.window === w.OID)
      .sort((a, b) => a.OID - b.OID)
      .map((g) => ({
        label: text(g.Name),
        eqW: text(g.EquationWidth),
        eqH: text(g.EquationHeight),
        qty: Number(g.Quantity) || 0,
        note: text(g.Color),
      })),
  }))
  // Templates without any profile were never finished in Alumin-Packer.
  .filter((t) => t.parts.length > 0);

const accessories = live(raw.extra)
  .filter((e) => seriesById.has(e.sedra))
  .map((e) => ({
    id: `a${e.OID}`,
    series: seriesById.get(e.sedra),
    // Alumin-Packer stores the catalog number in Name and the description in Profile.
    makat: text(e.Name).replace(/^0+(?=\d{4})/, ""),
    name: text(e.Profile),
    supplier: supplier(e.Manufacturer) || "קליל",
  }));

const catalog = {
  source: "Alumin-Packer (sto.mxs)",
  exportedAt: new Date().toISOString().slice(0, 10),
  series: [...new Set(profiles.map((p) => p.series))].sort(),
  profiles,
  templates,
  accessories,
};
writeFileSync(out, JSON.stringify(catalog));
console.log(
  `profiles ${profiles.length}, templates ${templates.length}, accessories ${accessories.length} -> ${out}`
);
