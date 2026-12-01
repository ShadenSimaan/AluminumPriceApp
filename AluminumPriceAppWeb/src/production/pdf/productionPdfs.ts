// Internal production documents. Glass and hardware orders go to suppliers and carry no customer
// prices; the cutting list and the cost report are internal.
import { rgb, type PDFDocument, type PDFImage } from "pdf-lib";
import { drawLine } from "../../rfq/pdf/pdfText";
import type { GlassRow, HardwareNeed, ProjectCosting } from "../compute";
import { OPENING_KIND_LABELS } from "../compute";
import { barPatterns } from "../cutting";
import { COST_CATEGORY_LABELS, CONFIDENCE_LABELS } from "../estimates";
import { ACCENT, createDoc, fmtDate, fmtMm, fmtMoney, fmtNum, INK, MUTED, RULE, WARN, WARN_FILL, type Column, type TableRow } from "./docKit";
import { buildCode, buildText, buildThicknessMm } from "../glassRules";
import { lineAreaM2, linePrice, orderByBuild, orderNumberText, orderTotals } from "../glassOrders";
import type { CostingSettings, GlassOrder, GlassSupplierContact } from "../types";
import { rowCost, rowKg, type ProfileOrderRow } from "../profileOrder";

export type ProjectDocContext = {
  customerName: string;
  /** e.g. "הצעה מס׳ 0012" */
  quoteLabel: string;
  dateMs: number;
  supplierName?: string;
  notes?: string;
};

const BASIS_UNIT: Record<HardwareNeed["basis"], string> = {
  item: "יח׳",
  sash: "יח׳",
  sash_perimeter_m: "מ״א",
  frame_perimeter_m: "מ״א",
  glass_perimeter_m: "מ״א",
  extra_leaf: "יח׳",
};

export async function buildGlassOrderPdf(rows: GlassRow[], ctx: ProjectDocContext): Promise<Uint8Array> {
  const kit = await createDoc({ title: "הזמנת זכוכית", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, landscape: true });
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
  ]);
  kit.gap(4);
  kit.text("כל המידות במילימטרים והן מידות הזכוכית המוגמרת לחיתוך (רוחב × גובה) — לא מידות החלון. הרכב הזכוכית מפורט מבחוץ פנימה.", { size: 9, color: MUTED });
  kit.gap(4);
  const composition = (r: GlassRow) => r.buildText || [r.glassTypeName, r.config].filter(Boolean).join(" ");
  const tableRows: TableRow[] = rows.map((r) => ({
    cells: [
      r.reference,
      r.location || "—",
      fmtMm(r.widthMm),
      fmtMm(r.heightMm),
      String(r.qty),
      composition(r),
      r.thicknessMm ? fmtNum(r.thicknessMm, 1) : "—",
      r.areaM2 ? fmtNum(r.areaM2, 2) : "—",
      [r.needsReview ? "לאימות" : "", r.series ? `סדרה ${r.series}` : ""].filter(Boolean).join(" · "),
    ],
    fill: r.needsReview ? WARN_FILL : undefined,
  }));
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const totalArea = rows.reduce((s, r) => s + r.areaM2, 0);
  tableRows.push({ cells: ["סה״כ", "", "", "", String(totalQty), "", "", fmtNum(totalArea, 2), ""], bold: true });
  kit.table(
    [
      { header: "מספר פריט", width: 6 },
      { header: "מיקום", width: 8 },
      { header: "רוחב (מ״מ)", width: 5.5, align: "center", ltr: true },
      { header: "גובה (מ״מ)", width: 5.5, align: "center", ltr: true },
      { header: "כמות", width: 4, align: "center", ltr: true },
      { header: "הרכב הזכוכית (מבחוץ פנימה)", width: 34 },
      { header: "עובי כולל", width: 5, align: "center", ltr: true },
      { header: "שטח מ״ר", width: 5.5, align: "center", ltr: true },
      { header: "הערות", width: 9 },
    ],
    tableRows
  );
  // Totals per build-up, so the supplier sees each glass kind once.
  const byBuild = new Map<string, { qty: number; area: number }>();
  for (const r of rows) {
    const key = composition(r);
    const t = byBuild.get(key) ?? { qty: 0, area: 0 };
    t.qty += r.qty;
    t.area += r.areaM2;
    byBuild.set(key, t);
  }
  kit.heading("סיכום לפי הרכב זכוכית", 11);
  kit.table(
    [
      { header: "הרכב", width: 6 },
      { header: "כמות יחידות", width: 1, align: "center", ltr: true },
      { header: "שטח במ״ר", width: 1, align: "center", ltr: true },
    ],
    [...byBuild.entries()].map(([k, v]) => ({ cells: [k, String(v.qty), fmtNum(v.area, 2)] }))
  );
  kit.text("מחוסמת = זכוכית מחוסמת (טמפרד). רבודה = טריפלקס עם שכבת PVB. בבידודית: מרווח האוויר וסוג הספייסר לפי המפורט.", { size: 8.5, color: MUTED });
  if (ctx.notes?.trim()) {
    kit.heading("הערות", 11);
    kit.text(ctx.notes.trim());
  }
  if (rows.some((r) => r.needsReview)) {
    kit.gap(4);
    kit.text("שורות המסומנות \"לאימות\" דורשות אישור מידות לפני ייצור.", { size: 9, color: WARN, bold: true });
  }
  kit.gap(8);
  kit.text("נא לאשר מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`הזמנת זכוכית · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

/** Item photos for the order PDF; missing or unreadable photos are skipped. */
async function loadImages(doc: PDFDocument, urls: string[]): Promise<Map<string, PDFImage>> {
  const out = new Map<string, PDFImage>();
  for (const url of [...new Set(urls)]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      out.set(url, bytes[0] === 0x89 ? await doc.embedPng(bytes) : await doc.embedJpg(bytes));
    } catch {
      // Not available (e.g. tests without the app's public folder): the row is printed without a photo.
    }
  }
  return out;
}

export async function buildHardwareOrderPdf(
  rows: HardwareNeed[],
  ctx: ProjectDocContext,
  opts: { withPrices: boolean; photos?: boolean }
): Promise<Uint8Array> {
  const kit = await createDoc({
    title: "הזמנת פרזול ואביזרים",
    subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`,
    internal: opts.withPrices,
  });
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
  ]);
  kit.gap(6);
  const photos = opts.photos === false ? new Map<string, PDFImage>() : await loadImages(kit.doc, rows.map((h) => h.image).filter((x): x is string => Boolean(x)));
  const withPhotos = photos.size > 0;
  const cols = [
    ...(withPhotos ? [{ header: "תמונה", width: 2.4, align: "center" as const }] : []),
    { header: "מק״ט", width: 1.8, align: "center" as const, ltr: true },
    { header: "תיאור", width: 6.2 },
    { header: "כמות", width: 1.3, align: "center" as const, ltr: true },
    { header: "יחידה", width: 1.1, align: "center" as const },
    { header: "עבור פריטים", width: 3.2 },
    ...(opts.withPrices
      ? [
          { header: "מחיר יח׳", width: 1.6, align: "center" as const, ltr: true },
          { header: "סה״כ", width: 1.7, align: "center" as const, ltr: true },
        ]
      : []),
  ];
  const usesText = (h: HardwareNeed) => {
    const refs = [...new Set((h.uses ?? []).map((u) => u.reference))];
    return refs.length > 6 ? `${refs.slice(0, 6).join(", ")} ועוד ${refs.length - 6}` : refs.join(", ");
  };
  const rowOf = (h: HardwareNeed): TableRow => {
    const img = h.image ? photos.get(h.image) : undefined;
    return {
      cells: [
        ...(withPhotos ? [""] : []),
        h.makat || "—",
        `${h.name}${h.verified ? "" : " *"}${h.note ? `\n${h.note}` : ""}`,
        fmtNum(h.qty, h.qty % 1 ? 1 : 0),
        BASIS_UNIT[h.basis],
        usesText(h),
        ...(opts.withPrices ? [h.unitPrice ? fmtMoney(h.unitPrice) : "—", h.unitPrice ? fmtMoney(h.unitPrice * h.qty) : "—"] : []),
      ],
      ...(withPhotos ? { images: [img], imageH: 42 } : {}),
    };
  };
  // Arranged for the supplier: one block per supplier, then per catalog section, items in makat order.
  const groups = new Map<string, Map<string, HardwareNeed[]>>();
  for (const h of rows) {
    const sup = h.supplier || ctx.supplierName || "ספק פרזול";
    const sec = h.section || (h.fromQuote ? "תוספות שנבחרו בהצעה" : "פרזול לפי סדרה");
    const bySec = groups.get(sup) ?? new Map<string, HardwareNeed[]>();
    bySec.set(sec, [...(bySec.get(sec) ?? []), h]);
    groups.set(sup, bySec);
  }
  kit.text(`${rows.length} פריטים · ${groups.size} ${groups.size === 1 ? "ספק" : "ספקים"}`, { size: 9, color: MUTED });
  for (const [sup, bySec] of groups) {
    kit.heading(sup, 13);
    for (const [sec, list] of bySec) {
      kit.heading(sec, 10);
      list.sort((a, b) => a.makat.localeCompare(b.makat, undefined, { numeric: true }));
      const tableRows = list.map(rowOf);
      if (opts.withPrices) {
        const sub = list.reduce((s, h) => s + h.qty * h.unitPrice, 0);
        const cells = cols.map(() => "");
        cells[withPhotos ? 2 : 1] = "סה״כ לקבוצה";
        cells[cells.length - 1] = fmtMoney(sub);
        tableRows.push({ cells, bold: true });
      }
      kit.table(cols, tableRows);
    }
  }
  if (opts.withPrices) {
    const total = rows.reduce((s, h) => s + h.qty * h.unitPrice, 0);
    kit.text(`סה״כ הזמנה (לפני מע״מ): ${fmtMoney(total)}`, { size: 11, bold: true });
  }
  if (rows.some((h) => !h.verified)) {
    kit.text("* כמות לפי כללי הפרזול של הסדרה — יש לאשר מול קטלוג הספק לפני הזמנה.", { size: 8.5, color: WARN });
  }

  // Per window: what each item of the order is for.
  const byRef = new Map<string, { location: string; items: { makat: string; name: string; qty: number; unit: string }[] }>();
  for (const h of rows)
    for (const u of h.uses ?? []) {
      const e = byRef.get(u.reference) ?? { location: u.location, items: [] };
      e.items.push({ makat: h.makat, name: h.name, qty: u.qty, unit: BASIS_UNIT[h.basis] });
      byRef.set(u.reference, e);
    }
  if (byRef.size) {
    kit.heading("פירוט לפי פריט בהצעה", 11);
    kit.table(
      [
        { header: "פריט", width: 2 },
        { header: "מיקום", width: 2.4 },
        { header: "אביזרים (מק״ט × כמות)", width: 11 },
      ],
      [...byRef.entries()].map(([ref, e]) => ({
        cells: [ref, e.location || "—", e.items.map((i) => `${i.makat} ${i.name.slice(0, 28)} × ${fmtNum(i.qty, i.qty % 1 ? 1 : 0)} ${i.unit}`).join(" · ")],
      })),
      { size: 7.5 }
    );
  }
  if (ctx.notes?.trim()) {
    kit.heading("הערות", 11);
    kit.text(ctx.notes.trim());
  }
  kit.gap(6);
  kit.text("נא לאשר זמינות, מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`הזמנת פרזול · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

export async function buildCuttingPdf(costing: ProjectCosting, ctx: ProjectDocContext, settings: { kerfMm: number; trimMm: number }): Promise<Uint8Array> {
  const kit = await createDoc({ title: "רשימת חיתוך ומיטוב פרופילים", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, landscape: true, internal: true });
  kit.meta([
    ["תאריך", fmtDate(ctx.dateMs)],
    ["עובי מסור", `${settings.kerfMm} מ״מ`],
    ["פרויקט", ctx.customerName],
    ["חיתוך קצוות", `${settings.trimMm} מ״מ מכל צד של מוט`],
  ]);
  kit.gap(4);
  const groups = costing.groups;
  const totalBars = groups.reduce((s, g) => s + g.plan.bars.length, 0);
  const totalKg = groups.reduce((s, g) => s + g.purchasedKg, 0);
  kit.heading("סיכום הזמנת פרופילים", 12);
  kit.table(
    [
      { header: "מק״ט", width: 1.3, align: "center", ltr: true },
      { header: "תיאור", width: 4 },
      { header: "סדרה", width: 1, align: "center" },
      { header: "משקל ג׳/מ׳", width: 1.2, align: "center", ltr: true },
      { header: "אורך מוט", width: 1.2, align: "center", ltr: true },
      { header: "מוטות", width: 1, align: "center", ltr: true },
      { header: "ק״ג לרכישה", width: 1.3, align: "center", ltr: true },
      { header: "נטו ק״ג", width: 1.2, align: "center", ltr: true },
      { header: "פחת", width: 1, align: "center", ltr: true },
      { header: "שאריות לשימוש", width: 1.4, align: "center", ltr: true },
    ],
    [
      ...groups.map((g) => ({
        cells: [
          g.makat,
          g.name,
          g.series,
          fmtNum(g.weightGm, 0),
          fmtMm(g.plan.stockMm),
          String(g.plan.bars.length) + (g.plan.oversize.length ? ` +${g.plan.oversize.length}!` : ""),
          fmtNum(g.purchasedKg, 2),
          fmtNum(g.netKg, 2),
          `${fmtNum(g.plan.wasteRatio * 100, 1)}%`,
          g.plan.reusableMm ? `${fmtNum(g.plan.reusableMm / 1000, 2)} מ׳` : "—",
        ],
      })),
      { cells: ["", "סה״כ", "", "", "", String(totalBars), fmtNum(totalKg, 2), fmtNum(groups.reduce((s, g) => s + g.netKg, 0), 2), "", ""], bold: true },
    ]
  );

  // Bar diagrams per profile.
  for (const g of groups) {
    kit.heading(`${g.makat} · ${g.name} · סדרה ${g.series}`, 11);
    kit.text(
      `${g.plan.bars.length} מוטות של ${fmtMm(g.plan.stockMm)} מ״מ · ${g.pieces.reduce((s, p) => s + p.count, 0)} חיתוכים · פחת ${fmtNum(g.plan.wasteRatio * 100, 1)}%`,
      { size: 9, color: MUTED }
    );
    if (g.plan.oversize.length) {
      kit.text(
        `חלקים ארוכים מהמוט (${g.plan.oversize.map((p) => fmtMm(p.lengthMm)).join(", ")} מ״מ) — נדרש מוט ארוך יותר או חיבור. לא נכללו בתכנית.`,
        { size: 9, color: WARN, bold: true }
      );
    }
    const barW = kit.contentW - 70;
    const right = kit.W - kit.M;
    for (const pat of barPatterns(g.plan)) {
      const bh = 16;
      kit.ensure(bh + 26);
      const top = kit.y - 4;
      const scale = barW / pat.bar.stockMm;
      // Count label on the right, bar to its left (reading starts at the right).
      drawLine(kit.page, kit.fonts, `× ${pat.count}`, right, top - 12, { size: 11, bold: true, color: ACCENT, align: "right", docRtl: true });
      let x = right - 50;
      kit.page.drawRectangle({ x: x - barW, y: top - bh, width: barW, height: bh, color: rgb(0.97, 0.97, 0.97), borderColor: RULE, borderWidth: 0.5 });
      const trimW = (g.plan.stockMm > 0 ? (pat.bar.usedMm - pat.bar.cuts.reduce((s, c) => s + c.lengthMm + settings.kerfMm, 0)) : 0) * scale;
      kit.page.drawRectangle({ x: x - trimW, y: top - bh, width: trimW, height: bh, color: rgb(0.85, 0.85, 0.85) });
      x -= trimW;
      pat.bar.cuts.forEach((c, i) => {
        const w = c.lengthMm * scale;
        kit.page.drawRectangle({
          x: x - w,
          y: top - bh,
          width: w,
          height: bh,
          color: i % 2 ? rgb(0.82, 0.9, 0.97) : rgb(0.73, 0.85, 0.95),
          borderColor: ACCENT,
          borderWidth: 0.5,
        });
        const label = fmtMm(c.lengthMm);
        if (w > 26) drawLine(kit.page, kit.fonts, label, x - w / 2, top - bh + 4.5, { size: 8, color: INK, align: "center", docRtl: false });
        x -= w + settings.kerfMm * scale;
      });
      if (pat.bar.offcutMm > 0) {
        const label = `שארית ${fmtMm(Math.round(pat.bar.offcutMm))}`;
        const w = pat.bar.offcutMm * scale;
        if (w > 40) drawLine(kit.page, kit.fonts, label, x - w / 2, top - bh + 4.5, { size: 7.5, color: MUTED, align: "center", docRtl: true });
      }
      kit.y = top - bh - 6;
    }
    // Piece list for this profile.
    const lengths = new Map<string, { len: number; count: number; refs: Set<string>; angle?: string }>();
    for (const p of g.pieces) {
      const key = `${p.lengthMm}|${p.angle ?? ""}`;
      const e = lengths.get(key) ?? { len: p.lengthMm, count: 0, refs: new Set<string>(), angle: p.angle };
      e.count += p.count;
      e.refs.add(`${p.ref ?? ""} ${p.partLabel}`.trim());
      lengths.set(key, e);
    }
    kit.table(
      [
        { header: "אורך (מ״מ)", width: 1.2, align: "center", ltr: true },
        { header: "כמות", width: 0.8, align: "center", ltr: true },
        { header: "זווית", width: 0.8, align: "center" },
        { header: "פריטים", width: 7 },
      ],
      [...lengths.values()]
        .sort((a, b) => b.len - a.len)
        .map((e) => ({ cells: [fmtMm(e.len), String(e.count), e.angle || "—", [...e.refs].join(" · ")] })),
      { size: 8 }
    );
  }

  // Cutting list per window — what the workshop cuts for each item.
  kit.heading("רשימת חיתוך לפי פריט", 12);
  for (const line of costing.lines.filter((l) => l.pieces.length)) {
    kit.text(
      `${line.reference}${line.location ? ` · ${line.location}` : ""} · ${line.template?.name ?? ""} · ${line.widthMm}×${line.heightMm} מ״מ · כמות ${line.units}${
        line.kind ? ` · ${OPENING_KIND_LABELS[line.kind]}` : ""
      }`,
      { size: 10, bold: true }
    );
    kit.table(
      [
        { header: "מק״ט", width: 1, align: "center", ltr: true },
        { header: "תיאור", width: 4 },
        { header: "אורך (מ״מ)", width: 1.2, align: "center", ltr: true },
        { header: "כמות", width: 0.8, align: "center", ltr: true },
        { header: "זווית", width: 0.8, align: "center" },
      ],
      line.pieces.map((p) => ({ cells: [p.makat, p.partLabel, fmtMm(p.lengthMm), String(p.count), p.angle || "—"] })),
      { size: 8 }
    );
    const warn = line.issues.filter((i) => i.level === "error" || /לא נכלל/.test(i.text));
    for (const w of warn) kit.text(`⚠ ${w.text}`, { size: 8, color: WARN });
  }
  return kit.finish(`רשימת חיתוך · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

export async function buildCostReportPdf(costing: ProjectCosting, ctx: ProjectDocContext): Promise<Uint8Array> {
  const kit = await createDoc({ title: "חישוב עלויות ורווחיות", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, landscape: true, internal: true });
  const c = costing.costs;
  kit.meta([
    ["תאריך", fmtDate(ctx.dateMs)],
    ["הכנסה (לפני מע״מ)", fmtMoney(costing.revenue)],
    ["סה״כ עלויות", fmtMoney(c.total)],
    ...(c.estimatedTotal > 0 ? ([["מתוכם הערכה", `${fmtMoney(c.estimatedTotal)} (${fmtNum((c.estimatedTotal / Math.max(1, c.total)) * 100, 1)}%)`]] as [string, string][]) : []),
    ["רווח צפוי", fmtMoney(costing.profit)],
    ["שיעור רווח", costing.margin == null ? "—" : `${fmtNum(costing.margin * 100, 1)}%`],
    ["הכנסה כולל מע״מ", fmtMoney(costing.revenueGross)],
  ]);
  kit.heading("פירוט עלויות הפרויקט", 12);
  const pct = (n: number) => (c.total > 0 ? `${fmtNum((n / c.total) * 100, 1)}%` : "—");
  kit.table(
    [
      { header: "סעיף", width: 3 },
      { header: "עלות (לפני מע״מ)", width: 1.5, align: "center", ltr: true },
      { header: "חלק מהעלות", width: 1.2, align: "center", ltr: true },
      { header: "מתוכם הערכה", width: 1.5, align: "center", ltr: true },
    ],
    (
      [
        ["אלומיניום (כולל פחת חיתוך)", c.aluminum, c.estimatedBy.aluminum ?? 0],
        ["זכוכית", c.glass, c.estimatedBy.glass ?? 0],
        ["פרזול ואביזרים", c.hardware, c.estimatedBy.hardware ?? 0],
        ["תריסים", c.shutters, c.estimatedBy.shutters ?? 0],
        ["רשתות", c.screens, c.estimatedBy.screens ?? 0],
        ["ייצור והתקנה", c.labor, c.estimatedBy.labor ?? 0],
        ["הובלה והוצאות נוספות", c.extras, 0],
      ] as [string, number, number][]
    )
      .map(([label, v, est]): TableRow => ({ cells: [label, fmtMoney(v), pct(v), est > 0 ? fmtMoney(est) : "—"], color: est > 0 ? WARN : undefined }))
      .concat([{ cells: ["סה״כ עלויות", fmtMoney(c.total), "100%", c.estimatedTotal > 0 ? fmtMoney(c.estimatedTotal) : "—"], bold: true } as TableRow])
  );
  kit.heading("עלות לפי פריט", 12);
  kit.table(
    [
      { header: "פריט", width: 1.4 },
      { header: "מיקום", width: 1.6 },
      { header: "תבנית", width: 3.2 },
      { header: "כמות", width: 0.7, align: "center", ltr: true },
      { header: "אלומיניום", width: 1.2, align: "center", ltr: true },
      { header: "זכוכית", width: 1.1, align: "center", ltr: true },
      { header: "פרזול", width: 1, align: "center", ltr: true },
      { header: "תריס/רשת", width: 1.1, align: "center", ltr: true },
      { header: "עבודה", width: 1, align: "center", ltr: true },
      { header: "עלות", width: 1.2, align: "center", ltr: true },
      { header: "הכנסה", width: 1.2, align: "center", ltr: true },
      { header: "רווח", width: 1.2, align: "center", ltr: true },
    ],
    costing.lines.map((l) => ({
      cells: [
        l.reference,
        l.location || "—",
        l.template?.name ?? "ללא תבנית",
        String(l.units),
        fmtMoney(l.aluminumCost),
        fmtMoney(l.glassCost),
        fmtMoney(l.hardwareCost),
        fmtMoney(l.shutterCost + l.screenCost),
        fmtMoney(l.laborCost),
        fmtMoney(l.totalCost),
        fmtMoney(l.revenue),
        fmtMoney(l.revenue - l.totalCost),
      ],
      color: l.revenue - l.totalCost < 0 ? WARN : undefined,
    })),
    { size: 8 }
  );
  if (costing.estimates.length) {
    kit.heading("הערכות — מה לא ודאי ועל מה מבוססת ההערכה", 11);
    kit.table(
      [
        { header: "פריט", width: 1.2 },
        { header: "תחום", width: 1.1 },
        { header: "מה לא ודאי", width: 3.2 },
        { header: "בסיס ההערכה", width: 4.2 },
        { header: "ודאות", width: 0.9, align: "center" },
        { header: "סכום משוער", width: 1.3, align: "center", ltr: true },
      ],
      costing.estimates.map((e) => ({
        cells: [e.reference ?? "כל הפרויקט", COST_CATEGORY_LABELS[e.category], e.what, e.basis, CONFIDENCE_LABELS[e.confidence], fmtMoney(e.amount)],
        color: e.confidence === "low" ? WARN : undefined,
      })),
      { size: 8 }
    );
  }
  if (costing.missing.length) {
    kit.heading("נתונים חסרים במחירון (בינתיים מחושבים לפי הערכה)", 11);
    for (const m of costing.missing) kit.text(`• ${m}`, { size: 9, color: WARN });
  }
  kit.gap(6);
  kit.page.drawLine({ start: { x: kit.M, y: kit.y }, end: { x: kit.W - kit.M, y: kit.y }, thickness: 0.4, color: RULE });
  kit.gap(4);
  kit.text("מחירי רכישה לפני מע״מ. הכנסה = סכום ההצעה אחרי הנחה ולפני מע״מ.", { size: 8.5, color: MUTED });
  return kit.finish(`דוח עלויות פנימי · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

// ---------- CSV (Excel) exports ----------

function csvCell(v: string | number): string {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]): string {
  // BOM so Excel opens Hebrew as UTF-8.
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

export function glassOrderCsv(rows: GlassRow[]): string {
  return toCsv([
    ["מספר פריט", "מיקום", "סדרת פרופיל", "סוג פתיחה", "סוג זכוכית", "רוחב זכוכית (מ״מ)", "גובה זכוכית (מ״מ)", "הרכב זכוכית", "כמות", "שטח זכוכית במ״ר", "הערות ומפרט נוסף"],
    ...rows.map((r) => [r.reference, r.location, r.series, r.openingLabel, r.glassTypeName, r.widthMm ?? "", r.heightMm ?? "", r.config, r.qty, r.areaM2 ? r.areaM2.toFixed(3) : "", r.notes]),
  ]);
}

export function hardwareOrderCsv(rows: HardwareNeed[], withPrices: boolean): string {
  return toCsv([
    ["מק״ט", "תיאור", "סדרה", "ספק", "כמות", "יחידה", ...(withPrices ? ["מחיר יח׳", "סה״כ"] : [])],
    ...rows.map((h) => [
      h.makat,
      h.name,
      h.series,
      h.supplier,
      h.qty,
      BASIS_UNIT[h.basis],
      ...(withPrices ? [h.unitPrice, Math.round(h.unitPrice * h.qty * 100) / 100] : []),
    ]),
  ]);
}

export { WARN_FILL, MUTED };

/**
 * Glass order sent to the glass factory from the הזמנת זכוכית page: order number, supplier, supply date and
 * delivery, finished glass sizes with build-ups, and a summary per build-up. Prices only when asked for
 * (e.g. to check the factory's quote internally).
 */
export async function buildGlassFactoryOrderPdf(
  order: GlassOrder,
  settings: CostingSettings,
  opts: { supplier?: GlassSupplierContact; withPrices?: boolean; jobLabel?: string } = {}
): Promise<Uint8Array> {
  const types = new Map(settings.glassTypes.map((t) => [t.id, t]));
  const kit = await createDoc({ title: `הזמנת זכוכית ${orderNumberText(order)}`, subtitle: [order.customerName, opts.jobLabel].filter(Boolean).join(" · "), landscape: true });
  const sup = opts.supplier;
  kit.meta([
    ["לכבוד", [order.supplierName, sup?.contact].filter(Boolean).join(" — ")],
    ["טלפון / דוא״ל", [sup?.phone, sup?.email].filter(Boolean).join(" · ")],
    ["תאריך הזמנה", fmtDate(order.sentAt ?? order.updatedAt)],
    ["נדרש עד", order.requiredBy ? fmtDate(order.requiredBy) : "בתיאום"],
    ["אספקה", order.delivery === "pickup" ? "איסוף עצמי מהמפעל" : order.site ? `הובלה ל: ${order.site}` : "הובלה — כתובת בתיאום"],
    ["פרויקט", order.customerName],
    ...(order.supplierRef ? ([["מספר הזמנה אצל הספק", order.supplierRef]] as [string, string][]) : []),
  ]);
  kit.gap(4);
  kit.text("כל המידות במילימטרים והן מידות הזכוכית המוגמרת (רוחב × גובה) — לא מידות החלון. הרכב הזכוכית מפורט מבחוץ פנימה.", { size: 9, color: MUTED });
  kit.gap(4);
  const rows: TableRow[] = order.lines.map((l, i) => {
    const area = lineAreaM2(l);
    const price = linePrice(l, settings).price;
    return {
      cells: [
        String(i + 1),
        l.reference,
        l.location || "—",
        fmtMm(l.widthMm || null),
        fmtMm(l.heightMm || null),
        String(l.qty),
        buildText(l.build, types),
        fmtNum(buildThicknessMm(l.build), 1),
        area ? fmtNum(area, 2) : "—",
        ...(opts.withPrices ? [fmtMoney(price), fmtMoney(area * price)] : []),
        [l.needsReview ? "לאימות מידה" : "", l.series ? `סדרה ${l.series}` : "", l.notes].filter(Boolean).join(" · "),
      ],
      fill: l.needsReview ? WARN_FILL : undefined,
    };
  });
  const t = orderTotals(order, settings);
  rows.push({
    cells: ["", "סה״כ", "", "", "", String(t.units), "", "", fmtNum(t.area, 2), ...(opts.withPrices ? ["", fmtMoney(t.cost)] : []), ""],
    bold: true,
  });
  kit.table(
    [
      { header: "#", width: 2.5, align: "center", ltr: true },
      { header: "פריט", width: 5 },
      { header: "מיקום", width: 7 },
      { header: "רוחב", width: 5, align: "center", ltr: true },
      { header: "גובה", width: 5, align: "center", ltr: true },
      { header: "כמות", width: 3.5, align: "center", ltr: true },
      { header: "הרכב הזכוכית (מבחוץ פנימה)", width: opts.withPrices ? 28 : 34 },
      { header: "עובי", width: 4, align: "center", ltr: true },
      { header: "מ״ר", width: 4.5, align: "center", ltr: true },
      ...(opts.withPrices
        ? ([
            { header: "₪/מ״ר", width: 5, align: "center", ltr: true },
            { header: "סה״כ ₪", width: 6, align: "center", ltr: true },
          ] as Column[])
        : []),
      { header: "הערות", width: 11 },
    ],
    rows
  );
  kit.heading("סיכום לפי הרכב זכוכית", 11);
  kit.table(
    [
      { header: "הרכב", width: 6 },
      { header: "עובי (מ״מ)", width: 1, align: "center", ltr: true },
      { header: "יחידות", width: 1, align: "center", ltr: true },
      { header: "מ״ר", width: 1, align: "center", ltr: true },
    ],
    orderByBuild(order, types).map((b) => ({ cells: [b.text, fmtNum(b.thickness, 1), String(b.units), fmtNum(b.area, 2)] }))
  );
  kit.text("מחוסמת = זכוכית מחוסמת (טמפרד). רבודה = טריפלקס עם שכבת PVB. בבידודית: מרווח האוויר, הספייסר וגז ארגון לפי המפורט.", { size: 8.5, color: MUTED });
  if (order.notes.trim()) {
    kit.heading("הערות", 11);
    kit.text(order.notes.trim());
  }
  if (t.review > 0) {
    kit.gap(4);
    kit.text(`${t.review} שורות מסומנות "לאימות מידה" — נא לא לייצר לפני אישור המידות.`, { size: 9, color: WARN, bold: true });
  }
  kit.gap(8);
  kit.text("נא לאשר מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`הזמנת זכוכית ${orderNumberText(order)} · ${order.customerName}`);
}

export function glassFactoryOrderCsv(order: GlassOrder, settings: CostingSettings): string {
  const types = new Map(settings.glassTypes.map((t) => [t.id, t]));
  return toCsv([
    ["#", "מספר פריט", "מיקום", "סדרה", "רוחב (מ״מ)", "גובה (מ״מ)", "כמות", "הרכב", "קוד הרכב", "עובי (מ״מ)", "שטח מ״ר", "מחיר למ״ר", "הערות"],
    ...order.lines.map((l, i) => [
      i + 1,
      l.reference,
      l.location,
      l.series,
      l.widthMm || "",
      l.heightMm || "",
      l.qty,
      buildText(l.build, types),
      buildCode(l.build),
      buildThicknessMm(l.build),
      lineAreaM2(l) ? lineAreaM2(l).toFixed(3) : "",
      linePrice(l, settings).price,
      [l.needsReview ? "לאימות" : "", l.notes].filter(Boolean).join(" · "),
    ]),
  ]);
}

/**
 * Profile order to the aluminium supplier (קליל / אלומיל): whole bars per makat with bar length, colour and
 * weight; prices only on the internal copy.
 */
export async function buildProfileOrderPdf(
  rows: ProfileOrderRow[],
  ctx: ProjectDocContext & { color?: string },
  opts: { withPrices?: boolean } = {}
): Promise<Uint8Array> {
  const kit = await createDoc({ title: `הזמנת פרופילים${ctx.supplierName ? ` — ${ctx.supplierName}` : ""}`, subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: opts.withPrices });
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ["גוון / צבע", ctx.color?.trim() || "לפי תיאום"],
  ]);
  kit.gap(4);
  kit.text("הכמויות במוטות שלמים לפי מיטוב החיתוך של הפרויקט.", { size: 9, color: MUTED });
  kit.gap(4);
  const bySeries = new Map<string, ProfileOrderRow[]>();
  for (const r of rows) bySeries.set(r.series || "—", [...(bySeries.get(r.series || "—") ?? []), r]);
  let totalBars = 0;
  let totalKg = 0;
  let totalCost = 0;
  for (const [series, list] of bySeries) {
    kit.heading(`סדרה ${series}`, 11);
    const tableRows: TableRow[] = list.map((r) => {
      const kg = rowKg(r);
      const cost = rowCost(r);
      totalBars += r.bars;
      totalKg += kg;
      totalCost += cost ?? 0;
      return {
        cells: [
          r.makat,
          r.name + (r.extra ? " (נוסף ידנית)" : ""),
          fmtNum(r.stockMm / 1000, 1),
          String(r.bars),
          r.barKg ? fmtNum(r.barKg, 2) : "—",
          kg ? fmtNum(kg, 1) : "—",
          ...(opts.withPrices ? [r.kgPrice != null && r.barKg ? fmtMoney(r.barKg * r.kgPrice) : "—", cost != null ? fmtMoney(cost) : "—"] : []),
        ],
      };
    });
    kit.table(
      [
        { header: "מק״ט", width: 1.6, align: "center", ltr: true },
        { header: "תיאור", width: 6 },
        { header: "אורך מוט (מ׳)", width: 1.6, align: "center", ltr: true },
        { header: "מוטות", width: 1.3, align: "center", ltr: true },
        { header: "ק״ג למוט", width: 1.5, align: "center", ltr: true },
        { header: "סה״כ ק״ג", width: 1.6, align: "center", ltr: true },
        ...(opts.withPrices
          ? ([
              { header: "מחיר למוט", width: 1.7, align: "center", ltr: true },
              { header: "סה״כ", width: 1.8, align: "center", ltr: true },
            ] as Column[])
          : []),
      ],
      tableRows
    );
  }
  kit.gap(4);
  kit.text(`סה״כ: ${totalBars} מוטות · ${fmtNum(totalKg, 1)} ק״ג${opts.withPrices ? ` · ${fmtMoney(totalCost)} לפני מע״מ` : ""}`, { size: 11, bold: true });
  if (ctx.notes?.trim()) {
    kit.heading("הערות", 11);
    kit.text(ctx.notes.trim());
  }
  kit.gap(8);
  kit.text("נא לאשר זמינות בגוון המבוקש, מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`הזמנת פרופילים · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

export function profileOrderCsv(rows: ProfileOrderRow[], withPrices = false): string {
  return toCsv([
    ["ספק", "סדרה", "מק״ט", "תיאור", "אורך מוט (מ״מ)", "מוטות", "ק״ג למוט", "סה״כ ק״ג", ...(withPrices ? ["מחיר לק״ג", "סה״כ"] : [])],
    ...rows.map((r) => [
      r.supplier,
      r.series,
      r.makat,
      r.name,
      r.stockMm,
      r.bars,
      r.barKg ? r.barKg.toFixed(3) : "",
      rowKg(r).toFixed(2),
      ...(withPrices ? [r.kgPrice ?? "", rowCost(r)?.toFixed(2) ?? ""] : []),
    ]),
  ]);
}
