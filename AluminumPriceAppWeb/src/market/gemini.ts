// Market research with Google Gemini + "Grounding with Google Search" (free API key from aistudio.google.com).
// Gemini cannot combine Google Search with a structured tool call, so it answers with JSON in text;
// the cited pages are then opened and checked by the app exactly like the Claude results (finishResearch).
import type { MarketResearchResponse, MarketSpec } from "./contract.ts";
import { describeSpec, finishResearch, ProviderError, RESEARCH_RULES } from "./research.ts";

export const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta";
/** Used when the model list cannot be read. */
export const GEMINI_FALLBACK_MODEL = "gemini-2.5-flash";

type GeminiPart = { text?: string; thought?: boolean };
type GroundingChunk = { web?: { uri?: string; title?: string; domain?: string } };
export type GeminiResponse = {
  candidates?: {
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
    groundingMetadata?: { groundingChunks?: GroundingChunk[]; webSearchQueries?: string[] };
  }[];
  modelVersion?: string;
  promptFeedback?: { blockReason?: string };
};

export type GeminiDeps = {
  apiKey: string;
  model?: string;
  fetchPage?: (url: string) => Promise<string | undefined>;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  now?: () => Date;
};

const JSON_SHAPE = `Answer with ONE JSON object only (no prose before or after), inside a \`\`\`json code block, with this shape:
{
  "evidence": [{
    "seller": string, "sellerType": "manufacturer"|"fabricator"|"installer"|"dealer"|"retailer"|"aggregator"|"other",
    "url": string (the real page address, not a Google redirect), "pageTitle": string,
    "observedPriceText": string (the price sentence exactly as printed), "amount": number, "amountHigh"?: number,
    "currency": "ILS", "unit": "m2"|"linear_m"|"opening"|"unit", "vat": "incl"|"excl"|"unknown",
    "scope": "installed"|"supply_only"|"unknown",
    "priceKind": "manufacturer_tariff"|"installer_price"|"starting_price"|"published_range"|"comparable_estimate",
    "matchLevel": "exact"|"component"|"proxy", "specification": string, "seriesOnPage"?: string,
    "referenceWidthCm"?: number, "referenceHeightCm"?: number, "publishedDate"?: string
  }],
  "assumptions": [string], "warnings": [string], "suggestedSeries": [string], "dataYear": number,
  "estimate": { "low": number, "high": number, "typical": number, "unit": "m2"|"linear_m"|"opening"|"unit",
    "vat": "incl"|"excl", "scope": "installed"|"supply_only"|"unknown", "year": number,
    "confidence": "low"|"medium"|"high", "basis": string }
}
Write assumptions, warnings and basis in Hebrew.`;

/** Picks the newest stable "gemini-X-flash" model the key can use (free tier), else the fallback. */
export async function pickGeminiModel(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  try {
    const res = await fetchImpl(`${GEMINI_API_URL}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey.trim() } });
    if (!res.ok) return GEMINI_FALLBACK_MODEL;
    const body = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[] };
    let best: { name: string; version: number } | undefined;
    for (const m of body.models ?? []) {
      const match = m.name?.match(/^models\/(gemini-(\d+(?:\.\d+)?)-flash)$/);
      if (!match || !m.supportedGenerationMethods?.includes("generateContent")) continue;
      const version = Number(match[2]);
      if (!best || version > best.version) best = { name: match[1], version };
    }
    return best?.name ?? GEMINI_FALLBACK_MODEL;
  } catch {
    return GEMINI_FALLBACK_MODEL;
  }
}

/** First JSON object in the answer (fenced or bare). */
export function extractJson(text: string): Record<string, unknown> | undefined {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced?.[1], text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)].filter((t): t is string => Boolean(t && t.trim()));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* try the next form */
    }
  }
  return undefined;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

async function generate(deps: GeminiDeps, model: string, body: unknown): Promise<Response> {
  const f = deps.fetchImpl ?? fetch;
  try {
    return await f(`${GEMINI_API_URL}/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": deps.apiKey.trim() },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new ProviderError(`network: ${e instanceof Error ? e.message : "fetch failed"}`, "network");
  }
}

export async function runGeminiResearch(spec: MarketSpec, deps: GeminiDeps): Promise<MarketResearchResponse> {
  const now = deps.now ?? (() => new Date());
  const today = now().toISOString().slice(0, 10);
  let model = deps.model || (await pickGeminiModel(deps.apiKey, deps.fetchImpl));
  const body = {
    systemInstruction: { parts: [{ text: `${RESEARCH_RULES}\n\n${JSON_SHAPE}` }] },
    contents: [{ role: "user", parts: [{ text: describeSpec(spec, today) }] }],
    tools: [{ google_search: {} }],
    generationConfig: { temperature: 0.2 },
  };
  let res = await generate(deps, model, body);
  if (res.status === 404 && model !== GEMINI_FALLBACK_MODEL) {
    model = GEMINI_FALLBACK_MODEL;
    res = await generate(deps, model, body);
  }
  if (res.status === 429) {
    // Free-tier quota: wait once and retry.
    await new Promise((r) => setTimeout(r, 8000));
    res = await generate(deps, model, body);
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = ((await res.json()) as { error?: { message?: string } })?.error?.message ?? "";
    } catch {
      /* non-JSON */
    }
    if (res.status === 400 && /api key/i.test(detail)) throw new ProviderError(`Gemini: ${detail}`, "unauthorized");
    if (res.status === 401 || res.status === 403) throw new ProviderError(`Gemini ${res.status}: ${detail}`.slice(0, 300), "unauthorized");
    if (res.status === 429) throw new ProviderError("Gemini: נוצלה מכסת הבקשות החינמית לדקה/ליום — נסו שוב מאוחר יותר");
    throw new ProviderError(`Gemini ${res.status}: ${detail}`.slice(0, 300));
  }
  const data = (await res.json()) as GeminiResponse;
  if (data.promptFeedback?.blockReason) throw new ProviderError(`Gemini declined the request (${data.promptFeedback.blockReason})`);
  const cand = data.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p) => !p.thought && p.text).map((p) => p.text).join("\n");
  const submitted = extractJson(text);
  if (!submitted) throw new ProviderError("Gemini returned no structured answer");

  // Grounding sources: Google gives redirect links whose title is the site's domain.
  const chunks = cand?.groundingMetadata?.groundingChunks ?? [];
  const domains = new Map<string, string>();
  for (const c of chunks) {
    const d = (c.web?.domain || c.web?.title || "").replace(/^www\./, "").toLowerCase();
    if (d) domains.set(d, c.web?.title ?? d);
  }
  const lookup = (url: string) => {
    const h = hostOf(url);
    for (const [d, title] of domains) if (h === d || h.endsWith(`.${d}`) || d.endsWith(`.${h}`)) return { url, title };
    return undefined;
  };
  return finishResearch(submitted, {
    spec,
    now,
    provider: "gemini",
    model: data.modelVersion ?? model,
    searches: cand?.groundingMetadata?.webSearchQueries?.length ?? 0,
    lookup,
    fetchPage: deps.fetchPage,
  });
}

/** Cheap authenticated call used by "בדיקת חיבור". */
export async function checkGeminiKey(apiKey: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(`${GEMINI_API_URL}/models?pageSize=1`, { headers: { "x-goog-api-key": apiKey.trim() } });
  } catch (e) {
    throw new ProviderError(`network: ${e instanceof Error ? e.message : "fetch failed"}`, "network");
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new ProviderError(`Gemini ${res.status}`, "unauthorized");
  if (!res.ok) throw new ProviderError(`Gemini ${res.status}`);
}
