// Small pieces shared by the profile and accessory libraries (הגדרות פרופילים / הגדרות פרזול).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImagePlus, Upload, X } from "lucide-react";
import { imageFileToDataUrl } from "./profileLibrary";

export function Chip({ active, onClick, children, title, tone }: { active: boolean; onClick: () => void; children: ReactNode; title?: string; tone?: "warn" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={`rounded-full border px-2.5 py-0.5 text-sm ${
        active ? "bg-sky-600 border-sky-600 text-white" : tone === "warn" ? "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100" : "bg-white border-slate-200 hover:border-sky-300 hover:bg-sky-50"
      }`}
    >
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm min-w-0">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

/**
 * Photo of an item: click to choose a file, drag one in, or paste a screenshot (Ctrl+V) while the dialog is open.
 * `image` is the uploaded photo; `bundled` the catalog's own picture shown when there is none.
 */
export function PhotoPicker({
  image,
  bundled,
  alt,
  bundledLabel,
  note,
  onChange,
}: {
  image?: string;
  bundled?: string;
  alt: string;
  bundledLabel: string;
  note: string;
  onChange: (image: string | undefined) => void;
}) {
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  async function take(file: Blob | null | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("הקובץ אינו תמונה");
    try {
      onChangeRef.current(await imageFileToDataUrl(file));
      setError("");
    } catch {
      setError("לא ניתן לקרוא את התמונה");
    }
  }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (!item) return;
      e.preventDefault();
      void take(item.getAsFile());
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const src = image || bundled;
  return (
    <div className="grid gap-2 content-start">
      <div
        className={`relative rounded-lg border-2 border-dashed ${dragOver ? "border-sky-500 bg-sky-50" : "border-slate-200"} p-2 grid place-items-center min-h-[14rem] cursor-pointer`}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void take(e.dataTransfer.files?.[0]);
        }}
        title="לחיצה לבחירת תמונה, גרירה או הדבקה (Ctrl+V)"
      >
        {src ? (
          <img src={src} alt={alt} className="max-h-64 w-full object-contain" />
        ) : (
          <div className="text-center text-sm text-slate-400 grid gap-1 justify-items-center">
            <ImagePlus className="w-8 h-8" aria-hidden />
            אין תמונה
          </div>
        )}
        {image && <span className="absolute top-1.5 start-1.5 rounded-full bg-emerald-600 text-white text-[10px] px-1.5 leading-4">תמונה שהועלתה</span>}
        {!image && bundled && <span className="absolute top-1.5 start-1.5 rounded-full bg-slate-600 text-white text-[10px] px-1.5 leading-4">{bundledLabel}</span>}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
          <Upload className="w-4 h-4" aria-hidden />
          {src ? "החלפת תמונה" : "העלאת תמונה"}
        </button>
        {image && (
          <button type="button" className="btn btn-ghost text-rose-700" onClick={() => onChange(undefined)}>
            <X className="w-4 h-4" aria-hidden />
            {bundled ? `חזרה ל${bundledLabel}` : "הסרת התמונה"}
          </button>
        )}
      </div>
      <div className="text-xs text-slate-500">אפשר גם לגרור קובץ לכאן או להדביק צילום מסך (Ctrl+V). {note}</div>
      {error && <div className="text-xs text-rose-700">{error}</div>}
    </div>
  );
}
