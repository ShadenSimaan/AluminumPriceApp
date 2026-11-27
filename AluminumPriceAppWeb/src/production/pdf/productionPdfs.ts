// Internal production documents. Glass and hardware orders go to suppliers and carry no customer
// prices; the cutting list and the cost report are internal.
import { rgb } from "pdf-lib";
import { drawLine } from "../../rfq/pdf/pdfText";
import type { GlassRow, HardwareNeed, ProjectCosting } from "../compute";
import { OPENING_KIND_LABELS } from "../compute";
import { barPatterns } from "../cutting";
import { ACCENT, createDoc, fmtDate, fmtMm, fmtMoney, fmtNum, INK, MUTED, RULE, WARN, WARN_FILL, type TableRow } from "./docKit";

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
  kit.text("כל המידות במילימטרים והן מידות חיתוך הזכוכית בפועל (רוחב × גובה), לא מידות החלון.", { size: 9, color: MUTED });
  kit.gap(4);
  const tableRows: TableRow[] = rows.map((r) => ({
    cells: [
      r.reference,
      r.location || "—",
      r.series || "—",
      r.openingLabel || "—",
      r.glassTypeName,
      fmtMm(r.widthMm),
      fmtMm(r.heightMm),
      r.config || "—",
      String(r.qty),
      r.areaM2 ? fmtNum(r.areaM2, 2) : "—",
      [r.needsReview ? "לאימות" : "", r.notes].filter(Boolean).join(" · "),
    ],
    fill: r.needsReview ? WARN_FILL : undefined,
  }));
  const totalQty = rows.reduce((s, r) => s + r.qty, 0);
  const totalArea = rows.reduce((s, r) => s + r.areaM2, 0);
  tableRows.push({ cells: ["סה״כ", "", "", "", "", "", "", "", String(totalQty), fmtNum(totalArea, 2), ""], bold: true });
  kit.table(
    [
      { header: "מספר פריט", width: 7 },
      { header: "מיקום", width: 9 },
      { header: "סדרת פרופיל", width: 6, align: "center" },
      { header: "סוג פתיחה", width: 15 },
      { header: "סוג זכוכית", width: 9 },
      { header: "רוחב זכוכית (מ״מ)", width: 7, align: "center", ltr: true },
      { header: "גובה זכוכית (מ״מ)", width: 7, align: "center", ltr: true },
      { header: "הרכב זכוכית", width: 7, align: "center", ltr: true },
      { header: "כמות", width: 5, align: "center", ltr: true },
      { header: "שטח זכוכית במ״ר", width: 7, align: "center", ltr: true },
      { header: "הערות ומפרט נוסף", width: 21 },
    ],
    tableRows
  );
  // Totals per glass type and build-up.
  const byType = new Map<string, { qty: number; area: number }>();
  for (const r of rows) {
    const key = `${r.glassTypeName} ${r.config}`.trim();
    const t = byType.get(key) ?? { qty: 0, area: 0 };
    t.qty += r.qty;
    t.area += r.areaM2;
    byType.set(key, t);
  }
  kit.heading("סיכום לפי סוג זכוכית", 11);
  kit.table(
    [
      { header: "סוג והרכב", width: 3 },
      { header: "כמות יחידות", width: 1, align: "center", ltr: true },
      { header: "שטח במ״ר", width: 1, align: "center", ltr: true },
    ],
    [...byType.entries()].map(([k, v]) => ({ cells: [k, String(v.qty), fmtNum(v.area, 2)] }))
  );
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

export async function buildHardwareOrderPdf(
  rows: HardwareNeed[],
  ctx: ProjectDocContext,
  opts: { withPrices: boolean }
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
  const cols = [
    { header: "מק״ט", width: 2, align: "center" as const, ltr: true },
    { header: "תיאור", width: 7 },
    { header: "סדרה", width: 1.6, align: "center" as const },
    { header: "ספק", width: 1.8 },
    { header: "כמות", width: 1.4, align: "center" as const, ltr: true },
    { header: "יחידה", width: 1.2, align: "center" as const },
    ...(opts.withPrices
      ? [
          { header: "מחיר יח׳", width: 1.8, align: "center" as const, ltr: true },
          { header: "סה״כ", width: 1.8, align: "center" as const, ltr: true },
        ]
      : []),
  ];
  const tableRows: TableRow[] = rows.map((h) => ({
    cells: [
      h.makat,
      `${h.name}${h.verified ? "" : " *"}`,
      h.series === "*" ? "כללי" : h.series,
      h.supplier,
      fmtNum(h.qty, 1),
      BASIS_UNIT[h.basis],
      ...(opts.withPrices ? [h.unitPrice ? fmtMoney(h.unitPrice) : "—", h.unitPrice ? fmtMoney(h.unitPrice * h.qty) : "—"] : []),
    ],
  }));
  if (opts.withPrices) {
    const total = rows.reduce((s, h) => s + h.qty * h.unitPrice, 0);
    tableRows.push({ cells: ["", "סה״כ (לפני מע״מ)", "", "", "", "", "", fmtMoney(total)], bold: true });
  }
  kit.table(cols, tableRows);
  if (rows.some((h) => !h.verified)) {
    kit.text("* כמות ברירת מחדל לפי כללי הפרזול — יש לאשר מול קטלוג הספק לפני הזמנה.", { size: 8.5, color: WARN });
  }
  if (ctx.notes?.trim()) {
    kit.heading("הערות", 11);
    kit.text(ctx.notes.trim());
  }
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
    ],
    [
      ["אלומיניום (כולל פחת חיתוך)", c.aluminum],
      ["זכוכית", c.glass],
      ["פרזול ואביזרים", c.hardware],
      ["תריסים", c.shutters],
      ["רשתות", c.screens],
      ["ייצור והתקנה", c.labor],
      ["הובלה והוצאות נוספות", c.extras],
    ]
      .map(([label, v]) => ({ cells: [label as string, fmtMoney(v as number), pct(v as number)] }))
      .concat([{ cells: ["סה״כ עלויות", fmtMoney(c.total), "100%"], bold: true } as TableRow])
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
  if (costing.missing.length) {
    kit.heading("נתונים חסרים / לאימות", 11);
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
