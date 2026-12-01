import { describe, expect, it } from "vitest";
import type { MarketSpec } from "../contract";
import { extractJson, pickGeminiModel, runGeminiResearch } from "../gemini";
import { describeSpec } from "../research";

const spec: MarketSpec = {
  contractVersion: 1,
  category: "window",
  manufacturer: "קליל",
  seriesEntered: "7300",
  quantity: 1,
  productText: "7300 זכוכית ורשת",
  screen: { present: true, coverage: "partial" },
  shutter: { type: "none", motor: "none", box: "none" },
  unit: "m2",
  scope: "installed",
  purpose: "profile_rate",
  meaning: "Series: KLIL בלגי 7300 — sliding window",
};

const PAGE = "<html><body><h1>חלון הזזה 7300</h1><p>מחיר: 1,450 ₪ למ״ר כולל מע״מ והתקנה</p></body></html>";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("research prompt", () => {
  it("pins the search to the current year and explains the product", () => {
    const text = describeSpec(spec, "2026-11-27");
    expect(text).toMatch(/current year is 2026/);
    expect(text).toMatch(/2025, then 2024/);
    expect(text).toMatch(/What this product is: Series: KLIL בלגי 7300/);
    // The explanation is sent once, not repeated inside the JSON.
    expect(text.split("KLIL בלגי 7300").length).toBe(2);
  });
});

describe("Gemini (free) provider", () => {
  it("reads JSON from a fenced or bare answer", () => {
    expect(extractJson('text\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('here {"b":2} done')).toEqual({ b: 2 });
    expect(extractJson("no json")).toBeUndefined();
  });

  it("picks the newest stable flash model", async () => {
    const f = (async () =>
      json({
        models: [
          { name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3-flash", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3-flash-lite", supportedGenerationMethods: ["generateContent"] },
          { name: "models/gemini-3.5-pro", supportedGenerationMethods: ["generateContent"] },
        ],
      })) as typeof fetch;
    expect(await pickGeminiModel("k", f)).toBe("gemini-3-flash");
  });

  it("searches with Google, verifies the cited page in code, and returns the estimate", async () => {
    const sent: { url: string; body?: string }[] = [];
    const answer = {
      evidence: [
        {
          seller: "חלונות הצפון",
          sellerType: "installer",
          url: "https://www.windows-north.co.il/7300",
          observedPriceText: "1,450 ₪ למ״ר כולל מע״מ והתקנה",
          amount: 1450,
          currency: "ILS",
          unit: "m2",
          vat: "incl",
          scope: "installed",
          priceKind: "installer_price",
          matchLevel: "exact",
          specification: "7300 זכוכית ורשת",
          publishedDate: "2026",
        },
        { seller: "Invented", url: "https://made-up.example/x", amount: 999, currency: "ILS", unit: "m2", vat: "incl", scope: "installed", priceKind: "installer_price", matchLevel: "exact", specification: "x" },
      ],
      assumptions: [],
      warnings: [],
      dataYear: 2026,
      estimate: { low: 1300, high: 1700, typical: 1450, unit: "m2", vat: "incl", scope: "installed", year: 2026, confidence: "medium", basis: "לפי מתקינים" },
    };
    const f = (async (url: string, init?: RequestInit) => {
      sent.push({ url, body: init?.body ? String(init.body) : undefined });
      return json({
        modelVersion: "gemini-3-flash",
        candidates: [
          {
            content: { parts: [{ text: "```json\n" + JSON.stringify(answer) + "\n```" }] },
            groundingMetadata: {
              webSearchQueries: ["מחיר חלון 7300 קליל למ״ר"],
              groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "windows-north.co.il" } }],
            },
          },
        ],
      });
    }) as typeof fetch;
    const r = await runGeminiResearch(spec, {
      apiKey: "AIza-test",
      model: "gemini-3-flash",
      fetchImpl: f,
      fetchPage: async (url) => (url.includes("windows-north") ? PAGE.replace(/<[^>]+>/g, " ") : undefined),
      now: () => new Date("2026-11-27T10:00:00Z"),
    });
    const req = JSON.parse(sent[0].body!);
    expect(sent[0].url).toMatch(/models\/gemini-3-flash:generateContent$/);
    expect(req.tools).toEqual([{ google_search: {} }]);
    expect(JSON.stringify(req)).not.toMatch(/1800/); // never our own price
    expect(r.provider).toBe("gemini");
    expect(r.evidence).toHaveLength(1);
    expect(r.evidence[0].verification).toBe("amount_found");
    expect(r.dropped?.[0]).toMatchObject({ url: "https://made-up.example/x", reason: "url_not_in_results" });
    expect(r.estimate).toMatchObject({ typical: 1450, year: 2026, vat: "incl" });
    expect(r.dataYear).toBe(2026);
    expect(r.searches).toBe(1);
  });

  it("reports a bad key as unauthorized", async () => {
    const f = (async () => json({ error: { message: "API key not valid. Please pass a valid API key." } }, 400)) as typeof fetch;
    await expect(runGeminiResearch(spec, { apiKey: "bad", model: "gemini-3-flash", fetchImpl: f })).rejects.toMatchObject({ code: "unauthorized" });
  });
});
