// Safe evaluator for Alumin-Packer cutting formulas ("L/2-14", "(L-110)/2-120", "H1-72.5").
// No eval(): a small recursive-descent parser over numbers, + - * / and parentheses.
// Variables: L (width), H (height) and the sub-dimensions L1–L9, H1–H9, all in millimetres.

/** L, H and sub-dimensions L1–L9 / H1–H9 (part widths / heights). */
export type FormulaVariable = "L" | "H" | `L${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}` | `H${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
export type FormulaVars = Partial<Record<FormulaVariable, number>>;

export type NormalizedFormula = {
  /** Formula after repairs; empty when nothing usable is left. */
  expr: string;
  /** Human-readable description of each repair (Hebrew), shown as "לאימות". */
  fixes: string[];
};

/**
 * Repairs known typing slips found in the Alumin-Packer database. Every repair is reported so the
 * estimator can confirm it; formulas that cannot be repaired come back empty.
 */
export function normalizeFormula(raw: string): NormalizedFormula {
  const fixes: string[] = [];
  let s = String(raw ?? "").trim();
  if (!s) return { expr: "", fixes };
  // "H=30" / "h=250": a fixed length written as an assignment.
  const assign = /^[LH]\d?\s*=\s*([\d.]+)$/i.exec(s);
  if (assign) {
    fixes.push(`"${raw}" נקרא כאורך קבוע ${assign[1]} מ״מ`);
    s = assign[1];
  }
  // "h-9l" — a lowercase l typed for the digit 1 at the end of a number.
  if (/\dl$/.test(s)) {
    s = s.replace(/(\d)l$/, "$11");
    fixes.push(`"${raw}": האות l בסוף נקראה כספרה 1`);
  }
  const before = s;
  s = s.replace(/[lh]/g, (c) => c.toUpperCase());
  s = s.replace(/\\/g, "/");
  if (s !== before.replace(/[lh]/g, (c) => c.toUpperCase())) fixes.push(`"\\" הוחלף ב-"/" (חילוק)`);
  // "L.2-124" — the dot was meant as a division sign.
  if (/[LH]\.(\d)/.test(s)) {
    s = s.replace(/([LH])\.(\d)/g, "$1/$2");
    fixes.push(`"${raw}": הנקודה אחרי ${s[0]} נקראה כחילוק`);
  }
  // "(L110)/2" — missing minus between a variable and a number.
  if (/(^|[^0-9])([LH])(\d{2,})/.test(s)) {
    s = s.replace(/(^|[^0-9])([LH])(\d{2,})/g, "$1$2-$3");
    fixes.push(`"${raw}": נוסף סימן מינוס חסר`);
  }
  // "L-23H" — a stray variable letter after a number.
  if (/\d[LH]$/.test(s)) {
    s = s.replace(/([0-9.]+)[LH]$/, "$1");
    fixes.push(`"${raw}": הוסרה אות מיותרת בסוף הנוסחה`);
  }
  s = s.replace(/\s+/g, "");
  // "2L-170" — implicit multiplication.
  if (/(^|[^0-9.LH])(\d+(?:\.\d+)?)([LH(])/.test(s)) {
    s = s.replace(/(^|[^0-9.LH])(\d+(?:\.\d+)?)([LH(])/g, "$1$2*$3");
    fixes.push(`"${raw}": נקרא ככפל (${s})`);
  }
  if (!/^[0-9LH.+\-*/()]+$/.test(s) || !/[0-9LH]/.test(s)) return { expr: "", fixes: [...fixes, `"${raw}" אינה נוסחה תקינה`] };
  return { expr: s, fixes };
}

type Token = { t: "num"; v: number } | { t: "var"; v: string } | { t: "op"; v: string };

function tokenize(expr: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const c = expr[i];
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j++;
      const v = Number(expr.slice(i, j));
      if (!isFinite(v)) throw new Error(`מספר לא תקין: ${expr.slice(i, j)}`);
      out.push({ t: "num", v });
      i = j;
    } else if (c === "L" || c === "H") {
      let j = i + 1;
      while (j < expr.length && /[0-9]/.test(expr[j]) && j - i < 2) j++;
      out.push({ t: "var", v: expr.slice(i, j) });
      i = j;
    } else if ("+-*/()".includes(c)) {
      out.push({ t: "op", v: c });
      i++;
    } else throw new Error(`תו לא צפוי: ${c}`);
  }
  return out;
}

/** Evaluates a normalized formula. Throws with a Hebrew message on a missing variable or bad syntax. */
export function evaluateFormula(expr: string, vars: FormulaVars): number {
  const tokens = tokenize(expr);
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];

  const primary = (): number => {
    const tok = take();
    if (!tok) throw new Error("נוסחה קטועה");
    if (tok.t === "num") return tok.v;
    if (tok.t === "var") {
      const v = vars[tok.v as FormulaVariable];
      if (v == null || !isFinite(v)) throw new Error(`חסר ערך עבור ${tok.v}`);
      return v;
    }
    if (tok.v === "(") {
      const v = additive();
      const close = take();
      if (!close || close.v !== ")") throw new Error("סוגריים לא סגורים");
      return v;
    }
    if (tok.v === "-") return -primary();
    if (tok.v === "+") return primary();
    throw new Error(`סימן לא צפוי: ${tok.v}`);
  };
  const multiplicative = (): number => {
    let v = primary();
    for (let tok = peek(); tok && tok.t === "op" && (tok.v === "*" || tok.v === "/"); tok = peek()) {
      take();
      const r = primary();
      if (tok.v === "/" && r === 0) throw new Error("חילוק באפס");
      v = tok.v === "*" ? v * r : v / r;
    }
    return v;
  };
  const additive = (): number => {
    let v = multiplicative();
    for (let tok = peek(); tok && tok.t === "op" && (tok.v === "+" || tok.v === "-"); tok = peek()) {
      take();
      const r = multiplicative();
      v = tok.v === "+" ? v + r : v - r;
    }
    return v;
  };
  const value = additive();
  if (pos !== tokens.length) throw new Error("תווים מיותרים בסוף הנוסחה");
  return value;
}

/** Sub-dimension variables (other than L and H) a formula needs. */
export function formulaSubVariables(expr: string): FormulaVariable[] {
  const found = new Set<FormulaVariable>();
  for (const m of expr.matchAll(/[LH][1-9]/g)) found.add(m[0] as FormulaVariable);
  return [...found].sort();
}

export type FormulaResult = { value: number | null; error?: string; fixes: string[] };

export function computeFormula(raw: string, vars: FormulaVars): FormulaResult {
  const { expr, fixes } = normalizeFormula(raw);
  if (!expr) return { value: null, error: fixes[fixes.length - 1] ?? "נוסחה חסרה", fixes };
  try {
    const value = evaluateFormula(expr, vars);
    return { value: Math.round(value * 10) / 10, fixes };
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : String(e), fixes };
  }
}
