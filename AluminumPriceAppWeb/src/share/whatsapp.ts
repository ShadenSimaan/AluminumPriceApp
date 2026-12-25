// Send a quotation PDF to the customer on WhatsApp.
// WhatsApp has no public way to attach a file from a link, so the app:
//   1. uses the PDF saved by the normal export (same folder and file name), or writes it to a temp folder,
//   2. puts the PDF file on the Windows clipboard,
//   3. opens the customer's chat (WhatsApp Desktop, or WhatsApp Web as a fallback) with the message typed in.
// The user then pastes (Ctrl+V) and presses Enter, so nothing is sent without them seeing it.
// On a phone (the installed web app) a link cannot open a chat with a file either, so the PDF goes through the
// phone's share sheet instead: choose WhatsApp, then the contact, and the PDF is attached with the message.
// With no phone number the PDF is shared instead: the share sheet (phone / Windows) with the file attached, or
// WhatsApp opens asking which chat to send to, with the PDF on the clipboard / in the downloads.

export const DEFAULT_COMPANY_NAME = "אלום סמעאן סאמי";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Israeli and international numbers to the digits-only form WhatsApp expects (country code, no "+" or leading 0).
 * "050-123-4567" → "972501234567", "+972 50 1234567" → "972501234567", "00972..." → "972...".
 * Returns null when the text does not look like a phone number.
 */
export function normalizeWhatsappPhone(raw: string | undefined | null): string | null {
  const text = (raw ?? "").trim();
  if (!text) return null;
  let digits = text.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `972${digits.slice(1)}`;
  else if (/^5\d{8}$/.test(digits)) digits = `972${digits}`; // mobile typed without the leading 0
  digits = digits.replace(/\D/g, "");
  if (digits.startsWith("9720")) digits = `972${digits.slice(4)}`; // "+972 0..." typo
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export type WhatsappMessageInput = {
  customerName: string;
  /** "הצעת מחיר" / "דרישת תשלום" */
  documentLabel: string;
  documentNumber?: number;
  title?: string;
  grandTotal?: number;
  showTotal?: boolean;
  companyName?: string;
};

const fmtMoney = new Intl.NumberFormat("he-IL", { style: "currency", currency: "ILS", maximumFractionDigits: 2 });

/** Short, polite Hebrew message that goes with the PDF. */
export function buildWhatsappMessage(input: WhatsappMessageInput): string {
  const name = input.customerName.trim().replace(/^לכבוד\s+/, "");
  const company = (input.companyName || DEFAULT_COMPANY_NAME).trim();
  const num = input.documentNumber && input.documentNumber > 0 ? ` מס׳ ${String(Math.floor(input.documentNumber)).padStart(4, "0")}` : "";
  const subject = input.title && input.title.trim() && input.title.trim() !== input.documentLabel ? ` – ${input.title.trim()}` : "";
  const lines = [
    `שלום ${name},`,
    `מצורפת ${input.documentLabel}${num}${subject} מאת ${company}.`,
  ];
  if (input.showTotal && input.grandTotal && input.grandTotal > 0) lines.push(`סה״כ לתשלום: ${fmtMoney.format(input.grandTotal)} (כולל מע״מ).`);
  lines.push("לכל שאלה נשמח לעמוד לרשותך.", "תודה,", company);
  return lines.join("\n");
}

/** Links to the chat with `phone`, or — with no phone — to WhatsApp's "send to…" chat picker. */
export function whatsappLinks(phone: string | null | undefined, message: string): { desktop: string; web: string } {
  const text = encodeURIComponent(message);
  if (!phone) return { desktop: `whatsapp://send?text=${text}`, web: `https://wa.me/?text=${text}` };
  return {
    desktop: `whatsapp://send?phone=${phone}&text=${text}`,
    web: `https://wa.me/${phone}?text=${text}`,
  };
}

/** PowerShell -EncodedCommand takes UTF-16LE base64, which keeps Hebrew file names and quotes intact. */
export function powershellEncoded(script: string): string {
  let bin = "";
  for (let i = 0; i < script.length; i++) {
    const c = script.charCodeAt(i);
    bin += String.fromCharCode(c & 0xff, c >> 8);
  }
  return btoa(bin);
}

export async function copyFileToClipboard(filePath: string): Promise<boolean> {
  try {
    const { Command } = await import("@tauri-apps/plugin-shell");
    const script = `Set-Clipboard -LiteralPath '${filePath.replace(/'/g, "''")}'`;
    const out = await Command.create("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", powershellEncoded(script)]).execute();
    return out.code === 0;
  } catch (e) {
    console.warn("Could not copy the PDF to the clipboard:", e);
    return false;
  }
}

export type WhatsappSendResult =
  | { success: true; via: "desktop" | "web" | "share"; fileOnClipboard: boolean; savedPath?: string; direct: boolean }
  | { success: false; error: string };

/** A phone or tablet (where the share sheet is the way to hand a file to WhatsApp). */
export function isPhone(): boolean {
  return typeof navigator !== "undefined" && navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

/** The toast after a successful send, for each way it went. */
export function whatsappSentMessage(res: { via: "desktop" | "web" | "share"; fileOnClipboard: boolean; direct?: boolean }): string {
  if (res.via === "share") return "בחרו בוואטסאפ (או כל אפליקציה) ואת איש הקשר — ה-PDF מצורף";
  if (res.direct === false) {
    return res.fileOnClipboard
      ? "וואטסאפ נפתח — בחרו למי לשלוח, והדביקו את ה-PDF בשיחה (Ctrl+V)"
      : "וואטסאפ נפתח — בחרו למי לשלוח, וצרפו את קובץ ה-PDF שירד";
  }
  return res.fileOnClipboard ? "וואטסאפ נפתח בשיחה — ה-PDF בלוח, הדביקו (Ctrl+V) ושלחו" : "וואטסאפ נפתח בשיחה — צרפו את קובץ ה-PDF שירד ושלחו";
}

export async function shareFile(bytes: Uint8Array, filename: string, message: string, title?: string): Promise<"shared" | "cancelled" | "unavailable"> {
  if (typeof navigator === "undefined" || !navigator.share) return "unavailable";
  const file = new File([bytes as BlobPart], filename, { type: "application/pdf" });
  if (!navigator.canShare?.({ files: [file] })) return "unavailable";
  try {
    await navigator.share({ files: [file], text: message, ...(title ? { title } : {}) });
    return "shared";
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    console.warn("Share sheet failed:", e);
    return "unavailable";
  }
}

export function downloadPdf(bytes: Uint8Array, filename: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * `phone` (WhatsApp digits) opens that chat with the message; empty → the PDF is shared (share sheet, or WhatsApp's
 * chat picker). `savedPath`: a PDF already saved by the export (sent as is). Otherwise `bytes` are written to a temp
 * file. In the browser, pass `bytes` only when the PDF was not already downloaded.
 */
export async function sendPdfOnWhatsapp(args: {
  bytes?: Uint8Array;
  savedPath?: string;
  filename: string;
  phone?: string | null;
  message: string;
}): Promise<WhatsappSendResult> {
  const direct = !!args.phone;
  const links = whatsappLinks(args.phone, args.message);

  // The share sheet attaches the file itself: always without a number, and on a phone also with one, since a link
  // there cannot carry the file (choose WhatsApp, then the contact).
  if (args.bytes && (!direct || (!isTauri() && isPhone()))) {
    const shared = await shareFile(args.bytes, args.filename, args.message);
    if (shared === "shared") return { success: true, via: "share", fileOnClipboard: false, direct };
    if (shared === "cancelled") return { success: false, error: "השליחה בוטלה" };
  }

  if (!isTauri()) {
    // Browser: download the PDF (unless the export already did) and open WhatsApp Web; attach from the downloads folder.
    if (args.bytes) downloadPdf(args.bytes, args.filename);
    window.open(links.web, "_blank", "noopener");
    return { success: true, via: "web", fileOnClipboard: false, direct };
  }

  try {
    const fs = await import("@tauri-apps/plugin-fs");
    const path = await import("@tauri-apps/api/path");
    const opener = await import("@tauri-apps/plugin-opener");
    let filePath = args.savedPath?.trim() || "";
    if (!filePath) {
      if (!args.bytes) throw new Error("לא נמצא קובץ PDF לשליחה");
      const dir = await path.join(await path.tempDir(), "AluPrice-whatsapp");
      try {
        await fs.mkdir(dir, { recursive: true });
      } catch {
        /* exists */
      }
      filePath = await path.join(dir, args.filename);
      await fs.writeFile(filePath, args.bytes);
    }
    const fileOnClipboard = await copyFileToClipboard(filePath);

    try {
      await opener.openUrl(links.desktop);
      return { success: true, via: "desktop", fileOnClipboard, savedPath: filePath, direct };
    } catch (e) {
      console.warn("WhatsApp Desktop link failed, opening WhatsApp Web:", e);
    }
    await opener.openUrl(links.web);
    try {
      await opener.revealItemInDir(filePath);
    } catch {
      /* the clipboard still has the file */
    }
    return { success: true, via: "web", fileOnClipboard, savedPath: filePath, direct };
  } catch (e: any) {
    return { success: false, error: `לא ניתן לפתוח את וואטסאפ: ${e?.message || String(e)}` };
  }
}
