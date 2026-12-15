// ייבוא פריקסטים מקובץ: an Excel / CSV file or pasted rows → a preview → added to the order. For a file in any other
// layout, the dialog offers a ready prompt to copy to an outside AI, which rearranges it into the expected columns
// (its CSV answer can be pasted straight back here), and a template to fill in by hand.
import { useMemo, useRef, useState } from "react";
import { Check, ClipboardCopy, ClipboardPaste, FileDown, Sparkles, Upload } from "lucide-react";
import { Btn, RfqModal } from "../rfq/ui";
import { saveCsv } from "./exports";
import { num1 } from "./format";
import { hasShutter, SIDES_LABELS, type PreframeRow } from "./preframeOrder";
import { ANCHOR_LABELS, type BlindFrameRow } from "./blindFrame";
import { BLIND_AI_PROMPT, BLIND_FIELDS, BLIND_TEMPLATE_HEADERS, blindTemplateCsv, buildBlindRows, findBlindHeader, type BlindChoice } from "./blindFrameImport";
import {
  buildPreframeRows,
  findHeader,
  guessUnit,
  PREFRAME_AI_PROMPT,
  PREFRAME_FIELDS,
  PREFRAME_TEMPLATE_HEADERS,
  PreframeImportError,
  preframeTemplateCsv,
  readPreframeFile,
  readPreframeText,
  type PreframeSheet,
  type SizeUnit,
} from "./preframeImport";

type Loaded = { source: string; sheets: PreframeSheet[]; sheetIndex: number; unit: SizeUnit };

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

type KindProps =
  | { kind?: "preframes"; onImport: (rows: PreframeRow[]) => void }
  | { kind: "blind"; /** Choices for a frame whose file says nothing about them. */ blindDefaults: BlindChoice; onImport: (rows: BlindFrameRow[]) => void };

/** The import window, for pre-frames or (kind "blind") for blind frames: the same reading, their own columns. */
export function PreframeImportDialog(props: { existingCount: number; onClose: () => void } & KindProps) {
  const { existingCount, onClose } = props;
  const blind = props.kind === "blind";
  const blindDefaults = props.kind === "blind" ? props.blindDefaults : undefined;
  const fields: string[] = blind ? BLIND_FIELDS : PREFRAME_FIELDS;
  const headers: Record<string, string> = blind ? BLIND_TEMPLATE_HEADERS : PREFRAME_TEMPLATE_HEADERS;
  const aiPrompt = blind ? BLIND_AI_PROMPT : PREFRAME_AI_PROMPT;
  const noun = blind ? "משקופי עיוור" : "פריקסטים";
  const headerOf = (rows: string[][]) => (blind ? findBlindHeader(rows) : findHeader(rows));
  const fileRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = (source: string, sheets: PreframeSheet[]) => {
    // the first sheet that has a header row we understand
    const idx = Math.max(0, sheets.findIndex((s) => headerOf(s.rows)));
    const header = headerOf(sheets[idx]?.rows ?? []);
    setLoaded({ source, sheets, sheetIndex: idx, unit: header ? guessUnit(sheets[idx].rows, header.headerRow, header.mapping) : "cm" });
    setError("");
    setAiOpen(false);
  };

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      load(file.name, readPreframeFile(file.name, new Uint8Array(await file.arrayBuffer())));
    } catch (e) {
      setLoaded(null);
      setError(e instanceof PreframeImportError ? e.message : `שגיאה בקריאת הקובץ: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function onPasteRead() {
    const rows = readPreframeText(pasted);
    if (!rows.length) return setError("לא הודבק טקסט");
    load("טקסט מודבק", [{ name: "טקסט מודבק", rows }]);
    setPasteOpen(false);
  }

  const result = useMemo(() => {
    if (!loaded) return null;
    try {
      const sheet = loaded.sheets[loaded.sheetIndex].rows;
      if (blindDefaults) {
        const r = buildBlindRows(sheet, loaded.unit, blindDefaults, existingCount + 1);
        return { ok: true as const, ...r, mapping: r.mapping as Record<string, number | undefined>, pre: [] as PreframeRow[], blindRows: r.rows };
      }
      const r = buildPreframeRows(sheet, loaded.unit, existingCount + 1);
      return { ok: true as const, ...r, mapping: r.mapping as Record<string, number | undefined>, pre: r.rows, blindRows: [] as BlindFrameRow[] };
    } catch (e) {
      return { ok: false as const, message: e instanceof Error ? e.message : String(e) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, existingCount, blind]);

  const rows: { id: string }[] = result?.ok ? result.rows : [];
  const doImport = () => {
    if (!result?.ok) return;
    if (props.kind === "blind") props.onImport(result.blindRows);
    else props.onImport(result.pre);
  };
  const fmt = (cm: number) => num1.format(cm);

  return (
    <RfqModal
      title={`ייבוא ${noun} מקובץ`}
      onClose={onClose}
      dir="rtl"
      wide
      footer={
        <>
          <Btn onClick={onClose}>ביטול</Btn>
          <Btn variant="primary" disabled={!rows.length} onClick={doImport}>
            {rows.length ? `הוספת ${rows.length} ${noun} להזמנה` : "ייבוא"}
          </Btn>
        </>
      }
    >
      <div className="grid gap-4">
        {/* Source */}
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 grid gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="primary" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload className="h-4 w-4" aria-hidden />
              {loaded ? "בחירת קובץ אחר" : "בחירת קובץ Excel / CSV"}
            </Btn>
            <Btn onClick={() => setPasteOpen((o) => !o)} aria-expanded={pasteOpen}>
              <ClipboardPaste className="h-4 w-4" aria-hidden />
              הדבקת טבלה
            </Btn>
            <span className="text-sm text-slate-700 truncate min-w-0">{loaded ? loaded.source : busy ? "קורא את הקובץ…" : ""}</span>
          </div>
          <p className="text-xs text-slate-500">
            העמודות מזוהות לפי הכותרות (בעברית או באנגלית, בכל סדר): {fields.map((f) => headers[f]).join(" · ")}. חובה: רוחב וגובה חלון. הקובץ נקרא במחשב בלבד.
          </p>
          <input ref={fileRef} type="file" className="hidden" accept=".xlsx,.csv,.tsv,.txt,text/csv" onChange={(e) => onFile(e.target.files?.[0])} />
          {pasteOpen && (
            <div className="grid gap-2">
              <textarea
                className="w-full min-h-[8rem] rounded-lg border border-slate-300 bg-white p-2 text-sm font-mono"
                dir="auto"
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={"מדביקים כאן שורות שהועתקו מ-Excel (כולל שורת הכותרות), או את טבלת ה-CSV שה-AI החזיר"}
              />
              <Btn variant="primary" className="justify-self-start" onClick={onPasteRead} disabled={!pasted.trim()}>
                קריאת הטבלה
              </Btn>
            </div>
          )}
          {error && <div className="text-sm text-red-700">{error}</div>}
        </div>

        {/* Help: AI prompt + template */}
        <div className="rounded-xl border border-violet-200 bg-violet-50/50">
          <button type="button" className="w-full flex items-center gap-2 px-3 py-2.5 text-start" onClick={() => setAiOpen((o) => !o)} aria-expanded={aiOpen}>
            <Sparkles className="h-4 w-4 text-violet-700 shrink-0" aria-hidden />
            <span className="font-semibold text-violet-900">הקובץ לא מסודר? הנחיה ל-AI שמסדר אותו</span>
            <span className="text-xs text-violet-800/80 hidden sm:inline">ChatGPT, Claude, Gemini…</span>
          </button>
          {aiOpen && (
            <div className="grid gap-2 px-3 pb-3">
              <ol className="text-sm text-slate-700 list-decimal ps-5 grid gap-0.5">
                <li>מעתיקים את ההנחיה (כפתור למטה) ומדביקים אותה בצ׳אט של ה-AI.</li>
                <li>מצרפים את הקובץ שלכם (או מדביקים את התוכן שלו) מיד אחריה ושולחים.</li>
                <li>מעתיקים את הטבלה שה-AI מחזיר, לוחצים כאן ״הדבקת טבלה״ ומדביקים — או שומרים אותה כקובץ CSV ובוחרים אותו.</li>
              </ol>
              <textarea readOnly className="w-full h-48 rounded-lg border border-violet-200 bg-white p-2 text-xs leading-relaxed" dir="rtl" value={aiPrompt} onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-2">
                <Btn
                  variant="primary"
                  onClick={async () => {
                    if (await copyText(aiPrompt)) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                >
                  {copied ? <Check className="h-4 w-4" aria-hidden /> : <ClipboardCopy className="h-4 w-4" aria-hidden />}
                  {copied ? "ההנחיה הועתקה" : "העתקת ההנחיה"}
                </Btn>
                <Btn onClick={() => void (blind ? saveCsv(blindTemplateCsv(), "תבנית משקופי עיוור.csv") : saveCsv(preframeTemplateCsv(), "תבנית פריקסטים.csv"))}>
                  <FileDown className="h-4 w-4" aria-hidden />
                  הורדת תבנית למילוי ב-Excel
                </Btn>
              </div>
            </div>
          )}
        </div>

        {/* Preview */}
        {loaded && result && (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {loaded.sheets.length > 1 && (
                <label className="flex items-center gap-2">
                  גיליון:
                  <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5" value={loaded.sheetIndex} onChange={(e) => setLoaded({ ...loaded, sheetIndex: Number(e.target.value) })}>
                    {loaded.sheets.map((s, i) => (
                      <option key={i} value={i}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="flex items-center gap-2">
                המידות בקובץ ב:
                <select className="rounded-lg border border-slate-300 bg-white px-2 py-1.5" value={loaded.unit} onChange={(e) => setLoaded({ ...loaded, unit: e.target.value as SizeUnit })}>
                  <option value="cm">סנטימטרים</option>
                  <option value="mm">מילימטרים</option>
                </select>
              </label>
            </div>

            {!result.ok ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{result.message}</div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {fields.map((f) => {
                    const found = result.mapping[f] !== undefined;
                    return (
                      <span key={f} className={`rounded-full px-2 py-0.5 border ${found ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-slate-50 border-slate-200 text-slate-400"}`}>
                        {found ? "✓" : "—"} {headers[f]}
                      </span>
                    );
                  })}
                </div>
                {blind && result.blindRows.length > 0 && <BlindPreview rows={result.blindRows} fmt={fmt} />}
                {!blind && rows.length > 0 && (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-sm min-w-[640px]">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="text-start font-medium px-2 py-1.5">פריט</th>
                          <th className="text-start font-medium px-2 py-1.5">מיקום</th>
                          <th className="font-medium px-2 py-1.5">תריס ר×ג</th>
                          <th className="font-medium px-2 py-1.5">חלון ר×ג</th>
                          <th className="font-medium px-2 py-1.5">עובי קיר</th>
                          <th className="font-medium px-2 py-1.5">כמות</th>
                          <th className="font-medium px-2 py-1.5">צדדים</th>
                          <th className="text-start font-medium px-2 py-1.5">הערות</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.pre.slice(0, 100).map((r) => (
                          <tr key={r.id} className="border-t border-slate-100">
                            <td className="px-2 py-1.5">{r.reference}</td>
                            <td className="px-2 py-1.5">{r.location || "—"}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums" dir="ltr">{hasShutter(r) ? `${fmt(r.shutterWidthCm)} × ${fmt(r.shutterHeightCm)}` : "—"}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums" dir="ltr">{`${fmt(r.widthCm)} × ${fmt(r.heightCm)}`}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums">{r.wallThicknessCm ? fmt(r.wallThicknessCm) : "—"}</td>
                            <td className="px-2 py-1.5 text-center tabular-nums">{r.qty}</td>
                            <td className="px-2 py-1.5 text-center text-xs">{SIDES_LABELS[r.sides]}</td>
                            <td className="px-2 py-1.5 text-xs text-slate-600">{r.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {rows.length > 100 && <div className="px-2 py-1.5 text-xs text-slate-500">ועוד {rows.length - 100} שורות…</div>}
                  </div>
                )}
                <div className="text-sm text-slate-600">
                  {rows.length} {noun} ייווספו להזמנה (מידות בס״מ){existingCount ? `, אחרי ${existingCount} שכבר בה` : ""}.
                </div>
                {result.skipped.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-900">
                    <div className="font-semibold mb-0.5">{result.skipped.length} שורות לא ייובאו:</div>
                    {result.skipped.slice(0, 12).map((s) => (
                      <div key={s.line}>
                        שורה {s.line}: {s.reason}
                      </div>
                    ))}
                    {result.skipped.length > 12 && <div>…</div>}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </RfqModal>
  );
}

function BlindPreview({ rows, fmt }: { rows: BlindFrameRow[]; fmt: (cm: number) => string }) {
  const yes = (v: boolean) => (v ? "כן" : "לא");
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm min-w-[760px]">
        <thead className="bg-slate-50 text-xs text-slate-500">
          <tr>
            <th className="text-start font-medium px-2 py-1.5">פריט</th>
            <th className="text-start font-medium px-2 py-1.5">מיקום</th>
            <th className="font-medium px-2 py-1.5">ארגז ר×ג</th>
            <th className="font-medium px-2 py-1.5">חלון ר×ג</th>
            <th className="font-medium px-2 py-1.5">עובי קיר</th>
            <th className="font-medium px-2 py-1.5">כמות</th>
            <th className="font-medium px-2 py-1.5">מחובר</th>
            <th className="font-medium px-2 py-1.5">סף</th>
            <th className="font-medium px-2 py-1.5">עוגן</th>
            <th className="font-medium px-2 py-1.5">עוגן ארגז</th>
            <th className="text-start font-medium px-2 py-1.5">הערות</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 100).map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              <td className="px-2 py-1.5">{r.reference}</td>
              <td className="px-2 py-1.5">{r.location || "—"}</td>
              <td className="px-2 py-1.5 text-center tabular-nums" dir="ltr">
                {r.box ? `${r.boxWidthCm ? fmt(r.boxWidthCm) : "כמו החלון"} × ${r.boxHeightCm ? fmt(r.boxHeightCm) : "רגיל"}` : "—"}
              </td>
              <td className="px-2 py-1.5 text-center tabular-nums" dir="ltr">{`${fmt(r.widthCm)} × ${fmt(r.heightCm)}`}</td>
              <td className="px-2 py-1.5 text-center tabular-nums">{r.wallThicknessCm ? fmt(r.wallThicknessCm) : "—"}</td>
              <td className="px-2 py-1.5 text-center tabular-nums">{r.qty}</td>
              <td className="px-2 py-1.5 text-center text-xs">{yes(r.connected)}</td>
              <td className="px-2 py-1.5 text-center text-xs">{r.sill ? "עם סף" : "בלי — דלת"}</td>
              <td className="px-2 py-1.5 text-center text-xs">{ANCHOR_LABELS[r.anchor]}</td>
              <td className="px-2 py-1.5 text-center text-xs">{r.box ? ANCHOR_LABELS[r.boxAnchor] : "—"}</td>
              <td className="px-2 py-1.5 text-xs text-slate-600">{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 100 && <div className="px-2 py-1.5 text-xs text-slate-500">ועוד {rows.length - 100} שורות…</div>}
    </div>
  );
}
