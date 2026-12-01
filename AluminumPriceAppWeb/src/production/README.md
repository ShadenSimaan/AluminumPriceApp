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

## Price profiles → production (quote/profileSpec.ts)

Each price profile (מחירון, priced per m²) carries a `spec`: product type, series (+ second series),
opening system, glass / screen / shutter / box, glazing, configuration extras, and
`production: { series, templateIds }` — the Alumin-Packer templates this profile is built from.

- On the first load after the update every free-text profile is read into a spec and renamed
  consistently (`7300 חלון הזזה — זכוכית, רשת ותריס אור`); the old text stays in `originalName` and can be
  restored from the catalog page. Later, new profiles get a spec but keep the name as typed.
- The cost engine uses the line's profile spec first: only the linked templates are candidates, and
  the series/opening come from the spec when the line has no drawing. Service, pergola and railing
  profiles are not asked for a cutting template.
- Series with no templates in Alumin-Packer (7500, 2600, 1600, S560; 5500 is linked through 4500) are
  reported in the catalog's analysis panel until a template is added in מחירון ייצור.
- Alumil "9960" in the old price list is the SMARTIA M9660 system.

## Glass sizes and build-ups (glassRules.ts)

- A template without a glass formula gets glass sizes from the series rule (`GLASS_DEDUCTIONS`), e.g. 7300
  sliding: `L/2-91 × H-172`. The rules are taken from the glass formulas in Alumin-Packer; Kalil's public
  catalogs give glazing ranges and beads but no glass deductions. Rows from a rule with a different leaf count
  (or a sliding door using the window rule) are marked "לאימות".
- Every glass row has a build-up (outer pane / gap + spacer + argon / inner pane; per pane thickness incl.
  laminated 4+4, glass type and tempered). Set per row or for the whole order on the glass tab. The total
  thickness is checked against the series glazing range (`GLAZING_RANGE`).
- Glass types marked `supplierOnly` (frosted, grey, bronze, reflective) are offered on supplier orders but are
  not listed on the customer quote's glass options page.

## Accessories — Graziani (graziani.ts)

- `data/grazianiCatalog.json` + `public/graziani/*.jpg`: 688 items (number, description, catalog section,
  photo) extracted from the Graziani catalog PDF with `scripts/graziani/extract.py` and `build-catalog.py`.
- `GRAZIANI_RULES`: accessories per series and opening (1700, 4300, 4500, 4900, 5500, 7000, 7300, 9000/9200)
  with counts per window / sash / leaf beyond the first / metre of sash or glass perimeter, and glazing
  gaskets per glass thickness. All start unverified. Saved settings get them once (`hardwareRulesVersion`);
  the first untouched Alumin-Packer defaults are replaced, the user's own rules stay.
- The hardware order PDF shows each item's photo, number, quantity and which quotation items use it, plus a
  per-item breakdown. Bauhaus series (5600, 7600, 2600) and Alumil are not in the Graziani catalog.

## Glass per series and glass prices (glassRules.ts, מחירון ייצור)

- `BUNDLED_GLASS_CONFIGS`: build-up per series. The workshop's own (1700, 7000, 7300, 7600, 5600, 4400, 4300, 4900)
  plus researched ones marked `verified: false` (1600, 2600, 4500, 5500, 7500, 7800, 9000, 9200, S350, S560, M9660,
  and "מעקה" = laminated 6+6 per ת״י 1142). Saved settings get the new series once (`glassConfigsVersion`).
- Glazing ranges (`GLAZING_RANGE`) come from the manufacturers' series pages (klil.co.il, alumil.com).
- `DEFAULT_GLASS_PRICES`: ₪/m² per pane thickness + insulated assembly, tempering, warm edge, argon. Calibrated so
  clear 4-6-4 = ₪140 (the clear glass price already in the price list); unverified until the factory list is entered.
  A coated type adds (its price − clear price). A series row's "מחיר ספק בפועל" overrides the list for that build-up.
- The glass of a line: the line's own build-up → the glass named on the price profile (`spec.glazing`, e.g.
  "בטחון 4+4") → the series build-up.
- Glass size rules for series without an Alumin-Packer glass formula are estimates (`estimated: true`, rows marked
  "לאימות"): 7500 from the 7300 sash, 9000/9200 from template t100's sash lengths. 2600, 1600, S560 and the 4900
  doors have no formula — their rows ask for sizes by hand.

## Glass orders to the factory (glassOrders.ts, GlassOrdersPage.tsx)

- Sidebar "הזמנת זכוכית": approved jobs, orders (`production.glassOrders`, numbered ז-0001…), glass factories
  (`production.glassSuppliers`). An order copies the job's glass rows at creation, so a sent order does not change
  when the quotation does ("טעינה מחדש מהעבודה" reloads on purpose).
- Line price: agreed price on the line → series factory price → price list. PDF for the factory (with or without
  prices), CSV, and WhatsApp with the PDF.

## Aluminium in whole bars, profile order, accessories (Dec 2026)

- Profiles are bought as whole bars (6 m unless set per profile). Each makat's bars come from the cutting plan;
  their cost, kg and bar count are shared among the lines in proportion to the length each line cuts from that
  makat (`ProfilePiece.barShare/boughtKg/boughtCost`, `LineCosting.aluminumBars/aluminumBoughtKg`). The items tab
  shows it per piece.
- Tab "הזמנת פרופילים" (`profileOrder.ts`, `ProfileOrderTab.tsx`): bars per makat split by supplier
  (קליל / אלומיל), colour, bar corrections and extra bars (`ProjectRecord.profileEdits/extraProfiles`), PDF per
  supplier (with or without prices) and Excel.
- Accessory order PDF is arranged by supplier → catalog section, with photos. Add-ons ticked on the quotation
  (motor, mechanism…) join the order (`HardwareNeed.fromQuote`); a motor is sized to its window.

## Shutter motors (quote/shutterMotors.ts)

- `AppState.shutterMotors`: slat weight, roll allowance, safety factor and motor classes (Nm, kg lifted, tube,
  Somfy/Nice models, purchase and sale price for Somfy/Nice and economy motors). Edited in קטלוג.
- In the item editor an add-on whose name contains "מנוע" is priced from the window size (unless typed by hand,
  `Addon.priceManual`); "סיני" = economy class.

## Templates ↔ catalog scan (catalogScan.ts)

- `PROFILE_CORRECTIONS` fixes data the data itself proves wrong (makat 5922 in 9000 = 209 g/m as in 7600).
- Plastic parts without weight are not costed as aluminium.
- Price profiles are re-linked once (`PROFILE_LINK_VERSION`) when not confirmed by hand: with two series named,
  the one with templates of the profile's kind wins (4400/4500 smoke-release top-hung → 4500 t34/t37).
- The scan panel in מחירון ייצור lists doubtful weights, unreadable/empty formulas, company/series mismatches,
  profiles without fitting templates and missing kg prices.
