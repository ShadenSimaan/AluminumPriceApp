// Internal production documents. Glass and hardware orders go to suppliers and carry no customer
// prices; the cutting list and the cost report are internal.
import { rgb, type PDFDocument, type PDFImage } from "pdf-lib";
import { drawLine, measure, wrap } from "../../rfq/pdf/pdfText";
import type { HardwareNeed, ProjectCosting } from "../compute";
import type { CustomerCostView } from "../customerCosts";
import { OPENING_KIND_LABELS } from "../compute";
import { COST_CATEGORY_LABELS, CONFIDENCE_LABELS } from "../estimates";
import { ACCENT, createDoc, FILL, fmtDate, fmtMm, fmtMoney, fmtNum, INK, MUTED, RULE, WARN, WARN_FILL, type Column, type DocKit, type TableRow } from "./docKit";
import { buildText, buildThicknessMm, gapShort, glassTypeShort, paneShort } from "../glassRules";
import { lineAreaM2, linePrice, orderByBuild, orderNumberText, orderTotals } from "../glassOrders";
import type { CostingSettings, GlassOrder, GlassSupplierContact, GlassType } from "../types";
import { rowCost, rowKg, type ProfileOrderRow } from "../profileOrder";
import { makatImageUrl } from "../profileImages";
import { AXIS_LABEL, shapeKey, shapePolygon, type CutInfo } from "../cutShapes";
import { kerfAlongBar } from "../cutting";
import { MOTOR_CONTROL_LABELS, MOTOR_SIDE_LABELS, motorOrderTotal, motorsByCapacity, type MotorOrderRow } from "../motorOrder";
import { ANCHOR_LABELS, BOX_ANCHOR_LABELS, blindBox, blindFrameMeters, blindProductScene, profileOverrideText, blindSectionScene, blindTotals, isBlindRowComplete, mmPair, sillSectionScene, type BlindFrameRow, type BlindFrameSpec, type BlindScene } from "../blindFrame";
import { paneShapeCell, windowShapeCell } from "./shapeCells";
import type { RfqItem } from "../../rfq/types";
import { hasShutter, preframeShape, preframeTotals, rowMeters, totalHeightCm, type PreframeOrder, type PreframeRow } from "../preframeOrder";
import type { BoxOrderRow, ShutterOrderRow } from "../boxShutterOrder";

export type ProjectDocContext = {
  customerName: string;
  /** e.g. "הצעה מס׳ 0012" */
  quoteLabel: string;
  dateMs: number;
  supplierName?: string;
  notes?: string;
  /** Drawing of every quote item, by line id and by item reference (see shapeCells.itemShapes): a small shape per row. */
  shapes?: Map<string, RfqItem>;
};

const BASIS_UNIT: Record<HardwareNeed["basis"], string> = {
  item: "יח׳",
  sash: "יח׳",
  sash_perimeter_m: "מ״א",
  frame_perimeter_m: "מ״א",
  glass_perimeter_m: "מ״א",
  extra_leaf: "יח׳",
  frame_width_m: "מ״א",
  sash_height_m: "מ״א",
};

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
  const photoOf = (h: HardwareNeed) => h.image || makatImageUrl(h.makat);
  const photos = opts.photos === false ? new Map<string, PDFImage>() : await loadImages(kit.doc, rows.map(photoOf).filter((x): x is string => Boolean(x)));
  /** No photo: the window the item is for, when it is for one window only. */
  const shapeOf = (h: HardwareNeed) => {
    const refs = [...new Set((h.uses ?? []).map((u) => u.reference))];
    return refs.length === 1 ? windowShapeCell(ctx.shapes?.get(refs[0]), 46) : undefined;
  };
  const withPhotos = photos.size > 0 || rows.some((h) => shapeOf(h));
  const cols = [
    ...(withPhotos ? [{ header: photos.size ? "תמונה" : "צורה", width: 2.4, align: "center" as const }] : []),
    { header: "מק״ט", width: 1.8, align: "center" as const, ltr: true, bold: true },
    { header: "תיאור", width: 6.2 },
    { header: "כמות", width: 1.3, align: "center" as const, ltr: true, bold: true, scale: 1.15 },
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
    const src = photoOf(h);
    const img = src ? photos.get(src) : undefined;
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
      ...(withPhotos ? (img ? { images: [img], imageH: 60 } : { drawings: [shapeOf(h)] }) : {}),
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
    const withShapes = [...byRef.keys()].some((ref) => windowShapeCell(ctx.shapes?.get(ref)));
    kit.table(
      [
        ...(withShapes ? [{ header: "צורה", width: 2.2, align: "center" as const }] : []),
        { header: "פריט", width: 2 },
        { header: "מיקום", width: 2.4 },
        { header: "אביזרים (מק״ט × כמות)", width: 11 },
      ],
      [...byRef.entries()].map(([ref, e]) => ({
        cells: [...(withShapes ? [""] : []), ref, e.location || "—", e.items.map((i) => `${i.makat} ${i.name} × ${fmtNum(i.qty, i.qty % 1 ? 1 : 0)} ${i.unit}`).join("\n")],
        ...(withShapes ? { drawings: [windowShapeCell(ctx.shapes?.get(ref))] } : {}),
      })),
      { size: 8.5 }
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

/**
 * Cutting list for the workshop (internal). Arranged per series → per makat: a card with the profile's drawing and
 * its numbers, one drawn bar per cutting pattern (to scale, right to left like the saw table: trim, pieces with
 * their length and item number, offcut), and a check list of the lengths to cut. Then the item key and the cutting
 * list per item: every piece with its direction (L/H), position, length, end angles and its cutting shape (צורת
 * חיתוך) drawn as a vector in the row — from the Klil catalog tables, or marked "לאימות" when the catalog has none.
 */
export async function buildCuttingPdf(
  costing: ProjectCosting,
  ctx: ProjectDocContext,
  settings: { kerfMm: number; trimMm: number; minReusableMm?: number; stockLengthMm?: number },
  opts: { photos?: boolean } = {}
): Promise<Uint8Array> {
  const kit = await createDoc({ title: "מידות חיתוך", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: true });
  const groups = [...costing.groups].sort(
    (a, b) => a.series.localeCompare(b.series, undefined, { numeric: true }) || a.makat.localeCompare(b.makat, undefined, { numeric: true })
  );
  const right = kit.W - kit.M;
  const minReusable = settings.minReusableMm ?? 0;

  // Item numbers: the lines with pieces, in quotation order — printed under every piece as (n).
  const cutLines = costing.lines.filter((l) => l.pieces.length);
  const noOf = (ref?: string) => ref ?? "";

  kit.meta([
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ["מוט / מסור / קצוות", `${fmtMm(settings.stockLengthMm ?? groups[0]?.plan.stockMm ?? 6000)} · ${fmtMm(settings.kerfMm)} · ${fmtMm(settings.trimMm)} מ״מ`],
  ]);
  kit.gap(4);

  // ---- KPI tiles (one slim row)
  const bars = groups.reduce((s, g) => s + g.plan.bars.length, 0);
  const cuts = groups.reduce((s, g) => s + g.pieces.reduce((n, p) => n + p.count, 0), 0);
  const kg = groups.reduce((s, g) => s + g.purchasedKg, 0);
  const purchasedMm = groups.reduce((s, g) => s + g.plan.purchasedMm, 0);
  const netMm = groups.reduce((s, g) => s + g.plan.netMm, 0);
  const reusableMm = groups.reduce((s, g) => s + g.plan.reusableMm, 0);
  const tiles: [string, string][] = [
    ["מק״טים", String(groups.length)],
    ["מוטות לחיתוך", String(bars)],
    ["חיתוכים", String(cuts)],
    ["ק״ג אלומיניום", fmtNum(kg, 1)],
    ["ניצולת", purchasedMm ? `${fmtNum((netMm / purchasedMm) * 100, 1)}%` : "—"],
    ["שאריות לשימוש", reusableMm ? `${fmtNum(reusableMm / 1000, 2)} מ׳` : "—"],
  ];
  {
    const gap = 6;
    const h = 38;
    const w = (kit.contentW - gap * (tiles.length - 1)) / tiles.length;
    kit.ensure(h + 6);
    tiles.forEach(([label, value], i) => {
      const x = right - (i + 1) * w - i * gap;
      kit.page.drawRectangle({ x, y: kit.y - h, width: w, height: h, color: FILL, borderColor: RULE, borderWidth: 0.5 });
      drawLine(kit.page, kit.fonts, label, x + w - 6, kit.y - 13, { size: 9.5, color: MUTED, align: "right", docRtl: true });
      drawLine(kit.page, kit.fonts, value, x + w - 6, kit.y - 31, { size: 15, bold: true, color: ACCENT, align: "right", docRtl: true });
    });
    kit.y -= h + 6;
  }
  kit.text(
    `מקרא: כל שורה = מוט בקנה מידה, מימין לשמאל · ×N = מספר מוטות זהים · אפור = קצה (${fmtMm(settings.trimMm)} מ״מ) · כחול = חלק: אורך במ״מ ו(שם החלון) · ירוק = שארית לשמירה${
      minReusable ? ` (${fmtMm(minReusable)}+ מ״מ)` : ""
    } · כתום = פחת · כל חלק מצויר בצורת החיתוך שלו (ישר / 45°) כפי שבקטלוג קליל, מקווקו = צורה לאימות · L = רוחב, H = גובה · חיתוך 45° מוריד מסור ×1.41 · ריבוע = סימון חיתוך שבוצע (ריבוע לכל מוט, ״הושלם״ לכל המק״ט — ניתן לסמן במחשב או בעט)`,
    { size: 8.5, color: MUTED }
  );
  kit.gap(4);

  const photos =
    opts.photos === false ? new Map<string, PDFImage>() : await loadImages(kit.doc, groups.map((g) => makatImageUrl(g.makat)).filter((x): x is string => Boolean(x)));
  const photoOf = (makat: string) => {
    const url = makatImageUrl(makat);
    return url ? photos.get(url) : undefined;
  };

  // ---- Per makat: a slim header with the drawing, then one bar per cutting pattern.
  type Pattern = { bar: (typeof groups)[number]["plan"]["bars"][number]; count: number; first: number };
  const patternsOf = (g: (typeof groups)[number]): Pattern[] => {
    const map = new Map<string, Pattern>();
    g.plan.bars.forEach((bar, i) => {
      const key = bar.cuts.map((c) => `${c.lengthMm.toFixed(1)}:${c.ref ?? ""}`).join("|");
      const hit = map.get(key);
      if (hit) hit.count += 1;
      else map.set(key, { bar, count: 1, first: i + 1 });
    });
    return [...map.values()];
  };

  // Layout of a makat block: a header card beside the profile's drawing (large, so its shape is easy to recognise at
  // the saw), then every cutting pattern across the whole page: [×N] [bar], and under it the remnant and the
  // tick-boxes, one per bar.
  const PHOTO_BOX = 104;
  const LABEL_W = 36;
  const STATS_W = 150;
  const BOX = 14;
  const BOX_GAP = 4;
  const BAR_H = 24;
  const BOXES_PER_LINE = Math.floor((kit.contentW - LABEL_W - STATS_W) / (BOX + BOX_GAP));
  const PIECE_SIZE = 12;
  const SMALL_PIECE = 9;
  const form = kit.doc.getForm();
  let fieldNo = 0;
  /** A tick-box that can be ticked in the PDF viewer, and is printed as an empty box to mark by hand. */
  const tickBox = (x: number, y: number, size: number, name: string) => {
    kit.page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1), borderColor: INK, borderWidth: 0.8 });
    // Field names may not contain "." (pdf-lib reads it as a hierarchy); keep them ASCII and unique.
    const cb = form.createCheckBox(`${name.replace(/[^A-Za-z0-9_-]/g, "_")}_${++fieldNo}`);
    cb.addToPage(kit.page, { x, y, width: size, height: size, borderColor: INK, borderWidth: 0.8, backgroundColor: rgb(1, 1, 1), textColor: rgb(0.05, 0.45, 0.2) });
  };
  const barRight = right - LABEL_W;
  const barW = barRight - kit.M;
  const rowH = (n: number) => BAR_H + 4 + Math.max(1, Math.ceil(n / BOXES_PER_LINE)) * (BOX + BOX_GAP) + 5;
  for (const g of groups) {
    const pats = patternsOf(g);
    const img = photoOf(g.makat);
    const cardRight = img ? right - PHOTO_BOX - 6 : right;
    const cardW = cardRight - kit.M;
    const pieceCount = g.pieces.reduce((n, p) => n + p.count, 0);
    const title = wrap(`מק״ט ${g.makat} — ${g.name} · סדרה ${g.series}`, kit.fonts, 14, cardW - 16, true);
    const stats = wrap(
      `${pieceCount} חיתוכים · ${fmtNum(g.weightGm, 0)} ג׳/מ׳ · ${fmtNum(g.purchasedKg, 2)} ק״ג · ניצולת ${
        g.plan.purchasedMm ? fmtNum((g.plan.netMm / g.plan.purchasedMm) * 100, 1) : "—"
      }% · פחת ${fmtNum(g.plan.wasteRatio * 100, 1)}%${g.plan.reusableMm ? ` · שאריות לשימוש ${fmtNum(g.plan.reusableMm / 1000, 2)} מ׳` : ""}${g.supplier ? ` · ספק ${g.supplier}` : ""}`,
      kit.fonts,
      11,
      cardW - 16
    );
    const headH = Math.max(img ? PHOTO_BOX : 0, 8 + title.length * 18 + stats.length * 15 + 28);
    // Keep the header with at least two patterns, or the whole makat when it is short.
    kit.ensure(headH + 4 + pats.slice(0, 2).reduce((h, p) => h + rowH(p.count), 0));
    const top = kit.y;
    if (img) {
      kit.page.drawRectangle({ x: right - PHOTO_BOX, y: top - headH, width: PHOTO_BOX, height: headH, color: rgb(1, 1, 1), borderColor: RULE, borderWidth: 0.6 });
      const d = img.scaleToFit(PHOTO_BOX - 6, headH - 6);
      kit.page.drawImage(img, { x: right - PHOTO_BOX + (PHOTO_BOX - d.width) / 2, y: top - headH + (headH - d.height) / 2, width: d.width, height: d.height });
    }
    kit.page.drawRectangle({ x: kit.M, y: top - headH, width: cardW, height: headH, color: FILL, borderColor: RULE, borderWidth: 0.5 });
    title.forEach((t, n) => drawLine(kit.page, kit.fonts, t, cardRight - 8, top - 18 - n * 18, { size: 14, bold: true, color: INK, align: "right", docRtl: true }));
    stats.forEach((t, n) => drawLine(kit.page, kit.fonts, t, cardRight - 8, top - 18 - title.length * 18 + 1 - n * 15, { size: 11, color: MUTED, align: "right", docRtl: true }));
    const footY = top - headH + 9;
    drawLine(kit.page, kit.fonts, `${g.plan.bars.length === 1 ? "מוט אחד" : `${g.plan.bars.length} מוטות`} × ${fmtMm(g.plan.stockMm)}`, cardRight - 8, footY, { size: 14, bold: true, color: ACCENT, align: "right", docRtl: true });
    // Whole makat done.
    const doneBox = 17;
    tickBox(kit.M + 8, footY - 3, doneBox, `makat_${g.makat}_done`);
    drawLine(kit.page, kit.fonts, "הושלם", kit.M + 8 + doneBox + 5, footY + 1, { size: 12, bold: true, color: INK, align: "left", docRtl: true });
    kit.y = top - headH - 5;

    if (g.plan.oversize.length) {
      kit.text(`חלקים ארוכים מהמוט (${g.plan.oversize.map((p) => fmtMm(p.lengthMm)).join(", ")} מ״מ) — נדרש מוט ארוך יותר או חיבור. לא נכללו בתכנית.`, {
        size: 9,
        color: WARN,
        bold: true,
      });
    }

    for (const [pi, pat] of pats.entries()) {
      const rh = rowH(pat.count);
      kit.ensure(rh + (pi === pats.length - 1 ? 18 : 0)); // the last bar keeps the line of lengths with it
      const y0 = kit.y - 2;
      const scale = barW / pat.bar.stockMm;
      drawLine(kit.page, kit.fonts, `×${pat.count}`, right - 2, y0 - 17, { size: 15, bold: true, color: ACCENT, align: "right", docRtl: false });
      const yb = y0 - BAR_H;
      kit.page.drawRectangle({ x: barRight - barW, y: yb, width: barW, height: BAR_H, color: rgb(0.98, 0.98, 0.98), borderColor: RULE, borderWidth: 0.5 });
      let x = barRight;
      const trimW = settings.trimMm * scale;
      if (trimW > 0) {
        kit.page.drawRectangle({ x: x - trimW, y: yb, width: trimW, height: BAR_H, color: rgb(0.8, 0.8, 0.82) });
        x -= trimW;
      }
      const textY = yb + (BAR_H - PIECE_SIZE * 0.72) / 2;
      pat.bar.cuts.forEach((c, i) => {
        const w = c.lengthMm * scale;
        // The piece in its cutting shape (straight / slanted ends as in the Klil catalog); dashed when not verified.
        drawPieceShape(kit.page, c.cut, x - w, yb, w, BAR_H, i % 2 ? rgb(0.82, 0.9, 0.97) : rgb(0.7, 0.83, 0.95));
        const n = noOf(c.ref);
        // L = width (horizontal), H = height (vertical) — printed with every piece.
        const len = `${fmtMm(c.lengthMm)}${c.cut?.axis ? ` ${c.cut.axis}` : ""}`;
        const full = n ? `${len} (${n})` : len;
        // The largest label that fits the piece: length L/H (item no.), then length L/H, then smaller.
        const fit = [
          { t: full, size: PIECE_SIZE },
          { t: len, size: PIECE_SIZE },
          { t: len, size: SMALL_PIECE },
          { t: fmtMm(c.lengthMm), size: SMALL_PIECE },
        ].find((o) => measure(o.t, kit.fonts, o.size, true) + 4 <= w);
        if (fit) drawLine(kit.page, kit.fonts, fit.t, x - w / 2, fit.size === PIECE_SIZE ? textY : yb + (BAR_H - SMALL_PIECE * 0.72) / 2, { size: fit.size, bold: true, color: INK, align: "center", docRtl: false });
        x -= w;
        // Saw loss along the bar: kerf / sin θ for an angled cut (45° → ×1.41), as in the optimiser.
        const k = kerfAlongBar(c, settings.kerfMm) * scale;
        if (k > 0) kit.page.drawRectangle({ x: x - Math.max(k, 0.8), y: yb, width: Math.max(k, 0.8), height: BAR_H, color: rgb(0.2, 0.22, 0.26) });
        x -= k;
      });
      const off = pat.bar.offcutMm;
      const offW = Math.max(0, x - (barRight - barW));
      if (off >= 1 && offW > 0) {
        const reusable = minReusable > 0 && off >= minReusable;
        kit.page.drawRectangle({
          x: barRight - barW,
          y: yb,
          width: offW,
          height: BAR_H,
          color: reusable ? rgb(0.86, 0.95, 0.87) : WARN_FILL,
          borderColor: reusable ? rgb(0.3, 0.6, 0.35) : WARN,
          borderWidth: 0.4,
        });
        const offText = fmtMm(Math.round(off));
        if (measure(offText, kit.fonts, 11, false) + 4 <= offW)
          drawLine(kit.page, kit.fonts, offText, barRight - barW + offW / 2, yb + (BAR_H - 11 * 0.72) / 2, { size: 11, color: reusable ? rgb(0.15, 0.45, 0.2) : WARN, align: "center", docRtl: false });
      }
      const waste = off / pat.bar.stockMm;
      drawLine(kit.page, kit.fonts, `שארית ${fmtMm(Math.round(off))} · ${fmtNum(waste * 100, 1)}%`, barRight, yb - 15, {
        size: 11,
        color: waste > 0.15 ? WARN : MUTED,
        align: "right",
        docRtl: true,
      });
      // One tick-box per bar of this pattern: mark each bar once it is cut.
      for (let b = 0; b < pat.count; b++) {
        const line = Math.floor(b / BOXES_PER_LINE);
        const col = b % BOXES_PER_LINE;
        tickBox(barRight - STATS_W - BOX - col * (BOX + BOX_GAP), yb - 4 - BOX - line * (BOX + BOX_GAP), BOX, `bar_${g.makat}_${pat.first + b}`);
      }
      kit.y = y0 - rh + 2;
    }

    // The lengths to cut, on one line: length × count, L/H and the end angles (right / left as drawn).
    const lengths = new Map<string, { len: number; count: number; angle?: string; cut?: CutInfo }>();
    for (const p of g.pieces) {
      const key = `${p.lengthMm}|${p.angle ?? ""}|${p.cut?.axis ?? ""}|${shapeKey(p.cut?.shape ?? null)}`;
      const e = lengths.get(key) ?? { len: p.lengthMm, count: 0, angle: p.angle, cut: p.cut };
      e.count += p.count;
      lengths.set(key, e);
    }
    kit.text(
      `לחיתוך: ${[...lengths.values()]
        .sort((a, b) => b.len - a.len)
        .map((e) => `${fmtMm(e.len)}×${e.count}${e.cut?.axis ? ` ${AXIS_LABEL[e.cut.axis]}` : ""} ${cutAnglesShort(e.cut)}${e.angle && !/^90/.test(e.angle) ? ` (${e.angle})` : ""}`)
        .join(" · ")}`,
      { size: 9.5, bold: true, color: INK }
    );
    kit.gap(10);
  }

  // ---- Item key with each item's pieces (for assembly), as one compact table.
  if (cutLines.length) {
    kit.heading("מפתח פריטים וחלקים להרכבה", 10.5);
    const cutShapes = cutLines.map((l) => windowShapeCell(ctx.shapes?.get(l.lineId) ?? ctx.shapes?.get(l.reference)));
    const withShapes = cutShapes.some(Boolean);
    kit.table(
      [
        ...(withShapes ? [{ header: "צורה", width: 1.1, align: "center" as const }] : []),
        { header: "חלון", width: 3 },
        { header: "רוחב × גובה", width: 1.4, align: "center", ltr: true, bold: true },
        { header: "כמות", width: 0.6, align: "center", ltr: true, bold: true },
        { header: "חלקים (מק״ט: אורך × כמות)", width: 6, ltr: true },
      ],
      cutLines.map((l, i) => ({
        ...(withShapes ? { drawings: [cutShapes[i]] } : {}),
        cells: [
          ...(withShapes ? [""] : []),
          `${[l.reference, l.location].filter(Boolean).join("\n")}\n${l.template?.name ?? "—"}${l.kind ? ` · ${OPENING_KIND_LABELS[l.kind]}` : ""}`,
          `${l.widthMm}\u00a0×\u00a0${l.heightMm}`,
          String(l.units),
          l.pieces.map((p) => `${p.makat}:\u00a0${fmtMm(p.lengthMm)}×${p.count}`).join(" · "),
        ],
        ...(l.issues.some((x) => x.level === "error") ? { color: WARN } : {}),
      })),
      { size: 8.5 }
    );
    for (const line of cutLines)
      for (const w of line.issues.filter((x) => x.level === "error" || /לא נכלל|שונה מהקטלוג/.test(x.text))) kit.text(`שימו לב, חלון ${line.reference}: ${w.text}`, { size: 8.5, color: WARN });

  }
  return kit.finish(`מידות חיתוך · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

/** A piece of a drawn bar in its cutting shape; (x, y) = bottom-left corner of its slot. */
function drawPieceShape(page: DocKit["page"], cut: CutInfo | undefined, x: number, y: number, w: number, h: number, fill: ReturnType<typeof rgb>) {
  const shape = cut?.shape;
  if (!shape || (shape.left.deg >= 90 && shape.right.deg >= 90)) {
    page.drawRectangle({ x, y, width: w, height: h, color: fill, borderColor: shape || !cut ? ACCENT : WARN, borderWidth: shape || !cut ? 0.5 : 0.8, ...(shape || !cut ? {} : { borderDashArray: [2.5, 1.5] }) });
    return;
  }
  const path = shapePolygon(shape, w, h)
    .map(([px, py], k) => `${k ? "L" : "M"} ${px.toFixed(2)} ${py.toFixed(2)}`)
    .join(" ");
  page.drawSvgPath(`${path} Z`, { x, y: y + h, color: fill, borderColor: ACCENT, borderWidth: 0.6 });
}

/**
 * Ends of a piece for the one-line summary: "ישר", "45°/45°", "ישר + 45°" or "צורה לאימות". Order-free wording on
 * purpose: the line mixes Hebrew and numbers, and the drawn shape in the per-item table shows which end is which.
 */
function cutAnglesShort(cut: CutInfo | undefined): string {
  if (!cut?.shape) return "צורה לאימות";
  const { left, right } = cut.shape;
  // No "°" here: next to Hebrew it flips to the wrong side of the number.
  if (left.deg === 90 && right.deg === 90) return "ישר";
  if (left.deg === 90 || right.deg === 90) return `ישר + זווית ${(left.deg === 90 ? right : left).deg}`;
  return `זווית ${left.deg}/${right.deg}`;
}

export async function buildCostReportPdf(costing: ProjectCosting, ctx: ProjectDocContext): Promise<Uint8Array> {
  const kit = await createDoc({ title: "חישוב עלויות ורווחיות", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: true });
  const c = costing.costs;
  const readyMade = (c.purchased ?? 0) > 0 && c.aluminum + c.glass + c.hardware + c.shutters + c.screens < 0.5;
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
        ["מנועים", c.motors, 0],
        ["תריסים", c.shutters, c.estimatedBy.shutters ?? 0],
        ["ארגזי תריס", c.boxes, 0],
        ["פריקסטים ומשקופי עיוור", c.frames, 0],
        ["רשתות", c.screens, c.estimatedBy.screens ?? 0],
        [readyMade ? "התקנה" : "ייצור והתקנה", c.labor, c.estimatedBy.labor ?? 0],
        [readyMade ? "מחיר הספק — לפני התוספת" : "רכש מוצרים מוכנים מהספק", c.purchased ?? 0, 0],
        ["אריזה והובלה אצל הספק", c.purchaseShipping ?? 0, 0],
        [readyMade ? "הובלה, מכס והוצאות יבוא" : "הובלה והוצאות נוספות", c.extras, 0],
        ["הובלה ועבודה מההצעה", c.quoteExpenses, 0],
      ] as [string, number, number][]
    )
      // Ready-made (imported) jobs: only the costs that apply to them.
      .filter(([label, v]) => v > 0.5 || (readyMade ? label === "התקנה" || label.startsWith("הובלה, מכס") : !["רכש", "אריזה", "מנועים", "ארגזי", "פריקסטים", "הובלה ועבודה"].some((x) => label.startsWith(x))))
      .map(([label, v, est]): TableRow => ({ cells: [label, fmtMoney(v), pct(v), est > 0 ? fmtMoney(est) : "—"], color: est > 0 ? WARN : undefined }))
      .concat([{ cells: ["סה״כ עלויות", fmtMoney(c.total), "100%", c.estimatedTotal > 0 ? fmtMoney(c.estimatedTotal) : "—"], bold: true } as TableRow])
  );
  kit.heading("עלות לפי פריט", 12);
  kit.table(
    [
      { header: "פריט", width: 3 },
      { header: "כמות", width: 0.7, align: "center", ltr: true },
      { header: "אלומיניום", width: 1.2, align: "center", ltr: true },
      { header: "זכוכית", width: 1.1, align: "center", ltr: true },
      { header: "פרזול", width: 1, align: "center", ltr: true },
      { header: "תריס, ארגז, רשת", width: 1.1, align: "center", ltr: true },
      { header: "עבודה", width: 1, align: "center", ltr: true },
      { header: "עלות", width: 1.2, align: "center", ltr: true },
      { header: "הכנסה", width: 1.2, align: "center", ltr: true },
      { header: "רווח", width: 1.2, align: "center", ltr: true },
    ],
    costing.lines.map((l) => ({
      cells: [
        [l.reference, l.location, l.supplier ? `רכש מהספק ${fmtMoney(l.purchaseCost)}` : l.template?.name ?? "ללא תבנית"].filter(Boolean).join("\n"),
        String(l.units),
        fmtMoney(l.aluminumCost),
        fmtMoney(l.glassCost),
        fmtMoney(l.hardwareCost),
        fmtMoney(l.shutterCost + l.frameCost + l.screenCost),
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

/** The job's expenses for the customer: windows at "מחיר הספק", packing, import costs, installation. No profit. */
export async function buildCustomerCostsPdf(view: CustomerCostView, ctx: ProjectDocContext): Promise<Uint8Array> {
  const kit = await createDoc({ title: "פירוט הוצאות הפרויקט", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}` });
  kit.meta([
    ["תאריך", fmtDate(ctx.dateMs)],
    ["לקוח", ctx.customerName],
    ["סה״כ הוצאות (לפני מע״מ)", fmtMoney(view.total)],
  ]);
  kit.heading("סיכום", 12);
  const summary: [string, number][] = [
    ["מחיר הספק", view.windows],
    ...(view.packing > 0 ? ([["אריזה והובלה מהספק", view.packing]] as [string, number][]) : []),
    ...view.extras.map((e) => [e.name, e.amount] as [string, number]),
    ...(view.installation > 0 ? ([["התקנה", view.installation]] as [string, number][]) : []),
  ];
  kit.table(
    [
      { header: "סעיף", width: 4 },
      { header: "סכום (לפני מע״מ)", width: 1.6, align: "center", ltr: true },
    ],
    summary
      .map(([label, v]): TableRow => ({ cells: [label, fmtMoney(v)] }))
      .concat([{ cells: ["סה״כ", fmtMoney(view.total)], bold: true } as TableRow])
  );
  kit.heading("מחיר הספק לפי פריט", 12);
  kit.table(
    [
      { header: "פריט", width: 1.1 },
      { header: "מיקום", width: 1.6 },
      { header: "סדרה", width: 1.4 },
      { header: "מידה (ס״מ)", width: 1.3, align: "center", ltr: true },
      { header: "כמות", width: 0.7, align: "center", ltr: true },
      { header: "מחיר הספק ליח׳", width: 1.4, align: "center", ltr: true },
      { header: "סה״כ", width: 1.4, align: "center", ltr: true },
    ],
    view.lines
      .map((l): TableRow => ({ cells: [l.reference, l.location || "—", l.series || "—", l.size || "—", String(l.units), fmtMoney(l.unitPrice), fmtMoney(l.total)] }))
      .concat([{ cells: ["סה״כ", "", "", "", String(view.lines.reduce((s, l) => s + l.units, 0)), "", fmtMoney(view.windows)], bold: true } as TableRow]),
    { size: 8.5 }
  );
  kit.gap(6);
  kit.text("הסכומים לפני מע״מ.", { size: 8.5, color: MUTED });
  return kit.finish(`פירוט הוצאות · ${ctx.customerName} · ${ctx.quoteLabel}`);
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
  const kit = await createDoc({ title: `הזמנת זכוכית ${orderNumberText(order)}`, subtitle: [order.customerName, opts.jobLabel].filter(Boolean).join(" · ") });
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
  kit.text("מידות במ״מ: רוחב × גובה של הזכוכית המוגמרת. הקיצורים מוסברים בסוף ההזמנה.", { size: 9, color: MUTED });
  kit.gap(4);
  // The build-up as numbers in its own columns (outside → inside), so the factory reads it at a glance.
  const rows: TableRow[] = order.lines.map((l, i) => {
    const area = lineAreaM2(l);
    const price = linePrice(l, settings).price;
    return {
      drawings: [undefined, paneShapeCell(l.widthMm, l.heightMm)],
      cells: [
        String(i + 1),
        "",
        // Everything that names the pane in one column, so the sizes can be printed large on a portrait page.
        [l.reference, l.location, l.series ? `סדרה ${l.series}` : "", l.needsReview ? "לאימות מידה" : "", l.notes].filter(Boolean).join("\n"),
        fmtMm(l.widthMm || null),
        fmtMm(l.heightMm || null),
        String(l.qty),
        paneShort(l.build.outer, types),
        l.build.inner ? gapShort(l.build) : "—",
        l.build.inner ? paneShort(l.build.inner, types) : "—",
        fmtNum(buildThicknessMm(l.build), 1),
        area ? fmtNum(area, 2) : "—",
        ...(opts.withPrices ? [fmtMoney(price), fmtMoney(area * price)] : []),
      ],
      fill: l.needsReview ? WARN_FILL : undefined,
    };
  });
  const t = orderTotals(order, settings);
  rows.push({
    cells: ["", "", "סה״כ", "", "", String(t.units), "", "", "", "", fmtNum(t.area, 2), ...(opts.withPrices ? ["", fmtMoney(t.cost)] : [])],
    bold: true,
  });
  kit.table(
    [
      { header: "#", width: 2, align: "center", ltr: true },
      { header: "צורה", width: 4.5, align: "center" },
      { header: "פריט ומיקום", width: 13 },
      { header: "רוחב", width: 5.5, align: "center", ltr: true, bold: true, scale: 1.15 },
      { header: "גובה", width: 5.5, align: "center", ltr: true, bold: true, scale: 1.15 },
      { header: "כמות", width: 4, align: "center", ltr: true, bold: true, scale: 1.15 },
      { header: "חוץ (מ״מ)", width: 6, align: "center" },
      { header: "מרווח", width: 4.5, align: "center" },
      { header: "פנים (מ״מ)", width: 6, align: "center" },
      { header: "עובי", width: 4, align: "center", ltr: true },
      { header: "מ״ר", width: 4.5, align: "center", ltr: true },
      ...(opts.withPrices
        ? ([
            { header: "₪/מ״ר", width: 5, align: "center", ltr: true },
            { header: "סה״כ ₪", width: 6, align: "center", ltr: true },
          ] as Column[])
        : []),
    ],
    rows,
    { size: 10 }
  );
  kit.heading("סיכום לפי הרכב", 11);
  kit.table(
    [
      { header: "הרכב (חוץ | מרווח | פנים)", width: 4, align: "center" },
      { header: "עובי (מ״מ)", width: 1, align: "center", ltr: true },
      { header: "יחידות", width: 1, align: "center", ltr: true },
      { header: "מ״ר", width: 1, align: "center", ltr: true },
    ],
    orderByBuild(order, types).map((b) => ({ cells: [b.short, fmtNum(b.thickness, 1), String(b.units), fmtNum(b.area, 2)] }))
  );
  if (order.notes.trim()) {
    kit.heading("הערות", 11);
    kit.text(order.notes.trim());
  }
  if (t.review > 0) {
    kit.gap(4);
    kit.text(`${t.review} שורות מסומנות "לאימות מידה" — נא לא לייצר לפני אישור המידות.`, { size: 9, color: WARN, bold: true });
  }
  glassLegend(kit, order, types);
  return kit.finish(`הזמנת זכוכית ${orderNumberText(order)} · ${order.customerName}`);
}

/** Explanations and declaration at the end of the glass order: what every column and abbreviation means. */
function glassLegend(kit: DocKit, order: GlassOrder, types: Map<string, GlassType>) {
  const builds = order.lines.map((l) => l.build);
  const panes = builds.flatMap((b) => (b.inner ? [b.outer, b.inner] : [b.outer]));
  const usedTypes = [...new Set(panes.map((p) => p.typeId))].filter((id) => id !== "clear" && types.has(id));
  const notes = [
    "מידות: כל המידות במילימטרים — רוחב × גובה של הזכוכית המוגמרת לחיתוך, לא מידות החלון.",
    "חוץ / מרווח / פנים: הרכב הזכוכית מבחוץ פנימה. חוץ = הזכוכית הפונה החוצה, מרווח = מרווח האוויר בבידודית, פנים = הזכוכית הפונה פנימה. \"—\" במרווח ובפנים = זכוכית יחידה (לא בידודית).",
    "מספר בלבד (למשל 5) = זכוכית שקופה רגילה בעובי זה.",
    "עובי = העובי הכולל של היחידה במ״מ.",
    ...(panes.some((p) => p.tempered) ? ["האות T — זכוכית מחוסמת (טמפרד)."] : []),
    ...(panes.some((p) => p.thickness.includes("+")) ? ["שני מספרים עם + (למשל 4+4) — זכוכית רבודה (טריפלקס) עם שכבת PVB."] : []),
    ...(builds.some((b) => b.inner && b.argon) ? ["הקיצור Ar — מילוי גז ארגון במרווח."] : []),
    ...(builds.some((b) => b.inner) ? ["ספייסר: אלומיניום, אלא אם צוין BL (ספייסר שחור) או WE (ספייסר חם Warm Edge)."] : []),
    ...usedTypes.map((id) => {
      const g = types.get(id)!;
      const short = glassTypeShort(id, types);
      return `זכוכית ${short}${g.nameEn && g.nameEn !== short ? ` (${g.nameEn})` : ""}${g.description ? ` — ${g.description}` : ""}`;
    }),
  ];
  kit.gap(6);
  kit.heading("הסברים וקיצורים", 11);
  for (const line of notes) kit.text(`• ${line}`, { size: 8.5, color: MUTED });
  kit.gap(6);
  kit.heading("הצהרה", 11);
  for (const line of [
    "המידות וההרכבים בהזמנה זו נמסרים לייצור כפי שהם — יש לייצר בדיוק לפי המידות והעוביים הרשומים.",
    "כל אי-התאמה, מידה חריגה או הרכב שאינו ניתן לייצור — יש לעדכן אותנו לפני הייצור. אין להחליף סוג או עובי זכוכית ללא אישור בכתב.",
    "שורות המסומנות \"לאימות מידה\" אינן לייצור עד לאישור סופי של המידה.",
    "נא לאשר בכתב את המחיר ואת מועד האספקה. תודה.",
  ])
    kit.text(`• ${line}`, { size: 9 });
}

export function glassFactoryOrderCsv(order: GlassOrder, settings: CostingSettings): string {
  const types = new Map(settings.glassTypes.map((t) => [t.id, t]));
  return toCsv([
    ["#", "מספר פריט", "מיקום", "סדרה", "רוחב (מ״מ)", "גובה (מ״מ)", "כמות", "חוץ (מ״מ)", "מרווח", "פנים (מ״מ)", "עובי (מ״מ)", "הרכב מלא", "שטח מ״ר", "מחיר למ״ר", "הערות"],
    ...order.lines.map((l, i) => [
      i + 1,
      l.reference,
      l.location,
      l.series,
      l.widthMm || "",
      l.heightMm || "",
      l.qty,
      paneShort(l.build.outer, types),
      l.build.inner ? gapShort(l.build) : "",
      l.build.inner ? paneShort(l.build.inner, types) : "",
      buildThicknessMm(l.build),
      buildText(l.build, types),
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
  opts: { withPrices?: boolean; photos?: boolean } = {}
): Promise<Uint8Array> {
  const kit = await createDoc({ title: `הזמנת חומר${ctx.supplierName ? ` — ${ctx.supplierName}` : ""}`, subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: opts.withPrices });
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ["גוון / צבע", ctx.color?.trim() || "לפי תיאום"],
  ]);
  kit.gap(4);
  kit.text("הכמויות במוטות שלמים לפי מיטוב החיתוך של הפרויקט. לכל מק״ט מצורף שרטוט החתך לזיהוי.", { size: 9, color: MUTED });
  kit.gap(4);
  const photos = opts.photos === false ? new Map<string, PDFImage>() : await loadImages(kit.doc, rows.map((r) => makatImageUrl(r.makat)).filter((x): x is string => Boolean(x)));
  const withPhotos = photos.size > 0;
  const bySeries = new Map<string, ProfileOrderRow[]>();
  for (const r of rows) bySeries.set(r.series || "—", [...(bySeries.get(r.series || "—") ?? []), r]);
  let totalBars = 0;
  let totalKg = 0;
  let totalCost = 0;
  for (const [series, list] of bySeries) {
    kit.heading(`סדרה ${series} · ${list.length} מק״טים · ${list.reduce((s, r) => s + r.bars, 0)} מוטות`, 11);
    list.sort((a, b) => a.makat.localeCompare(b.makat, undefined, { numeric: true }));
    const tableRows: TableRow[] = list.map((r) => {
      const kg = rowKg(r);
      const cost = rowCost(r);
      totalBars += r.bars;
      totalKg += kg;
      totalCost += cost ?? 0;
      const src = makatImageUrl(r.makat);
      return {
        cells: [
          ...(withPhotos ? [src && photos.has(src) ? "" : "—"] : []),
          r.makat,
          r.name + (r.note ? ` — ${r.note}` : r.extra ? " (נוסף ידנית)" : ""),
          fmtNum(r.stockMm / 1000, 1),
          String(r.bars),
          r.barKg ? fmtNum(r.barKg, 2) : "—",
          kg ? fmtNum(kg, 1) : "—",
          ...(opts.withPrices ? [r.kgPrice != null && r.barKg ? fmtMoney(r.barKg * r.kgPrice) : "—", cost != null ? fmtMoney(cost) : "—"] : []),
        ],
        ...(withPhotos ? { images: [src ? photos.get(src) : undefined], imageH: 60 } : {}),
      };
    });
    kit.table(
      [
        ...(withPhotos ? ([{ header: "שרטוט", width: 2.6, align: "center" }] as Column[]) : []),
        { header: "מק״ט", width: 1.6, align: "center", ltr: true, bold: true },
        { header: "תיאור", width: 5 },
        { header: "אורך מוט (מ׳)", width: 1.6, align: "center", ltr: true },
        { header: "מוטות", width: 1.3, align: "center", ltr: true, bold: true, scale: 1.15 },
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
  return kit.finish(`הזמנת חומר · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

export function profileOrderCsv(rows: ProfileOrderRow[], withPrices = false): string {
  return toCsv([
    ["ספק", "סדרה", "מק״ט", "תיאור", "אורך מוט (מ״מ)", "מוטות", "ק״ג למוט", "סה״כ ק״ג", ...(withPrices ? ["מחיר לק״ג", "סה״כ"] : [])],
    ...rows.map((r) => [
      r.supplier,
      r.series,
      r.makat,
      r.note ? `${r.name} — ${r.note}` : r.name,
      r.stockMm,
      r.bars,
      r.barKg ? r.barKg.toFixed(3) : "",
      rowKg(r).toFixed(2),
      ...(withPrices ? [r.kgPrice ?? "", rowCost(r)?.toFixed(2) ?? ""] : []),
    ]),
  ]);
}

/**
 * Motor order for the shutter-motor factory (Open Art): one row per motor position with the shutter size, weight
 * and the lifting capacity, cable side and control; a summary per capacity; explanations at the end.
 */
export async function buildMotorOrderPdf(
  rows: MotorOrderRow[],
  ctx: ProjectDocContext,
  opts: { withPrices: boolean; kgPerM2: number; supplierPhone?: string; supplierEmail?: string }
): Promise<Uint8Array> {
  const kit = await createDoc({ title: "הזמנת מנועים לתריסים", subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: opts.withPrices });
  const qty = rows.reduce((s, r) => s + r.qty, 0);
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ...(opts.supplierPhone || opts.supplierEmail ? ([["פרטי ספק", [opts.supplierPhone, opts.supplierEmail].filter(Boolean).join(" · ")]] as [string, string][]) : []),
    ["סה״כ מנועים", String(qty)],
  ]);
  kit.gap(4);

  kit.heading("ריכוז לפי כושר הרמה", 12);
  const summary = motorsByCapacity(rows);
  kit.table(
    [
      { header: "מנוע — מרים עד", width: 2.2, align: "center" },
      { header: "דגם / מק״ט", width: 2.4, align: "center", ltr: true },
      { header: "כמות", width: 1.2, align: "center", ltr: true },
      ...(opts.withPrices
        ? [
            { header: "מחיר ליח׳", width: 1.6, align: "center" as const, ltr: true },
            { header: "סה״כ", width: 1.6, align: "center" as const, ltr: true },
          ]
        : []),
    ],
    [
      ...summary.map((s) => ({
        cells: [
          isFinite(s.maxKg) ? `${s.maxKg} ק״ג` : "מעל הטווח — לתיאום",
          s.model || "—",
          String(s.qty),
          ...(opts.withPrices ? [s.price != null ? fmtMoney(s.price) : "—", s.price != null ? fmtMoney(s.price * s.qty) : "—"] : []),
        ],
        ...(isFinite(s.maxKg) ? {} : { color: WARN }),
      })),
      { cells: ["סה״כ", "", String(qty), ...(opts.withPrices ? ["", fmtMoney(motorOrderTotal(rows))] : [])], bold: true },
    ]
  );

  kit.heading("פירוט לפי פתח", 12);
  const motorShapes = rows.map((r) => windowShapeCell(ctx.shapes?.get(r.lineId) ?? ctx.shapes?.get(r.reference)));
  const motorWithShapes = motorShapes.some(Boolean);
  kit.table(
    [
      { header: "#", width: 0.6, align: "center", ltr: true },
      ...(motorWithShapes ? [{ header: "צורה", width: 1.1, align: "center" as const }] : []),
      { header: "פריט ומיקום", width: 2.6 },
      { header: "רוחב (ס״מ)", width: 1.1, align: "center", ltr: true, bold: true },
      { header: "גובה (ס״מ)", width: 1.1, align: "center", ltr: true, bold: true },
      { header: "משקל (ק״ג)", width: 1.1, align: "center", ltr: true },
      { header: "מנוע (ק״ג)", width: 1.1, align: "center", ltr: true, bold: true },
      { header: "כמות", width: 0.8, align: "center", ltr: true, bold: true },
      { header: "יציאת כבל", width: 1, align: "center" },
      { header: "שליטה", width: 1.2, align: "center" },
      ...(opts.withPrices ? [{ header: "מחיר", width: 1.2, align: "center" as const, ltr: true }] : []),
    ],
    rows.map((r, i) => ({
      ...(motorWithShapes ? { drawings: [undefined, motorShapes[i]] } : {}),
      cells: [
        String(r.no),
        ...(motorWithShapes ? [""] : []),
        [r.reference, r.location, r.model, r.note].filter(Boolean).join("\n"),
        fmtNum(r.widthCm, r.widthCm % 1 ? 1 : 0),
        fmtNum(r.heightCm, r.heightCm % 1 ? 1 : 0),
        fmtNum(r.weightKg, 1),
        r.overLimit ? "לתיאום" : `${r.maxKg}${r.manualCapacity ? " *" : ""}`,
        String(r.qty),
        MOTOR_SIDE_LABELS[r.side],
        MOTOR_CONTROL_LABELS[r.control],
        ...(opts.withPrices ? [r.price != null ? fmtMoney(r.price * r.qty) : "—"] : []),
      ],
      ...(r.overLimit ? { color: WARN, fill: WARN_FILL } : {}),
    })),
    { size: 8.5 }
  );
  if (opts.withPrices) kit.text(`סה״כ הזמנה (לפני מע״מ): ${fmtMoney(motorOrderTotal(rows))}`, { size: 11, bold: true });

  if (ctx.notes?.trim()) {
    kit.heading("הערות", 11);
    kit.text(ctx.notes.trim());
  }
  kit.heading("הסברים", 10);
  for (const t of [
    `משקל התריס חושב כרוחב (מ׳) × גובה (מ׳) × ${fmtNum(opts.kgPerM2, 1)} ק״ג למ״ר. המנוע שנבחר הוא הקטן ביותר שמרים את המשקל.`,
    "המידות הן מידות הפתח בהצעה (רוחב × גובה, בס״מ). יציאת כבל — הצד שבו יוצא הכבל כשמסתכלים על התריס מבפנים.",
    "כוכבית (*) ליד המנוע = נבחר ידנית. ״לתיאום״ = תריס כבד מהמנוע הגדול ברשימה — נא להציע פתרון (פיצול או מנוע מיוחד).",
  ])
    kit.text(t, { size: 8.5, color: MUTED });
  kit.gap(6);
  kit.text("נא לאשר זמינות, מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`הזמנת מנועים · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

export function motorOrderCsv(rows: MotorOrderRow[], withPrices: boolean): string {
  const head = ["#", "פריט", "מיקום", "רוחב ס״מ", "גובה ס״מ", "משקל ק״ג", "מנוע ק״ג", "דגם", "כמות", "יציאת כבל", "שליטה", ...(withPrices ? ["מחיר ליח׳", "סה״כ"] : []), "הערות"];
  const body = rows.map((r) => [
    r.no,
    r.reference,
    r.location,
    r.widthCm,
    r.heightCm,
    r.weightKg,
    r.overLimit ? "לתיאום" : r.maxKg,
    r.model,
    r.qty,
    MOTOR_SIDE_LABELS[r.side],
    MOTOR_CONTROL_LABELS[r.control],
    ...(withPrices ? [r.price ?? "", r.price != null ? r.price * r.qty : ""] : []),
    r.note,
  ]);
  return toCsv([head, ...body]);
}

// ---------------------------------------------------------------- הזמנת פריקסטים

/** "הזמנת פריקסטים", "הזמנת משקופי עיוור" or both — by what the order holds. */
export function preframeOrderTitle(order: PreframeOrder): string {
  const pre = order.rows.some((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const blind = order.blindRows.some(isBlindRowComplete);
  return blind && !pre ? "הזמנת משקופי עיוור" : blind ? "הזמנת פריקסטים ומשקופי עיוור" : "הזמנת פריקסטים";
}

export async function buildPreframeOrderPdf(order: PreframeOrder, ctx: ProjectDocContext, opts: { withPrices: boolean }): Promise<Uint8Array> {
  const title = preframeOrderTitle(order);
  const kit = await createDoc({ title, subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: opts.withPrices });
  const rows = order.rows.filter((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const blindRows = order.blindRows.filter(isBlindRowComplete);
  const t = preframeTotals(order);
  const bt = blindTotals(order.blindRows, order.blindPricePerM);
  kit.meta([
    ["לכבוד", order.supplier || ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    ...(order.material.trim() ? ([["חומר / פרופיל", order.material.trim()]] as [string, string][]) : []),
    ...(rows.length ? ([["סה״כ פריקסטים", `${t.pieces} · ${fmtNum(t.meters, 1)} מ׳ רץ`]] as [string, string][]) : []),
    ...(blindRows.length ? ([["סה״כ משקופי עיוור", `${bt.pieces} · ${fmtNum(bt.meters, 1)} מ׳ רץ`]] as [string, string][]) : []),
  ]);
  kit.gap(4);
  if (rows.length) {
  if (blindRows.length) kit.heading("פריקסטים", 12);
  // width × height and the bottom sill; columns nobody filled in (location, notes, an older shutter box or wall
  // thickness) are left out, so the others get the room
  listTable(
    kit,
    [
      { col: { header: "#", width: 0.6, align: "center", ltr: true }, cell: (_r, i) => String(i + 1), total: "סה״כ" },
      { col: { header: "פריט", width: 1.6 }, cell: (r) => r.reference || "—" },
      { col: { header: "מיקום", width: 2 }, cell: (r) => r.location, optional: true },
      { col: { header: "רוחב × גובה (ס״מ)", width: 1.6, align: "center", ltr: true }, cell: (r) => `${cmText(r.widthCm)}\u00a0×\u00a0${cmText(r.heightCm)}` },
      { col: { header: "ארגז ר×ג (ס״מ)", width: 1.4, align: "center", ltr: true }, cell: (r) => (hasShutter(r) ? `${cmText(r.shutterWidthCm)} × ${cmText(r.shutterHeightCm)}` : ""), optional: true },
      { col: { header: "עובי קיר", width: 0.9, align: "center", ltr: true }, cell: (r) => (r.wallThicknessCm > 0 ? cmText(r.wallThicknessCm) : ""), optional: true },
      { col: { header: "כמות", width: 0.7, align: "center", ltr: true }, cell: (r) => String(r.qty), total: String(t.pieces) },
      { col: { header: "סף תחתון", width: 1.5, align: "center" }, cell: (r) => (r.sides === 3 ? "בלי סף — דלת" : "עם סף") },
      { col: { header: "מטר רץ", width: 1, align: "center", ltr: true }, cell: (r) => fmtNum(rowMeters(r), 2), total: fmtNum(t.meters, 2) },
      ...(opts.withPrices
        ? [{ col: { header: "מחיר", width: 1.2, align: "center" as const, ltr: true }, cell: (r: PreframeRow) => (order.pricePerM ? fmtMoney(rowMeters(r) * order.pricePerM) : "—"), total: order.pricePerM ? fmtMoney(t.cost) : "—" }]
        : []),
      { col: { header: "הערות", width: 1.8 }, cell: (r) => r.note, optional: true },
    ],
    rows
  );
  drawPreframeShapes(kit, rows);
  if (opts.withPrices && order.pricePerM) kit.text(`מחיר למטר רץ: ${fmtMoney(order.pricePerM)} · סה״כ (לפני מע״מ): ${fmtMoney(t.cost)}`, { size: 11, bold: true });
  }
  if (blindRows.length) drawBlindFrames(kit, blindRows, order, opts.withPrices);
  if (order.notes.trim()) {
    kit.heading("הערות", 11);
    kit.text(order.notes.trim());
  }
  kit.heading("הסברים", 10);
  for (const line of [
    ...(rows.length
      ? [
          "פריקסטים: רוחב × גובה בס״מ (מידות חיצוניות), עם סף תחתון או בלי.",
          "בלי סף תחתון = דלת (3 צדדים): מסומן בשרטוט בקו מקווקו ובתווית כתומה. מטר רץ = היקף × כמות.",
        ]
      : []),
    ...(blindRows.length
      ? [
          "משקופי עיוור: חלון רוחב × גובה בס״מ, ועם ארגז — הארגז (למעלה, במרכז) רוחב × גובה. מידות הפרופילים במ״מ — בחתכים שליד כל משקוף (ובטבלה המשותפת כשהן זהות לכל המשקופים).",
          "בשרטוט: תעלות U בתוך הצדדים, העוגנים יוצאים מהצדדים, הסף למטה (או קו מקווקו — ללא סף = דלת), ורווחים בפינות = לא מחובר. ליד כל משקוף — חתך המשקוף וה-U, ומתחתיו חתך הסף, במידות של אותו משקוף. מטר רץ = היקף הצורה × כמות.",
        ]
      : []),
  ])
    kit.text(line, { size: 8.5, color: MUTED });
  kit.gap(6);
  kit.text("נא לאשר זמינות, מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`${title} · ${ctx.customerName} · ${ctx.quoteLabel}`);
}

/** Draws a drawing scene (y down) fitted and centred in a box whose top-left is (left, top). */
function drawScene(kit: DocKit, scene: BlindScene, left: number, top: number, boxW: number, boxH: number, maxScale = 1.4) {
  const page = kit.page;
  const k = Math.min(boxW / scene.width, boxH / scene.height, maxScale);
  const ox = left + (boxW - scene.width * k) / 2;
  const oy = top - (boxH - scene.height * k) / 2;
  const X = (x: number) => ox + x * k;
  const Y = (y: number) => oy - y * k;
  const lw = (w: number) => w * Math.max(k, 0.6);
  for (const p of scene.polys) {
    const d = p.pts.map(([x, y], n) => `${n ? "L" : "M"} ${x} ${y}`).join(" ") + " Z";
    page.drawSvgPath(d, { x: ox, y: oy, scale: k, color: hex(p.fill), borderColor: hex(p.stroke), borderWidth: lw(p.width ?? 0.7), borderDashArray: p.dash ? [3, 2] : undefined });
  }
  for (const l of scene.lines) page.drawLine({ start: { x: X(l.x1), y: Y(l.y1) }, end: { x: X(l.x2), y: Y(l.y2) }, thickness: lw(l.width ?? 0.7), color: hex(l.color), dashArray: l.dash ? [4, 3] : undefined, lineCap: 1 as never });
  for (const l of scene.labels) {
    const size = l.size * Math.max(0.9, Math.min(1.5, k));
    const numW = l.num ? measure(l.num, kit.fonts, size, l.bold) : 0;
    const heW = l.he ? measure(l.he, kit.fonts, size, l.bold) : 0;
    const both = numW && heW ? numW + heW + 3 : numW + heW;
    const start = l.align === "left" ? X(l.x) : l.align === "right" ? X(l.x) - both : X(l.x) - both / 2;
    // number first (left), then the Hebrew word, as on the page
    if (l.num) drawLine(page, kit.fonts, l.num, start, Y(l.y), { size, bold: l.bold, color: hex(l.color), align: "left", docRtl: false });
    if (l.he) drawLine(page, kit.fonts, l.he, start + (numW ? numW + 3 : 0) + heW, Y(l.y), { size, bold: l.bold, color: hex(l.color), align: "right", docRtl: true });
  }
}

const hex = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

/** One column of a list: its header, its cell per row, its total; `optional` = left out when no row has anything in it. */
type ListCol<R> = { col: Column; cell: (r: R, i: number) => string; total?: string; optional?: boolean };

/** A list with a total row, without the optional columns that are empty on every row (their room goes to the rest). */
function listTable<R>(kit: DocKit, cols: ListCol<R>[], rows: R[]) {
  const filled = (v: string) => v.trim() !== "" && v.trim() !== "—";
  const used = cols.filter((c) => !c.optional || rows.some((r, i) => filled(c.cell(r, i))));
  kit.table(
    used.map((c) => c.col),
    [...rows.map((r, i) => ({ cells: used.map((c) => c.cell(r, i) || "—") })), { cells: used.map((c) => c.total ?? ""), bold: true }],
    { size: 9 }
  );
}

/** "200 × 30", or "בלי ארגז". */
function boxText(r: BlindFrameRow, spec: BlindFrameSpec): string {
  const b = blindBox(r, spec);
  return b ? `${cmText(b.widthCm)} × ${b.heightCm > 0 ? cmText(b.heightCm) : "?"}` : "בלי ארגז";
}

/** The blind-frame part: the list, the order's profile sizes with the two cross-sections, and a drawing of each (with its own side views), one to a row. */
function drawBlindFrames(kit: DocKit, rows: BlindFrameRow[], order: PreframeOrder, withPrices: boolean) {
  const spec: BlindFrameSpec = order.blindSpec;
  const bt = blindTotals(rows, order.blindPricePerM, spec);
  kit.heading("משקופי עיוור", 12);
  // columns nobody filled in (location, notes, box, wall thickness) are left out, so the others get the room
  listTable(
    kit,
    [
      { col: { header: "#", width: 0.6, align: "center", ltr: true }, cell: (_r, i) => String(i + 1), total: "סה״כ" },
      { col: { header: "פריט", width: 1.5 }, cell: (r) => r.reference || "—" },
      { col: { header: "מיקום", width: 1.7 }, cell: (r) => r.location, optional: true },
      { col: { header: "חלון ר×ג (ס״מ)", width: 1.5, align: "center", ltr: true }, cell: (r) => `${cmText(r.widthCm)}\u00a0×\u00a0${cmText(r.heightCm)}` },
      { col: { header: "ארגז ר×ג (ס״מ)", width: 1.4, align: "center", ltr: true }, cell: (r) => (r.box ? boxText(r, spec) : ""), optional: true },
      { col: { header: "עובי קיר", width: 0.9, align: "center", ltr: true }, cell: (r) => (r.wallThicknessCm > 0 ? cmText(r.wallThicknessCm) : ""), optional: true },
      { col: { header: "כמות", width: 0.7, align: "center", ltr: true }, cell: (r) => String(r.qty), total: String(bt.pieces) },
      { col: { header: "חיבור", width: 1, align: "center" }, cell: (r) => (r.connected ? "מחובר" : "לא מחובר") },
      { col: { header: "סף תחתון", width: 1.1, align: "center" }, cell: (r) => (r.sill ? "עם סף" : "דלת") },
      { col: { header: "עוגן", width: 1.1, align: "center" }, cell: (r) => ANCHOR_LABELS[r.anchor] },
      { col: { header: "עוגן ארגז", width: 1.1, align: "center" }, cell: (r) => (r.box ? ANCHOR_LABELS[r.boxAnchor] : ""), optional: true },
      { col: { header: "חתכים משלו (מ״מ)", width: 1.8, align: "center" }, cell: (r) => profileOverrideText(r, spec), optional: true },
      { col: { header: "מטר רץ", width: 0.9, align: "center", ltr: true }, cell: (r) => fmtNum(blindFrameMeters(r, spec), 2), total: fmtNum(bt.meters, 2) },
      ...(withPrices
        ? [{ col: { header: "מחיר", width: 1.1, align: "center" as const, ltr: true }, cell: (r: BlindFrameRow) => (order.blindPricePerM ? fmtMoney(blindFrameMeters(r, spec) * order.blindPricePerM) : "—"), total: order.blindPricePerM ? fmtMoney(bt.cost) : "—" }]
        : []),
      { col: { header: "הערות", width: 1.6 }, cell: (r) => r.note, optional: true },
    ],
    rows
  );
  if (withPrices && order.blindPricePerM) kit.text(`מחיר למטר רץ משקוף: ${fmtMoney(order.blindPricePerM)} · סה״כ (לפני מע״מ): ${fmtMoney(bt.cost)}`, { size: 11, bold: true });
  // the profile sizes of the whole order, with the two side views that explain them — under the list, before the
  // drawings; only when every frame is made with these sizes (else each drawing's own side views say it)
  const allSame = rows.every((r) => !profileOverrideText(r, spec));
  if (allSame) {
    // the profile sizes of the whole order, with the two side views that explain them — under the list, before the drawings
    kit.ensure(230); // the heading, the sizes and the side views stay together
    kit.heading("מידות הפרופילים — לכל המשקופים בהזמנה (מ״מ)", 11);
    kit.table(
      [
        { header: "מרחק משקוף–U", width: 1.2, align: "center", ltr: true },
        { header: "U רוחב × עומק", width: 1.3, align: "center", ltr: true },
        { header: "שפה", width: 0.8, align: "center", ltr: true },
        { header: "סף רוחב × גובה", width: 1.3, align: "center", ltr: true },
      ],
      [
        {
          cells: [
            spec.uGapMm > 0 ? fmtNum(spec.uGapMm, 0) : "—",
            mmPair(spec.uWidthMm, spec.uDepthMm),
            spec.frameWidthMm > 0 ? fmtNum(spec.frameWidthMm, 0) : "—",
            rows.some((r) => r.sill) ? mmPair(spec.sillDepthMm, spec.sillHeightMm) : "דלת — ללא סף",
          ],
        },
      ],
      { size: 9 }
    );
    // the two side views that explain these sizes
    {
      const SEC_H = 150;
      kit.ensure(SEC_H + 10);
      const top = kit.y - 2;
      const withSill = rows.some((r) => r.sill);
      const wide = withSill ? kit.contentW * 0.6 : kit.contentW;
      const right = kit.M + kit.contentW;
      const panel = (x: number, w: number, title: string, scene: BlindScene) => {
        kit.page.drawRectangle({ x: x + 3, y: top - SEC_H, width: w - 6, height: SEC_H, borderColor: RULE, borderWidth: 0.6 });
        drawLine(kit.page, kit.fonts, title, x + w - 10, top - 14, { size: 11, bold: true, color: INK, align: "right", docRtl: true });
        drawScene(kit, scene, x + 10, top - 20, w - 20, SEC_H - 26, 1.6);
      };
      panel(right - wide, wide, "חתך צד — משקוף ו-U (מ״מ)", blindSectionScene(spec));
      if (withSill) panel(kit.M, kit.contentW - wide, "חתך סף תחתון (מ״מ)", sillSectionScene(spec));
      kit.y = top - SEC_H - 8;
    }
  }

  const PER_ROW = 1; // the whole page width: the frame and its side views are read off the drawing
  const CELL_H = 340;
  kit.ensure(CELL_H + 40); // keep the heading with the first drawings
  kit.heading("שרטוטים — משקופי עיוור", 11);
  const cellW = kit.contentW / PER_ROW;
  const TOP = 62;
  for (let i = 0; i < rows.length; i += PER_ROW) {
    kit.ensure(CELL_H + 6);
    const top = kit.y;
    rows.slice(i, i + PER_ROW).forEach((r, j) => {
      const page = kit.page;
      const left = kit.M + kit.contentW - (j + 1) * cellW;
      page.drawRectangle({ x: left + 3, y: top - CELL_H, width: cellW - 6, height: CELL_H, borderColor: RULE, borderWidth: 0.6 });
      const title = [`${i + j + 1}.`, r.reference, r.location].filter(Boolean).join("  ");
      drawLine(page, kit.fonts, title, left + cellW - 10, top - 16, { size: 12, bold: true, color: INK, align: "right", docRtl: true });
      // the four choices as tags, right to left
      const tags: [string, ReturnType<typeof rgb>, ReturnType<typeof rgb>][] = [
        [r.connected ? "מחובר" : "לא מחובר", hex("#334155"), hex("#f1f5f9")],
        [r.sill ? "עם סף" : "דלת — בלי סף", hex("#92400e"), hex("#fef3c7")],
        [r.box ? "עם ארגז" : "בלי ארגז", hex("#065f46"), hex("#d1fae5")],
        [ANCHOR_LABELS[r.anchor], hex("#9a3412"), hex("#ffedd5")],
        ...(r.box ? [[BOX_ANCHOR_LABELS[r.boxAnchor], hex("#115e59"), hex("#ccfbf1")] as [string, ReturnType<typeof rgb>, ReturnType<typeof rgb>]] : []),
      ];
      let tx = left + cellW - 10;
      let ty = top - 37;
      for (const [text, color, fill] of tags) {
        const w = measure(text, kit.fonts, 9, true) + 7;
        if (tx - w < left + 8) {
          tx = left + cellW - 10;
          ty -= 17;
        }
        page.drawRectangle({ x: tx - w, y: ty, width: w, height: 14, color: fill, borderColor: color, borderWidth: 0.5 });
        drawLine(page, kit.fonts, text, tx - w / 2, ty + 4, { size: 9, bold: true, color, align: "center", docRtl: true });
        tx -= w + 3;
      }
      if (r.qty > 1) drawLine(page, kit.fonts, `כמות: ${r.qty}`, left + 10, top - 16, { size: 11.5, bold: true, color: MUTED, align: "left", docRtl: true });

      drawScene(kit, blindProductScene(r, spec, cmText), left + 8, top - TOP, cellW - 16, CELL_H - TOP - 8, 2);
    });
    kit.y = top - CELL_H - 6;
  }
  drawLine(kit.page, kit.fonts, "מידות בס״מ · מידות הפרופילים במ״מ בחתכים שליד כל משקוף · שרטוט סכמטי (לא בקנה מידה)", kit.M + kit.contentW, kit.y - 8, { size: 9.5, color: MUTED, align: "right", docRtl: true });
  kit.y -= 16;
}

const cmText = (cm: number) => fmtNum(cm, cm % 1 ? 1 : 0);

/** One drawing per pre-frame (width × height beside its edges, the sill or an open door bottom), two to a row. */
function drawPreframeShapes(kit: DocKit, rows: PreframeRow[]) {
  if (!rows.length) return;
  kit.heading("שרטוטים", 11);
  const PER_ROW = 2;
  const CELL_H = 240;
  const cellW = kit.contentW / PER_ROW;
  const BLUE = rgb(0.01, 0.52, 0.78);
  const PAD_TOP = 75;
  const PAD_BOTTOM = 34;
  const PAD_SIDE = 54;
  for (let i = 0; i < rows.length; i += PER_ROW) {
    kit.ensure(CELL_H + 6);
    const top = kit.y;
    rows.slice(i, i + PER_ROW).forEach((r, j) => {
      const page = kit.page;
      // right to left, like the table
      const left = kit.M + kit.contentW - (j + 1) * cellW;
      page.drawRectangle({ x: left + 3, y: top - CELL_H, width: cellW - 6, height: CELL_H, borderColor: RULE, borderWidth: 0.6 });
      const title = [`${i + j + 1}.`, r.reference, r.location].filter(Boolean).join("  ");
      drawLine(page, kit.fonts, title, left + cellW - 10, top - 16, { size: 12, bold: true, color: INK, align: "right", docRtl: true });
      const sub = [r.qty > 1 ? `כמות: ${r.qty}` : "", r.wallThicknessCm > 0 ? `עובי קיר: ${cmText(r.wallThicknessCm)}` : ""].filter(Boolean).join("  ·  ");
      if (sub) drawLine(page, kit.fonts, sub, left + cellW - 10, top - 31, { size: 11, color: MUTED, align: "right", docRtl: true });

      const shape = preframeShape(r);
      const boxW = cellW - 6 - 2 * PAD_SIDE;
      const boxH = CELL_H - PAD_TOP - PAD_BOTTOM;
      const k = Math.min(boxW / shape.width, boxH / shape.height);
      const ox = left + 3 + PAD_SIDE + (boxW - shape.width * k) / 2;
      const oyTop = top - PAD_TOP - (boxH - shape.height * k) / 2;
      const X = (cm: number) => ox + cm * k;
      const Y = (cm: number) => oyTop - cm * k; // PDF y grows upwards
      const seg = (x1: number, y1: number, x2: number, y2: number, thickness: number, color = INK, dashArray?: number[]) =>
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color, dashArray });

      const s = shape.shutter;
      const w = shape.window;
      page.drawRectangle({ x: X(w.x), y: Y(w.y + w.height), width: w.width * k, height: w.height * k, color: rgb(0.94, 0.97, 1) });
      const pts = shape.outline;
      const [b1, b2] = shape.bottom;
      for (let n = 0; n < pts.length; n++) {
        const a = pts[n];
        const b = pts[(n + 1) % pts.length];
        const isBottom = a.x === b1.x && a.y === b1.y && b.x === b2.x && b.y === b2.y;
        if (isBottom && r.sides === 3) seg(X(a.x), Y(a.y), X(b.x), Y(b.y), 0.8, MUTED, [3, 2]);
        else seg(X(a.x), Y(a.y), X(b.x), Y(b.y), 1.4);
      }
      if (s) drawLine(page, kit.fonts, "תריס", X(s.x + s.width / 2), Y(s.height / 2) - 3, { size: 9.5, color: MUTED, align: "center", docRtl: true });
      const door = r.sides === 3;
      drawLine(page, kit.fonts, door ? "דלת" : "חלון", X(w.x + w.width / 2), Y(w.y + w.height / 2) - 3, { size: door ? 13 : 11, bold: door, color: door ? WARN : MUTED, align: "center", docRtl: true });
      if (!door) {
        // the bottom sill: an amber band under the opening, named
        page.drawRectangle({ x: X(w.x) - 1.5, y: Y(shape.height) - 4, width: w.width * k + 3, height: 4, color: hex("#fcd34d"), borderColor: WARN, borderWidth: 0.6 });
        drawLine(page, kit.fonts, "סף תחתון", X(w.x + w.width / 2), Y(shape.height) + 4, { size: 9.5, bold: true, color: WARN, align: "center", docRtl: true });
      }
      if (door) {
        // what the open bottom means, on the edge itself and as a tag at the top of the drawing
        drawLine(page, kit.fonts, "ללא סף", X(w.x + w.width / 2), Y(shape.height) + 4, { size: 9.5, bold: true, color: WARN, align: "center", docRtl: true });
        const tag = "דלת · 3 צדדים · ללא סף תחתון";
        const tagW = measure(tag, kit.fonts, 10, true) + 10;
        page.drawRectangle({ x: left + 9, y: top - 51, width: tagW, height: 16, color: WARN_FILL, borderColor: WARN, borderWidth: 0.8 });
        drawLine(page, kit.fonts, tag, left + 9 + tagW / 2, top - 46.5, { size: 10, bold: true, color: WARN, align: "center", docRtl: true });
      }

      const tick = 3;
      const hDim = (x1: number, x2: number, y: number, label: string, below: boolean) => {
        seg(x1, y, x2, y, 0.6, BLUE);
        seg(x1, y - tick, x1, y + tick, 0.6, BLUE);
        seg(x2, y - tick, x2, y + tick, 0.6, BLUE);
        drawLine(page, kit.fonts, label, (x1 + x2) / 2, below ? y - 13 : y + 3, { size: 12, bold: true, color: INK, align: "center", docRtl: false });
      };
      const vDim = (y1: number, y2: number, x: number, label: string, right: boolean, color = BLUE) => {
        seg(x, y1, x, y2, 0.6, color);
        seg(x - tick, y1, x + tick, y1, 0.6, color);
        seg(x - tick, y2, x + tick, y2, 0.6, color);
        drawLine(page, kit.fonts, label, right ? x + 3 : x - 3, (y1 + y2) / 2 - 4, { size: 12, bold: true, color: INK, align: right ? "left" : "right", docRtl: false });
      };
      if (s) hDim(X(s.x), X(s.x + s.width), Y(0) + 6, cmText(s.width), false);
      hDim(X(w.x), X(w.x + w.width), Y(shape.height) - (door ? 6 : 10), cmText(w.width), true);
      if (s) vDim(Y(0), Y(s.height), X(s.x + s.width) + 6, cmText(s.height), true);
      vDim(Y(w.y), Y(shape.height), X(w.x + w.width) + 6, cmText(w.height), true);
      if (s) vDim(Y(0), Y(shape.height), X(Math.min(s.x, w.x)) - 6, cmText(totalHeightCm(r)), false, MUTED);
    });
    kit.y = top - CELL_H - 6;
  }
  drawLine(kit.page, kit.fonts, "מידות בס״מ", kit.M + kit.contentW, kit.y - 8, { size: 9.5, color: MUTED, align: "right", docRtl: true });
  kit.y -= 14;
}

export function preframeOrderCsv(order: PreframeOrder, withPrices: boolean): string {
  const rows = order.rows.filter((r) => r.widthCm > 0 && r.heightCm > 0 && r.qty > 0);
  const anyShutter = rows.some(hasShutter);
  const head = ["#", "פריט", "מיקום", "רוחב ס״מ", "גובה ס״מ", ...(anyShutter ? ["ארגז רוחב ס״מ", "ארגז גובה ס״מ"] : []), "כמות", "סף תחתון", "מטר רץ", ...(withPrices ? ["מחיר"] : []), "הערות"];
  const body = rows.map((r, i) => [i + 1, r.reference, r.location, r.widthCm, r.heightCm, ...(anyShutter ? [hasShutter(r) ? r.shutterWidthCm : "", hasShutter(r) ? r.shutterHeightCm : ""] : []), r.qty, r.sides === 3 ? "בלי סף — דלת" : "עם סף", Math.round(rowMeters(r) * 100) / 100, ...(withPrices ? [order.pricePerM ? Math.round(rowMeters(r) * order.pricePerM * 100) / 100 : ""] : []), r.note]);
  const blind = order.blindRows.filter(isBlindRowComplete);
  if (!blind.length) return toCsv([head, ...body]);
  const sp = order.blindSpec;
  const bHead = ["#", "משקוף עיוור", "מיקום", "רוחב ס״מ", "גובה ס״מ", "כמות", "חיבור", "סף תחתון", "ארגז", "רוחב ארגז ס״מ", "גובה ארגז ס״מ", "עוגן", "עוגן ארגז", "עובי קיר ס״מ", "חתכים משלו מ״מ", "מטר רץ", ...(withPrices ? ["מחיר"] : []), "הערות"];
  const bBody = blind.map((r, i) => [i + 1, r.reference, r.location, r.widthCm, r.heightCm, r.qty, r.connected ? "מחובר" : "לא מחובר", r.sill ? "עם סף" : "דלת — בלי סף", r.box ? "עם ארגז" : "בלי ארגז", blindBox(r, sp)?.widthCm || "", blindBox(r, sp)?.heightCm || "", ANCHOR_LABELS[r.anchor], r.box ? ANCHOR_LABELS[r.boxAnchor] : "", r.wallThicknessCm || "", profileOverrideText(r, sp), Math.round(blindFrameMeters(r, sp) * 100) / 100, ...(withPrices ? [order.blindPricePerM ? Math.round(blindFrameMeters(r, sp) * order.blindPricePerM * 100) / 100 : ""] : []), r.note]);
  const specRows = [["מידות קבועות (מ״מ)", "שפה", sp.frameWidthMm || "", "U", mmPair(sp.uWidthMm, sp.uDepthMm), "מרחק", sp.uGapMm || "", "סף תחתון רוחב × גובה", mmPair(sp.sillDepthMm, sp.sillHeightMm), "גובה ארגז רגיל ס״מ", sp.boxHeightCm || ""]];
  return toCsv([...(rows.length ? [head, ...body, []] : []), ...specRows, bHead, ...bBody]);
}

// ---------------------------------------------------------------- Shutter boxes (Open Art) / roller shutters (אור תריס)

/** The boxes or shutters order as a spreadsheet. */
export function boxShutterCsv(kind: "boxes" | "shutters", rows: (BoxOrderRow | ShutterOrderRow)[], withPrices: boolean): string {
  return toCsv([
    ["#", "חלון", "מיקום", "רוחב ס״מ", "גובה ס״מ", kind === "boxes" ? "מ׳ לחיוב" : "מ״ר", "כמות", ...(withPrices ? ["מחיר ליח׳", "סה״כ"] : [])],
    ...rows.map((r) => [r.no, r.reference, r.location, r.widthCm, r.heightCm, "meters" in r ? r.meters : r.areaM2, r.qty, ...(withPrices ? [r.unitPrice, r.total] : [])]),
  ]);
}

/** The cutting list as a spreadsheet: every length per makat. */
export function cuttingCsv(groups: ProjectCosting["groups"]): string {
  return toCsv([
    ["מק״ט", "תיאור", "סדרה", "אורך מ״מ", "כמות", "פריט", "חלק", "מוטות למק״ט", "אורך מוט מ״מ"],
    ...groups.flatMap((g) => g.pieces.map((p) => [g.makat, g.name, g.series, p.lengthMm, p.count, p.ref ?? "", p.partLabel, g.plan.bars.length, g.stockMm])),
  ]);
}

/** הזמנת ארגזים / הזמנת תריסים — sized from the job's blind frames; every row keeps its window number. */
export async function buildBoxShutterOrderPdf(
  kind: "boxes" | "shutters",
  rows: (BoxOrderRow | ShutterOrderRow)[],
  ctx: ProjectDocContext,
  opts: { withPrices: boolean; rule: string; priceLabel: string }
): Promise<Uint8Array> {
  const boxes = kind === "boxes";
  const title = boxes ? "הזמנת ארגזי תריס" : "הזמנת תריסי גלילה";
  const kit = await createDoc({ title, subtitle: `${ctx.customerName} · ${ctx.quoteLabel}`, internal: opts.withPrices });
  const qty = rows.reduce((s, r) => s + r.qty, 0);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const measure = rows.reduce((s, r) => s + ("meters" in r ? r.meters : r.areaM2) * r.qty, 0);
  kit.meta([
    ["לכבוד", ctx.supplierName || ""],
    ["תאריך", fmtDate(ctx.dateMs)],
    ["פרויקט", ctx.customerName],
    ["אסמכתא", ctx.quoteLabel],
    [boxes ? "סה״כ ארגזים" : "סה״כ תריסים", String(qty)],
    [boxes ? "סה״כ מ׳ לחיוב" : "סה״כ מ״ר", fmtNum(measure, 2)],
  ]);
  kit.gap(4);
  const shapes = rows.map((r) => windowShapeCell(ctx.shapes?.get(r.lineId ?? "") ?? ctx.shapes?.get(r.reference)));
  const withShapes = shapes.some(Boolean);
  kit.table(
    [
      { header: "#", width: 0.6, align: "center", ltr: true },
      ...(withShapes ? [{ header: "צורה", width: 1.1, align: "center" as const }] : []),
      { header: "חלון ומיקום", width: 2.2 },
      { header: "משקוף עיוור (ס״מ)", width: 1.6, align: "center", ltr: true },
      { header: "רוחב (ס״מ)", width: 1.1, align: "center", ltr: true, bold: true },
      { header: "גובה (ס״מ)", width: 1.1, align: "center", ltr: true, bold: true },
      { header: boxes ? "מ׳ לחיוב" : "מ״ר", width: 1, align: "center", ltr: true },
      { header: "כמות", width: 0.8, align: "center", ltr: true, bold: true },
      ...(opts.withPrices ? [{ header: "סה״כ", width: 1.3, align: "center" as const, ltr: true }] : []),
    ],
    [
      ...rows.map((r, i) => ({
        ...(withShapes ? { drawings: [undefined, shapes[i]] } : {}),
        cells: [
          String(r.no),
          ...(withShapes ? [""] : []),
          [r.reference, r.location].filter(Boolean).join("\n"),
          r.extra ? "—" : `${fmtNum(r.frameWidthCm, r.frameWidthCm % 1 ? 1 : 0)} × ${fmtNum(r.frameHeightCm, r.frameHeightCm % 1 ? 1 : 0)}`,
          fmtNum(r.widthCm, r.widthCm % 1 ? 1 : 0),
          fmtNum(r.heightCm, r.heightCm % 1 ? 1 : 0),
          fmtNum("meters" in r ? r.meters : r.areaM2, 2),
          String(r.qty),
          ...(opts.withPrices ? [fmtMoney(r.total)] : []),
        ],
      })),
      ...(opts.withPrices ? [{ cells: ["סה״כ", ...(withShapes ? [""] : []), "", "", "", "", "", String(qty), fmtMoney(total)], bold: true }] : []),
    ],
    { size: 9 }
  );
  if (opts.withPrices) kit.text(`סה״כ הזמנה (לפני מע״מ): ${fmtMoney(total)} · ${opts.priceLabel}`, { size: 11, bold: true });
  kit.heading("הסברים", 10);
  kit.text(opts.rule, { size: 8.5, color: MUTED });
  kit.text("מספר החלון (למשל W-13) זהה למספר בהצעה, בשרטוטים ובמשקופי העיוור.", { size: 8.5, color: MUTED });
  kit.gap(6);
  kit.text("נא לאשר זמינות, מחיר ומועד אספקה. תודה.", { size: 10 });
  return kit.finish(`${title} · ${ctx.customerName} · ${ctx.quoteLabel}`);
}
