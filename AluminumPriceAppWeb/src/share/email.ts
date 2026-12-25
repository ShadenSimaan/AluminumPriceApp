// Send a quotation PDF to the customer by email.
// A mail link can carry the address, subject and text but never a file, so (as with WhatsApp):
//   - on the computer app the PDF goes on the clipboard and the new message opens: paste (Ctrl+V) and send,
//   - in a browser the PDF is downloaded and the new message opens: attach it from the downloads,
//   - on a phone the share sheet attaches the PDF, and the address is copied, ready to paste in "to".
// Nothing is sent without the user seeing it.
import { copyFileToClipboard, downloadPdf, isPhone, isTauri, shareFile } from "./whatsapp";

/** The address when it is written properly (hidden marks and "mailto:" removed), otherwise null. */
export function normalizeEmail(raw: string | undefined | null): string | null {
  const text = (raw ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().replace(/^mailto:/i, "");
  return text.length <= 254 && /^[A-Za-z0-9_%+'-]+(\.[A-Za-z0-9_%+'-]+)*@([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(text) ? text : null;
}

export type EmailApp = "gmail" | "app";

export function emailLinks(to: string, subject: string, message: string): Record<EmailApp, string> {
  const enc = encodeURIComponent;
  const body = enc(message.replace(/\r?\n/g, "\r\n"));
  return {
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(to)}&su=${enc(subject)}&body=${body}`,
    app: `mailto:${enc(to).replace(/%40/g, "@")}?subject=${enc(subject)}&body=${body}`,
  };
}

export type EmailSendResult = { success: true; note: string } | { success: false; error: string };

export async function sendPdfByEmail(args: {
  bytes?: Uint8Array;
  savedPath?: string;
  filename: string;
  to: string;
  subject: string;
  message: string;
  app: EmailApp;
}): Promise<EmailSendResult> {
  const link = emailLinks(args.to, args.subject, args.message)[args.app];
  try {
    if (isTauri()) {
      if (!args.savedPath) throw new Error("לא נמצא קובץ PDF לשליחה");
      const opener = await import("@tauri-apps/plugin-opener");
      const copied = await copyFileToClipboard(args.savedPath);
      await opener.openUrl(link);
      if (copied) return { success: true, note: "ההודעה נפתחה. לחצו בתוך גוף ההודעה, הדביקו את ה-PDF עם Ctrl+V ושלחו." };
      await opener.revealItemInDir(args.savedPath).catch(() => undefined);
      return { success: true, note: "ההודעה נפתחה. גררו אליה את קובץ ה-PDF מהתיקייה שנפתחה ושלחו." };
    }
    if (!args.bytes) throw new Error("לא נמצא קובץ PDF לשליחה");
    if (isPhone()) {
      const copied = navigator.clipboard?.writeText(args.to).then(() => true, () => false) ?? Promise.resolve(false);
      const shared = await shareFile(args.bytes, args.filename, args.message, args.subject);
      if (shared === "cancelled") return { success: false, error: "השליחה בוטלה" };
      if (shared === "shared") {
        return { success: true, note: (await copied) ? "ה-PDF צורף. הכתובת הועתקה — הדביקו אותה בשדה ״אל״." : `ה-PDF צורף. כתבו בשדה ״אל״: ${args.to}` };
      }
    }
    downloadPdf(args.bytes, args.filename);
    if (args.app === "gmail") window.open(link, "_blank", "noopener");
    else window.location.href = link;
    return { success: true, note: "ההודעה נפתחה וה-PDF ירד למחשב. צרפו אותו להודעה מתיקיית ההורדות ושלחו." };
  } catch (e: any) {
    return { success: false, error: `לא ניתן לפתוח את המייל: ${e?.message || String(e)}` };
  }
}
