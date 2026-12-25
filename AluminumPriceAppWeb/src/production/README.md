# Production & costing (ייצור ועלויות)

Internal module: project costing and profitability, glass order, hardware order and profile cutting
optimisation for a saved quotation. Nothing here is passed to customer documents — the customer PDF
only receives glass *names and descriptions* (`toCustomerPdfPayload`, tested in
`__tests__/productionPdf.test.ts`).

## Layers

| Layer | Where | Editable |
|---|---|---|
| Kalil technical catalog: 686 profiles (makat, g/m), 104 window/door templates (cutting + glass formulas), 153 accessories | `data/klilCatalog.json` (generated) | read-only |
| Price list & specs: glass types, glass build-ups per series, kg prices, shutters, screens, labour, cutting settings, hardware rules, accessory prices, profile corrections, custom/edited templates | `AppState.production.settings` | the settings of the page that uses each one (see CostSettingsPanels.tsx below) |
| Per-quotation project: template per line, glass type, shutter/screen, sub-dimensions, glass edits, hardware edits, extra costs, suppliers | `AppState.production.projects[quoteId]` | ייצור ועלויות page |

Edited catalog templates are stored as a copy with the same id, so "reset to original" is always possible.

## Files

- `formula.ts` — safe evaluator for Alumin-Packer formulas (`L/2-14`, `(L-110)/2-120`, `H1-72.5`), with
  reported repairs of typos found in the original data (`L.2` → `L/2`, `(L110)` → `(L-110)`, `2L` → `2*L`, …).
- `matching.ts` — suggests a template per line from series, opening type and sash count.
- `compute.ts` — the cost engine (pure): pieces, glass rows, hardware, cutting plans, totals, missing data.
- `cutting.ts` — 1-D bar optimisation (best of First-Fit-Decreasing and max-fill subset-sum), kerf and end trims.
- `cutShapes.ts` + `data/klilCutSheets.ts` — cutting shape (צורת חיתוך), L/H direction and position of every piece,
  from the Klil catalog tables; `CutShapeSvg.tsx` draws it (see "Cutting shapes" below).
- `pdf/` — glass order, hardware order, cutting list and cost report PDFs + CSV.
- `ProductionPage.tsx` — items, costs and profit of one job. It holds no settings.
- `CostSettingsPanels.tsx` — the editable prices and rules, each shown only on the page that uses it: aluminium →
  הגדרות פרופילים; hardware rules and screens → הגדרות פרזול; shutters → מחירון מנועים ותריסים; cutting, templates and
  divisions → הגדרות חיתוך; labour and default expenses → הגדרות. Glass settings live in `GlassOrdersPage.tsx`.
- `missingNeeds.ts`, `missingData.ts`, `MissingDataDialog.tsx`, `useMissingData.tsx` — השלמת נתונים: `computeProject` lists what it lacks
  (`needs`), a pop-up asks for it on the page where it is missing, and `applyMissing` stores each answer on the job,
  the template or the price list, then fills the unsized rows of the job's draft glass orders.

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
  reported in the catalog's analysis panel until a template is added in הגדרות חיתוך.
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
- `CATALOG_RULES` (catalogRules.ts): the series Graziani does not cover — Klil 1600, 2600, 4400, 5600, 7500, 7600 from
  the Klil technical catalogues, Alumil M9660 and S350 from Alumil's. Each rule names its catalogue page; all start
  unverified. `when` limits a rule by sash size, leaves, screen or divisions; `whole` rounds to whole pieces.
- Version 3 of the saved rules adds them only to a series + opening that has no rules yet, and restores the glass
  thickness ranges that version 2 lost. The S560 has no catalogue here, so it has no rules.
- `derivedPrices` (priceLists.ts): wheels listed as a set of four are priced per wheel; Graziani items with an
  equivalent on the Klil list take its price, and the source text says so.

## Cutting templates from the catalogues (catalogTemplates.ts)

- Klil 1600, 5600, 7500, 7600 and Alumil M9660 templates with the catalogue page in the notes. A part's `when` limits
  it to a range of opening sizes (lock rods of the tilt-turn windows).
- A template that needs H1/H2… is only suggested when the drawing has those divisions.

## Glass per series and glass prices (glassRules.ts, הגדרות זכוכית)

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
- This page is the only place glass is ordered: the production page's glass tab only shows the job's totals and
  links to its orders (the old per-job glass PDF/CSV is gone, so there is one order file per job).
- The factory PDF writes the build-up as numbers in columns חוץ | מרווח | פנים (e.g. "6 Low-E | 10 | 5"; T =
  tempered, Ar = argon, BL/WE = spacer), with "הסברים וקיצורים" and "הצהרה" at the end.
- The home shows every approved job; "בחירה מרשימת הלקוחות" opens the full customer list (columns and order as on the customers page) to show one customer's quotations (same on every order page and the cutting page). "הגדרות זכוכית" holds every glass
  setting — factories, glass types, build-up per series, price list by pane, profile ↔ glass links — in one place. UI flag: `ui.glassSettings`.

## Order pages (Dec 2026)

- Sidebar group "הזמנות לספקים": הזמנת זכוכית (GlassOrdersPage), הזמנת פרופילים and פרזול ואביזרים (both
  JobOrdersPage, `kind`). Each: customer picker (CustomerPicker.tsx) → job → order, and a settings view holding the
  prices that feed it (glass: everything glass; profiles: kg prices + makat list; hardware: rules + accessory prices).
  There is no general price-list page any more; labour and default expenses are in the app's הגדרות.
- ייצור ועלויות keeps only items/templates and costs, plus a strip linking the job to its orders and cutting list.
  It opens on the customer list (CustomerTable in CustomerPicker.tsx) → that customer's quotations → the job; back
  returns to the customer's quotations, and the job's quotation dropdown lists only that customer's quotations.
- Every job order page (glass included) has the same header: back, job, the זכוכית / פרופילים / פרזול / מנועים / חיתוך
  switch (jobSwitches.ts) and ייצור ועלויות; the exports sit in the order's own section header.
- Makat drawings: public/profiles/*.png + data/profileImages.json, exported from Alumin-Packer (Makat.Image,
  Extra.Image) by scripts/alumin-packer/export-images.ps1. Used in the profile order table and PDF, the price lists,
  and as the hardware photo when an accessory has none (makatImageUrl in profileImages.ts).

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

## Shutter motors (quote/shutterMotors.ts) — Open Art

- Weight = width (m) × height (m) × 15 kg/m² (`kgPerM2`). The smallest capacity that carries it is chosen from the
  Open Art list (16 kg ₪517 … 240 kg ₪1,999, before VAT) and its price counts once per motor. Heavier than the
  largest motor → no price, flagged "לתמחור ידני" (item editor, costing issue, motor order).
- Customer price of a motor add-on = factory price + `markup` (₪ per motor). Every add-on whose name contains
  "מנוע" is priced this way unless its price was typed for the line (`Addon.priceManual`).
- `autoAdd`: choosing a price profile with a roller shutter (spec.shutter roller/unspecified, or a shutter box) ticks
  the motor add-on (the non-"סיני" one first; a line add-on `addonName` when none exists). Only when the profile
  changes, so editing a line where the motor was unticked keeps it unticked.
- Old torque-class settings (no `capacities`) are replaced by the Open Art defaults on load.
- Settings: הזמנת מנועים ← מחירון מנועים (קטלוג links there).

## Motor orders and the cutting page (Dec 2026)

- Sidebar "הזמנת מנועים" (JobOrdersPage kind "motors", `motorOrder.ts`, `MotorOrderTab.tsx`): one row per ticked motor
  add-on with size, weight, capacity (auto or chosen), quantity, cable side, control, notes
  (`ProjectRecord.motorEdits/motorNotes`); PDF for the factory (with/without prices) and Excel.
- Sidebar "חיתוך פרופילים" (kind "cutting", `CuttingView.tsx`): the cutting plan per series → per makat with the
  drawing, bars to scale with lengths and item numbers, and the length check list. Removed from ייצור ועלויות.
  "הגדרות חיתוך" moved there from the former מחירון ייצור page.
- Cutting PDF (`buildCuttingPdf`): KPI tiles, summary per makat with drawings, how-to-read legend, per series →
  makat card (drawing, bars, utilisation, waste, reusable), bars drawn right-to-left (trim, pieces with length and
  item number, kerf, green reusable / orange waste offcut, used/offcut/waste per bar), a tick list of lengths, then the
  item key and the pieces of each item.

## Klil professional centre (klilSystem.ts, scripts/klil-system) — Dec 2026

Data of system.klil.co.il (public endpoints, no login needed) layered over the Alumin-Packer catalog, under the
user's own edits:
- `crawl.py <dir>` reads every series of the profile and accessory catalogs (makat, name, weight, picture, PDF/DWG)
  and each profile's detail popup (bar length, section area, inertia, compatible series).
- `build.mjs <dir>` writes `data/klilSystem.json`: official data per makat, Klil weights that differ (only when the
  weight agrees with the section area, ≈ 2.7 g/m per mm²), bar lengths, profiles of Klil window/door series the
  app lacked (2600, 1600, 7800, 5800, BASIC, SKY, ZeroLine, Belgi Plus…) and missing makats of existing series, the
  2600 accessories, and the 2600 lift-and-slide templates (`templates2600.mjs`, read from the series catalog
  Files/2600.pdf, chapter ב; reinforced interlock options are in each template's notes).
- `images.py <dir>` downloads the pictures into `public/klil` (drawings: cropped 800 px grey PNG; photos: JPEG)
  and writes `data/klilImages.json`. `bundledMakatImageUrl` prefers them over the Alumin-Packer drawing.
- Makats the site has no picture for: `catalog_pictures.py <dir> <pages> <ocr.json>` cuts the drawing above each
  makat label out of a series catalog's profile chapter (pages rendered at ~4000 px with the Windows PDF renderer,
  labels read with the Windows OCR engine, en-US is enough for digits) into `<dir>/catalog`; check its review
  sheets, then `images.py <dir> --catalog-only` adds them as `public/klil/catalog-<makat>.png`. Done for the 1700
  catalog (Files/1700_20250304151216901.pdf, pages 75–88) and 4400 (Files/4400.pdf, pages 95–101); the 4500 and
  9000 catalogs only have small table icons, and Klil publishes no catalog for 7000, 2000 or the monoblocks.
- A makat whose Alumin-Packer name is another item on the Klil site keeps its own data and drawing; the catalog
  scan lists it ("באתר קליל המק״ט הזה הוא …"). Klil weights show in the scan as corrections.

## Supplier accessory price lists (priceLists.ts, scripts/price-lists) — Dec 2026

The Klil accessories price list (15/01/2026) and the Alumil price list of הפרופיל אלומיניום חיפה, bundled as
`data/accessoryPriceLists.json`:
- `klil_lookup.py <klil.xlsx>` asks the Klil site search for the name and picture of each makat (list code = makat +
  2-digit colour suffix: 108036 = 1080 black) → `klil-lookup.json`.
- `alumil_pictures.py <alumil.xlsx> <catalog-dir>` cuts each Alumil code's picture out of the technical catalogues
  (S350, M9660, M630, S650 in `AluPrice\Catalogs\Alumil`): the typology accessory tables (row between the table
  rules, text removed) and the accessory cards → `public/accessories/alumil`.
- `build.py <klil.xlsx> <alumil.xlsx>` prices the matching catalog items (same makat and series) and adds the rest
  as new items `pl-k-<series>-<makat>` / `pl-a-<series>-<code>`, one per series: Klil series from the Klil centre
  pages, else a series number in the name, else Graziani's series for that makat, else general (`*`); Alumil series
  from the description (S650, M9660, M630, S350, S560, S700, M450…), else the catalogue the picture came from.
  Colour variants are one item (plain / natural price; the other colours in its notes). Dies, templates, spray
  paints and milling machines are left out. Klil site pictures go to `public/accessories/klil`.
- The app's other accessories (Graziani's, written with Klil codes such as 220200 or (108036)) get the Klil list price
  when the code matches and the two descriptions agree (`price_by_name`); the source is in `priceSources` and shown on
  the "מחירון" tag. Graziani reuses some numbers for other items (1602 = a tilt handle, Klil 1602 = wheels): no price.
- `accessoryPrice(settings, id)` = the user's own price, else the list price; the library marks list prices with
  "מחירון". Saving an item without changing the shown list price does not store it as the user's price.

## Templates ↔ catalog scan (catalogScan.ts)

- `PROFILE_CORRECTIONS` fixes data the data itself proves wrong (makat 5922 in 9000 = 209 g/m as in 7600).
- Plastic parts without weight are not costed as aluminium.
- Price profiles are re-linked once (`PROFILE_LINK_VERSION`) when not confirmed by hand: with two series named,
  the one with templates of the profile's kind wins (4400/4500 smoke-release top-hung → 4500 t34/t37).
- The scan panel in הגדרות חיתוך lists doubtful weights, unreadable/empty formulas, company/series mismatches,
  profiles without fitting templates and missing kg prices.

## Settings per page and the cutting PDF

- Each order page (glass, profiles, hardware, motors) and the cutting page has its own settings: a gear next to it
  in the sidebar (AppSidebar `settings`) and a settings button in each job's header open them.
- The sidebar shows cutting under its own group (חיתוך וקיצוץ).
- The cutting PDF is compact: slim KPI row, one-line legend, a slim header per makat with its drawing, thin bars
  with length and (item no.) inside, one line of lengths to cut, and one item-key table with each item's pieces.

## Cutting shapes from the Klil catalogs (cutShapes.ts, data/klilCutSheets.ts) — Dec 2026

- Source: the series catalogs on system.klil.co.il (public "קטלוג סדרות" download, ItemType 3 of
  `GenericHendler/GetAllProdsBySeries.ashx`): KLIL 5600 מהדורה 3 (`5600-3-20-10.pdf`) and KLIL 7600 מהדורה 2
  (`7600-2_compressed.pdf`). Every assembly drawing in chapter ב has a table "צורה ומידת החיתוך": the cut length is
  written inside the shape of the piece — rectangle = 90°/90°, trapezoid = 45°/45°, one slanted end = 45° there.
  The PDFs are outlined vectors (no text layer), so the tables were transcribed by hand, one `CutSheet` per page
  with chapter, page and PDF page. Shapes are kept exactly as drawn: `"45b"` = 45° with the bottom edge longer,
  `"45t"` = top edge longer, `"90"` straight; `null` = "+" (no length, cut to the hardware).
- What the catalogs say (and the app therefore shows): 5600 frames, sashes and installation profiles 45°/45°; door
  jambs, door leaf sides and 07346 sides "1+1" = 45° at the top, 90° at the floor, a mirrored pair; mullions, beads,
  door bottoms 90°/90° (beads with an 11.5 mm end notch, ד13). 7600 tracks, jambs, interlocks, covers, bars 90°/90°;
  sliding sash top/bottom rails 90° at the interlock and 45° at the corner (ג20); sash sides 45°/45°; middle-sash
  rails (3 and 4 sashes) 90°/90°; screen sashes 45°/45°.
- `resolveCut` / `resolveTemplateCuts`: manual override on the template part (`TemplatePart.cut`) → the catalog
  drawing that matches the template best (same makat + formula; a single shape on the same axis with another formula
  is used and the catalog formula is reported as an issue) → any drawing of the series with the same makat and
  formula → every row of that makat on that axis agrees ("לפי קטלוג (פרופיל)") → otherwise "לאימות". Nothing is
  guessed: a profile or use the tables don't cover has no shape and is drawn dashed with "?".
- L/H = first variable of the formula (L… width, horizontal; H… height, vertical; a number = fixed length).
  Position (component + side) comes from the catalog description, else the part label / profile name, and the
  quantity (even L = top and bottom, even H = left and right, "1+1" = mirrored pair, door rails qty 1 = top).
- Manufacturing notes from chapter ד (5600) / ג (7600) are attached per makat (`PROCESS_NOTES`).
- UI: cutting page — per makat the lengths table has L/H, right angle, drawn shape, left angle, position and
  source (click opens the catalog PDF at the page); "רשימת חיתוך לפי פריט" lists every window's pieces.
  Template editor — "צורת חיתוך" column; clicking opens the manual editor (ends, L/H, position, note, reset).
- PDF: the "לחיתוך" line per makat adds רוחב/גובה and the ends (Hebrew words only — the PDF bidi engine would
  reorder Latin letters next to numbers); a new page "רשימת חיתוך לפי פריט — צורת חיתוך" has one row per piece with
  window, series, makat – L/H, description, L/H, position, length, quantity, right angle, the shape drawn as vectors
  (`CellDrawing` in docKit tables), left angle and source, then the catalog manufacturing notes and sources.
- Adding a series: add its `CutSource`, one `CutSheet` per catalog table page, its `PROCESS_NOTES`; nothing else
  changes. The other series are hand transcriptions in `scripts/klil-cuts/<series>.txt` (format in `gen.py`), run
  `python -P scripts/klil-cuts/gen.py scripts/klil-cuts src/production/data/klilCutSheetsSeries.ts`.
- Covered (Dec 2026): 5600, 7600 (hand-coded), 1700, 4300, 4500, 7300 (ב2–ב25), 4400 (ב2–ב38 + ד3 beads),
  4900 (doors ב2–ב23), 2600 Bauhaus lift-and-slide (ב2–ב15). Workshop-template parts with a catalog cut:
  2600 98/98, 4900 27/27, 7300 179/189, 1700 217/228, 4500 140/152, 4300 233/264, 4400 46/68. What stays
  "לאימות" are pieces the catalog tables don't list (e.g. 7300 jambs 05960/05973 — the catalog uses 05997/05998;
  4400 04573, 1300; shutter-box pieces of other series). No catalog here for 2000 (the "2000" file is 2200),
  7000, S350, M9660; the 9000 catalog (034xx) doesn't cover template t100 (9200, 059xx/060xx).
- "***" in a catalog length cell (e.g. 4400 scissor adapters) = no cut length, like "+".
- Known: AP template t110 has 7525 H-52 (catalog ב9: H-53) and 5967 (series 7000, not in the 7600 tables);
  t114 uses 7485 (not in the 7600 tables) and "L-23H" for 3911 (catalog: L-23).

## Divisions in the drawing → cutting, glass and cost (drawingBuild.ts, divisionRules.ts) — Dec 2026

When a quotation line's drawing is divided (mullion / transom = frame split, fixed light next to a sash, glazing bar =
glass split), the line is built from the drawing instead of only from the template's formulas:

- `divisionRules.ts` holds per-series construction rules taken from the Klil assembly drawings: mullion end
  deductions (at the frame / at another mullion), sash deduction per side (frame / mullion), sash glass, sash beads,
  fixed-light glass and beads per side kind (frame / mullion / glazing bar), glazing-bar length over the glass. Each
  value carries its catalog page and a `verified` flag; inferred values are "לאימות". Edited copies live in
  `settings.divisionRules` (הגדרות חיתוך → חלוקות בחלון), with "חזרה לערכי הקטלוג".
- `buildFromDrawing` walks `layoutGeometry` (sizes from the outer frame edge / divider centre lines, as dimensioned in
  the catalog) and returns a `TemplateDef` with the lengths already worked out: the template's frame, trims and other
  parts are kept (with their catalog cut shape), and mullions, sashes, drip, glazing bars, beads and every glass unit
  come from the drawing. Cut shapes come with the rule's catalog source (status "catalog").
- `computeProject` uses that build for pieces, cut list, glass order, hardware (sash count, glass perimeter) and cost,
  so they all follow the drawing. `ProjectLine.fromDrawing = false` switches a line back to the template's formulas
  (checkbox "בנייה לפי השרטוט" on the line).
- Not built from the drawing (the template is used, with a note on the line): sliding sashes and doors, two sashes that
  meet without a mullion (נושק) when the template has no mullion, and series without rules.
- Rules so far: 4300 (פרק ב עמ׳ 6–7, 19; ד4), 4500 (ב10–11, ב17, fixed window) and 4400 (ב2, ב40, glazing table ד3; sashes and mullions only — the catalog has no fixed-light glass formula). The 2000 storefront has no Klil catalog here (the downloaded "2000" file is 2200 lift-and-slide), so its templates stay the workshop's own. Tests in
  `__tests__/drawingBuild.test.ts` rebuild those catalog windows and compare with every catalog formula.
- The customer's selling price is still per m² from the price profile; divisions change the production cost only.

## PDF layout

- Every production PDF is A4 portrait with large print (`pdf/docKit.ts`: sizes are enlarged by `TEXT_SCALE`; tables keep
  words and numbers whole and shrink only when the columns cannot fit). `__tests__/portraitPdfs.test.ts` builds them all;
  run it with `PDF_SAMPLES=<folder>` to write samples to look at.

## Site measurement (jobItems.ts, siteMeasure.ts, SiteMeasurePage.tsx) — מדידה בשטח
- `jobItems(quote.items, project)` gives the windows as measured, plus windows added on site, each with its `jobName`
  (W-01 / D-02, one running number). Read the items of a job only through it: cutting, glass, hardware, motors, PDFs and the EKLIEN request.
- The income always comes from `quote.items`: a measurement never changes the customer's price.
- `setMeasurement` also moves untouched rows of draft glass orders and frames equal to the window. Typed values and sent
  orders are left alone and listed by `measurementNotices`.
- `JobWindow` / `JobWindowList` (JobWindow.tsx) show a window everywhere: drawing, name, place. Frames get their window by
  `lineId`; size-based suggestions must be confirmed by the user.

## Actions of every job section

- `OrderActionBar.tsx` is the pinned bar of every order section (settings, Excel, PDF with prices, print, PDF, WhatsApp), always in the same order. Give a
  new section its actions through it instead of placing buttons in the page. On narrow screens the lesser actions go to "⋯".
- `JobBottomBar.tsx` is the bar pinned to the bottom: the + that adds a piece, the list's numbers and its price. It is the
  last child of the section. Do not repeat its totals or add buttons in the page. Rows added by hand are kept on the job
  (`extraProfiles`, `extraHardware`, `extraMotors`, `extraBoxes`, `extraShutters`, `extraCuts`).
- Lists use `job-list` / `job-table` (index.css) with `data-label` on each cell: rows become cards where the table does not fit.
- An imported (ready-made) job may be shown to the customer: profit and real costs only on the lock tab, in the bottom bar too.
- The bars must sit directly in a `flex flex-col` parent that holds the whole section, otherwise it scrolls away with its parent.
