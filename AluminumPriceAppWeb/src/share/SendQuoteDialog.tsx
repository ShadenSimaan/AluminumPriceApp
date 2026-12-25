// Send the open document to its customer: WhatsApp or email. The PDF is built while the dialog is open, so the click
// that opens WhatsApp / the mail happens when the file is ready (browsers refuse to open them long after a click).
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mail, MessageCircle, X } from "lucide-react";
import { normalizeEmail, sendPdfByEmail, type EmailApp } from "./email";
import { isPhone, normalizeWhatsappPhone, sendPdfOnWhatsapp, whatsappSentMessage } from "./whatsapp";

export type SendChannel = "whatsapp" | "email";
export type PreparedPdf = { bytes?: Uint8Array; savedPath?: string; filename: string; subject: string; message: string };

export default function SendQuoteDialog({
  channel: initialChannel,
  customer,
  phone: initialPhone,
  email: initialEmail,
  prepare,
  onContact,
  onClose,
}: {
  channel: SendChannel;
  customer: string;
  phone: string;
  email: string;
  /** Saves the document and builds its PDF; throws with a message for the user. */
  prepare: () => Promise<PreparedPdf>;
  /** The number / address was corrected here: keep it with the customer. */
  onContact: (patch: { customerPhone?: string; customerEmail?: string }) => void;
  onClose: () => void;
}) {
  const [channel, setChannel] = useState(initialChannel);
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState(initialEmail);
  const [pdf, setPdf] = useState<PreparedPdf | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const saved = useRef({ phone: initialPhone, email: initialEmail });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    prepare().then(setPdf, (e) => setError(e?.message || "שגיאה ביצירת ה-PDF"));
  }, [prepare]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const waPhone = normalizeWhatsappPhone(phone);
  const phoneBad = !!phone.trim() && !waPhone;
  const to = normalizeEmail(email);
  const emailBad = !!email.trim() && !to;
  const mobile = isPhone();
  const ready = !!pdf && !busy;

  const run = async (send: (p: PreparedPdf) => Promise<{ success: true; note: string } | { success: false; error: string }>) => {
    if (!pdf) return;
    setBusy(true);
    setError("");
    setNote("");
    const res = await send(pdf);
    setBusy(false);
    if (res.success) setNote(res.note);
    else setError(res.error);
  };
  const sendWhatsapp = () =>
    run(async (p) => {
      const sending = sendPdfOnWhatsapp({ ...p, phone: waPhone });
      if (waPhone && phone.trim() !== saved.current.phone) onContact({ customerPhone: (saved.current.phone = phone.trim()) });
      const res = await sending;
      return res.success ? { success: true, note: whatsappSentMessage(res) } : res;
    });
  const sendEmail = (app: EmailApp) =>
    run((p) => {
      const sending = sendPdfByEmail({ ...p, to: to!, app });
      if (to !== saved.current.email) onContact({ customerEmail: (saved.current.email = to!) });
      return sending;
    });

  const field = (bad: boolean) => `w-full rounded-xl border bg-white px-3 py-2.5 text-base ${bad ? "border-rose-400" : "border-slate-300"}`;
  const tab = (key: SendChannel, label: string, Icon: typeof Mail) => (
    <button
      type="button"
      role="tab"
      aria-selected={channel === key}
      onClick={() => (setChannel(key), setNote(""))}
      className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${channel === key ? "bg-white shadow-sm text-slate-900" : "text-slate-500"}`}
    >
      <Icon className="w-4 h-4" aria-hidden />
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="שליחה ללקוח"
        className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl shadow-xl max-h-[92dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
          <h2 className="text-lg font-bold min-w-0 truncate">שליחה ל{customer}</h2>
          <button type="button" className="btn btn-ghost px-2 shrink-0" onClick={onClose} aria-label="סגירה">
            <X className="w-5 h-5" aria-hidden />
          </button>
        </div>
        <div className="grid gap-3 px-5 pb-5">
          <div role="tablist" className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {tab("whatsapp", "וואטסאפ", MessageCircle)}
            {tab("email", "מייל", Mail)}
          </div>
          {channel === "whatsapp" ? (
            <label className="grid gap-1 text-sm">
              <span className="text-slate-600">מספר וואטסאפ</span>
              <input className={field(phoneBad)} type="tel" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={phoneBad} placeholder="050-1234567" />
              {phoneBad && <span className="text-xs text-rose-600">המספר לא תקין. לדוגמה: 050-1234567</span>}
              {!phone.trim() && <span className="text-xs text-slate-500">בלי מספר, תבחרו בוואטסאפ למי לשלוח.</span>}
            </label>
          ) : (
            <label className="grid gap-1 text-sm">
              <span className="text-slate-600">כתובת מייל</span>
              <input className={field(emailBad)} type="email" dir="ltr" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={emailBad} placeholder="name@example.com" />
              {emailBad && <span className="text-xs text-rose-600">הכתובת לא כתובה נכון. לדוגמה: name@example.com</span>}
              {!email.trim() && <span className="text-xs text-slate-500">כתבו את המייל של הלקוח. הוא יישמר בכרטיס שלו.</span>}
            </label>
          )}

          <div className="flex items-center gap-2 text-sm min-w-0" role="status">
            {pdf ? <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden /> : !error && <Loader2 className="w-4 h-4 shrink-0 animate-spin text-slate-400" aria-hidden />}
            <span className="truncate text-slate-600">{pdf ? pdf.filename : error ? "" : "מכין את ה-PDF…"}</span>
          </div>

          {channel === "whatsapp" ? (
            <button type="button" className="btn justify-center py-3 text-base text-white bg-[#25D366] hover:bg-[#1ebe5b] disabled:opacity-50" disabled={!ready || phoneBad} onClick={sendWhatsapp}>
              פתיחת וואטסאפ
            </button>
          ) : mobile ? (
            <button type="button" className="btn btn-primary justify-center py-3 text-base disabled:opacity-50 disabled:cursor-not-allowed" disabled={!ready || !to} onClick={() => sendEmail("app")}>
              שליחה במייל
            </button>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-primary justify-center py-3 disabled:opacity-50 disabled:cursor-not-allowed" disabled={!ready || !to} onClick={() => sendEmail("gmail")}>
                פתיחה ב-Gmail
              </button>
              <button type="button" className="btn btn-secondary justify-center py-3 disabled:opacity-50 disabled:cursor-not-allowed" disabled={!ready || !to} onClick={() => sendEmail("app")} title="Outlook או תוכנת המייל שמוגדרת במחשב">
                תוכנת המייל
              </button>
            </div>
          )}
          {note && <p className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-900">{note}</p>}
          {error && <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm text-rose-800">{error}</p>}
        </div>
      </div>
    </div>
  );
}
