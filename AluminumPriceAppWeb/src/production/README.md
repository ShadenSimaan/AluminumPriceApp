# Production & costing (ייצור ועלויות)

Internal module: project costing and profitability, glass order, hardware order and profile cutting
optimisation for a saved quotation. Nothing here is passed to customer documents — the customer PDF
only receives glass *names and descriptions* (`toCustomerPdfPayload`, tested in
`__tests__/productionPdf.test.ts`).

## Layers

| Layer | Where | Editable |
|---|---|---|
| Kalil technical catalog: 686 profiles (makat, g/m), 104 window/door templates (cutting + glass formulas), 153 accessories | `data/klilCatalog.json` (generated) | read-only |
| Price list & specs: glass types, glass build-ups per series, kg prices, shutters, screens, labour, cutting settings, hardware rules, accessory prices, profile corrections, custom/edited templates | `AppState.production.settings` | מחירון ייצור page |
| Per-quotation project: template per line, glass type, shutter/screen, sub-dimensions, glass edits, hardware edits, extra costs, suppliers | `AppState.production.projects[quoteId]` | ייצור ועלויות page |

Edited catalog templates are stored as a copy with the same id, so "reset to original" is always possible.

## Files

- `formula.ts` — safe evaluator for Alumin-Packer formulas (`L/2-14`, `(L-110)/2-120`, `H1-72.5`), with
  reported repairs of typos found in the original data (`L.2` → `L/2`, `(L110)` → `(L-110)`, `2L` → `2*L`, …).
- `matching.ts` — suggests a template per line from series, opening type and sash count.
- `compute.ts` — the cost engine (pure): pieces, glass rows, hardware, cutting plans, totals, missing data.
- `cutting.ts` — 1-D bar optimisation (best of First-Fit-Decreasing and max-fill subset-sum), kerf and end trims.
- `pdf/` — glass order, hardware order, cutting list and cost report PDFs + CSV.
- `ProductionPage.tsx`, `CostCatalogPage.tsx` — UI.

## Refreshing the catalog from Alumin-Packer

The Alumin-Packer database (`sto.mxs`, an encrypted Access file; password in its README.txt) holds the
data. Requires the Microsoft Access Database Engine (ACE OLEDB).

```powershell
powershell -ExecutionPolicy Bypass -File scripts/alumin-packer/export-sto.ps1 -Source "<path>\Alumin-Packer\sto.mxs" -Out packer.json
node scripts/alumin-packer/build-catalog.mjs packer.json
```

## Known data gaps (shown in the app as "לאימות" / "חסר")

- Kalil purchase prices per kg exist only for the series supplied (2600, 4300, 4400, 4900, 5300, 5600, 7300, 7600, 7800).
- Hardware: Alumin-Packer lists Kalil accessory part numbers for series 1700, 4300 and 7300 only, without
  prices or per-window quantities. Default rules use standard counts and are marked unverified.
- Several templates have no glass formula (mostly 1700 / 4300); their glass rows ask for manual sizes.
- Lock rods 3685 / 5965 have no cut length in the source data (`+` / `*`) and are left out of the cutting plan.
